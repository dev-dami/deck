package store

import (
	"encoding/binary"
	"hash/crc32"
	"hash/fnv"
	"os"
)

const (
	logCacheMagic     = "DCKIDX01"
	logCacheHeaderLen = 8 + 8 + 8 + 8 // magic + covered + headHash + tailHash
	logCacheFooterLen = 4             // crc32 IEEE over header + payload
	logCacheSampleLen = 4096
)

func hashLogSample(f *os.File, covered int64) (headHash, tailHash uint64, err error) {
	if covered <= 0 {
		return 0, 0, nil
	}
	var buf [logCacheSampleLen]byte
	n := min(covered, int64(len(buf)))
	if _, err := f.ReadAt(buf[:n], 0); err != nil {
		return 0, 0, err
	}
	h := fnv.New64a()
	_, _ = h.Write(buf[:n])
	headHash = h.Sum64()

	if covered <= int64(len(buf)) {
		return headHash, headHash, nil
	}
	if _, err := f.ReadAt(buf[:], covered-int64(len(buf))); err != nil {
		return 0, 0, err
	}
	h.Reset()
	_, _ = h.Write(buf[:])
	tailHash = h.Sum64()
	return headHash, tailHash, nil
}

// ReadLogCache reads the validated sidecar index payload for thread id if it
// matches the current log file (or a prefix of it when new lines were appended
// since the cache was written).
func (s *Store) ReadLogCache(id string) (payload []byte, covered, fileSize int64, ok bool) {
	s.mu.Lock()
	_, exists := s.threads[id]
	var tl *logSlot
	if exists {
		tl = s.threadSlotLocked(id)
	}
	s.mu.Unlock()
	if !exists {
		return nil, 0, 0, false
	}

	tl.mu.Lock()
	defer tl.mu.Unlock()
	if tl.deleted {
		return nil, 0, 0, false
	}

	raw, err := os.ReadFile(s.idxPath(id))
	if err != nil || len(raw) < logCacheHeaderLen+logCacheFooterLen {
		return nil, 0, 0, false
	}
	if string(raw[:8]) != logCacheMagic {
		return nil, 0, 0, false
	}
	wantCRC := binary.LittleEndian.Uint32(raw[len(raw)-logCacheFooterLen:])
	if crc32.ChecksumIEEE(raw[:len(raw)-logCacheFooterLen]) != wantCRC {
		return nil, 0, 0, false
	}
	covered = int64(binary.LittleEndian.Uint64(raw[8:16]))
	wantHead := binary.LittleEndian.Uint64(raw[16:24])
	wantTail := binary.LittleEndian.Uint64(raw[24:32])
	if covered < 0 {
		return nil, 0, 0, false
	}

	f, err := os.Open(tl.path)
	if err != nil {
		return nil, 0, 0, false
	}
	defer f.Close()
	fi, err := f.Stat()
	if err != nil || fi.Size() < covered {
		return nil, 0, 0, false
	}
	fileSize = fi.Size()
	gotHead, gotTail, err := hashLogSample(f, covered)
	if err != nil || gotHead != wantHead || gotTail != wantTail {
		return nil, 0, 0, false
	}
	return raw[logCacheHeaderLen : len(raw)-logCacheFooterLen], covered, fileSize, true
}

// WriteLogCache atomically writes an opaque sidecar index payload covering
// bytes [0, covered) of thread id's log, sealed with head/tail hashes of that
// prefix and a CRC32 checksum.
func (s *Store) WriteLogCache(id string, covered int64, payload []byte) error {
	s.mu.Lock()
	_, exists := s.threads[id]
	var tl *logSlot
	if exists {
		tl = s.threadSlotLocked(id)
	}
	s.mu.Unlock()
	if !exists {
		return ErrNotFound
	}

	tl.mu.Lock()
	defer tl.mu.Unlock()
	if tl.deleted {
		return ErrNotFound
	}

	f, err := os.Open(tl.path)
	if err != nil {
		return err
	}
	fi, err := f.Stat()
	if err != nil {
		_ = f.Close()
		return err
	}
	if covered < 0 || covered > fi.Size() {
		_ = f.Close()
		return nil
	}
	headHash, tailHash, err := hashLogSample(f, covered)
	_ = f.Close()
	if err != nil {
		return err
	}

	out := make([]byte, logCacheHeaderLen+len(payload)+logCacheFooterLen)
	copy(out[0:8], logCacheMagic)
	binary.LittleEndian.PutUint64(out[8:16], uint64(covered))
	binary.LittleEndian.PutUint64(out[16:24], headHash)
	binary.LittleEndian.PutUint64(out[24:32], tailHash)
	copy(out[logCacheHeaderLen:], payload)
	crc := crc32.ChecksumIEEE(out[:len(out)-logCacheFooterLen])
	binary.LittleEndian.PutUint32(out[len(out)-logCacheFooterLen:], crc)
	return writeFileAtomic(s.idxPath(id), out)
}
