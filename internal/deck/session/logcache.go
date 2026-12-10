package session

import (
	"encoding/binary"
	"maps"
	"slices"
	"time"

	"github.com/dev-dami/deck/internal/deck/store"
)

const (
	logCacheVersion  = 1
	logCacheMinBytes = 128 << 10
)

type logCacheSnap struct {
	n           int
	hasLegacy   bool
	user        string
	lastSpeaker string
	marks       []mark
	index       logIndex
	skip        map[skipKey]skipKind
}

func encodeLogCache(s logCacheSnap) []byte {
	var b []byte
	b = append(b, logCacheVersion)
	var flags byte
	if s.hasLegacy {
		flags |= 1
	}
	b = append(b, flags)
	b = binary.AppendUvarint(b, uint64(s.n))
	b = appendLenStr(b, s.user)
	b = appendLenStr(b, s.lastSpeaker)
	b = appendLenStr(b, s.index.firstText)
	b = appendLenStr(b, s.index.subSnap)
	b = appendLenStr(b, s.index.revert)

	// Marks (delta encoded).
	b = binary.AppendUvarint(b, uint64(len(s.marks)))
	var prevIdx int
	var prevOff int64
	for _, mk := range s.marks {
		b = binary.AppendUvarint(b, uint64(mk.idx-prevIdx))
		b = binary.AppendUvarint(b, uint64(mk.off-prevOff))
		prevIdx, prevOff = mk.idx, mk.off
	}

	// Compact string pool for entry IDs so decoding at takes 1 string allocation.
	type atPair struct {
		id  string
		idx int
	}
	atPairs := make([]atPair, 0, len(s.index.at))
	idBlobLen := 0
	for id, idx := range s.index.at {
		atPairs = append(atPairs, atPair{id, idx})
		idBlobLen += len(id)
	}
	b = binary.AppendUvarint(b, uint64(len(atPairs)))
	b = binary.AppendUvarint(b, uint64(idBlobLen))
	for _, p := range atPairs {
		b = append(b, p.id...)
	}
	for _, p := range atPairs {
		b = binary.AppendUvarint(b, uint64(len(p.id)))
		b = binary.AppendUvarint(b, uint64(p.idx))
	}

	// Small string table for repeated member/speaker/type/via names in heads & skip.
	symIdx := make(map[string]uint32, 16)
	var syms []string
	intern := func(str string) uint32 {
		if str == "" {
			return 0
		}
		if id, ok := symIdx[str]; ok {
			return id
		}
		id := uint32(len(syms) + 1)
		syms = append(syms, str)
		symIdx[str] = id
		return id
	}
	for _, h := range s.index.heads {
		intern(h.typ)
		intern(h.from)
		intern(h.via)
		for _, to := range h.to {
			intern(to)
		}
	}
	for k := range s.skip {
		intern(k.agent)
	}
	b = binary.AppendUvarint(b, uint64(len(syms)))
	for _, sym := range syms {
		b = appendLenStr(b, sym)
	}

	// Head texts packed into one contiguous blob (1 string alloc on decode).
	headTextLen := 0
	headIDLen := 0
	totalTo := 0
	for _, h := range s.index.heads {
		headIDLen += len(h.id)
		headTextLen += len(h.text)
		totalTo += len(h.to)
	}
	b = binary.AppendUvarint(b, uint64(len(s.index.heads)))
	b = binary.AppendUvarint(b, uint64(totalTo))
	b = binary.AppendUvarint(b, uint64(headIDLen))
	for _, h := range s.index.heads {
		b = append(b, h.id...)
	}
	b = binary.AppendUvarint(b, uint64(headTextLen))
	for _, h := range s.index.heads {
		b = append(b, h.text...)
	}
	prevHeadIdx := 0
	for _, h := range s.index.heads {
		b = binary.AppendUvarint(b, uint64(h.i-prevHeadIdx))
		prevHeadIdx = h.i
		b = binary.AppendUvarint(b, uint64(intern(h.typ)))
		b = binary.AppendUvarint(b, uint64(len(h.id)))
		b = binary.AppendUvarint(b, uint64(intern(h.from)))
		b = binary.AppendUvarint(b, uint64(len(h.to)))
		for _, to := range h.to {
			b = binary.AppendUvarint(b, uint64(intern(to)))
		}
		b = binary.AppendUvarint(b, uint64(intern(h.via)))
		b = appendLenStr(b, h.taskID)
		var hflags byte
		if h.steer {
			hflags |= 1
		}
		if !h.time.IsZero() {
			_, off := h.time.Zone()
			if off == 0 {
				hflags |= 2 // UTC fast path
			} else {
				hflags |= 4 // full MarshalBinary
			}
		}
		b = append(b, hflags)
		b = binary.AppendUvarint(b, uint64(len(h.text)))
		if hflags&2 != 0 {
			b = binary.LittleEndian.AppendUint64(b, uint64(h.time.UnixNano()))
		} else if hflags&4 != 0 {
			tb, _ := h.time.MarshalBinary()
			b = binary.AppendUvarint(b, uint64(len(tb)))
			b = append(b, tb...)
		}
	}

	// edited map.
	b = binary.AppendUvarint(b, uint64(len(s.index.edited)))
	for k, v := range s.index.edited {
		b = appendLenStr(b, k)
		b = appendLenStr(b, v)
	}

	// snaps map.
	b = binary.AppendUvarint(b, uint64(len(s.index.snaps)))
	for k, v := range s.index.snaps {
		b = appendLenStr(b, k)
		b = appendLenStr(b, v)
	}

	// skip map.
	b = binary.AppendUvarint(b, uint64(len(s.skip)))
	for k, v := range s.skip {
		b = binary.AppendUvarint(b, uint64(k.idx))
		b = binary.AppendUvarint(b, uint64(intern(k.agent)))
		b = append(b, byte(v))
	}

	return b
}

func decodeLogCache(raw []byte, remap map[string]string) (logCacheSnap, bool) {
	r := cacheReader{b: raw}
	ver, ok := r.readByte()
	if !ok || ver != logCacheVersion {
		return logCacheSnap{}, false
	}
	flags, ok := r.readByte()
	if !ok {
		return logCacheSnap{}, false
	}
	n, ok := r.readUvarint()
	if !ok {
		return logCacheSnap{}, false
	}
	user, ok := r.readLenStr()
	if !ok {
		return logCacheSnap{}, false
	}
	lastSpeaker, ok := r.readLenStr()
	if !ok {
		return logCacheSnap{}, false
	}
	firstText, ok := r.readLenStr()
	if !ok {
		return logCacheSnap{}, false
	}
	subSnap, ok := r.readLenStr()
	if !ok {
		return logCacheSnap{}, false
	}
	revert, ok := r.readLenStr()
	if !ok {
		return logCacheSnap{}, false
	}

	// Marks.
	markCount, ok := r.readUvarint()
	if !ok || markCount > uint64(len(raw)) {
		return logCacheSnap{}, false
	}
	marks := make([]mark, markCount)
	var prevIdx int
	var prevOff int64
	for i := range marks {
		di, ok1 := r.readUvarint()
		do, ok2 := r.readUvarint()
		if !ok1 || !ok2 {
			return logCacheSnap{}, false
		}
		prevIdx += int(di)
		prevOff += int64(do)
		marks[i] = mark{idx: prevIdx, off: prevOff}
	}

	// at map.
	atCount, ok := r.readUvarint()
	if !ok {
		return logCacheSnap{}, false
	}
	idBlobLen, ok := r.readUvarint()
	if !ok {
		return logCacheSnap{}, false
	}
	idBlobBytes, ok := r.readBytes(int(idBlobLen))
	if !ok {
		return logCacheSnap{}, false
	}
	idBlob := string(idBlobBytes)
	at := make(map[string]int, atCount)
	pos := 0
	for range atCount {
		l, ok1 := r.readUvarint()
		idx, ok2 := r.readUvarint()
		if !ok1 || !ok2 || pos+int(l) > len(idBlob) {
			return logCacheSnap{}, false
		}
		at[idBlob[pos:pos+int(l)]] = int(idx)
		pos += int(l)
	}

	// Symbol table.
	symCount, ok := r.readUvarint()
	if !ok || symCount > uint64(len(raw)) {
		return logCacheSnap{}, false
	}
	syms := make([]string, symCount+1)
	for i := uint64(1); i <= symCount; i++ {
		s, ok := r.readLenStr()
		if !ok {
			return logCacheSnap{}, false
		}
		syms[i] = s
	}
	symAt := func(id uint64) (string, bool) {
		if id >= uint64(len(syms)) {
			return "", false
		}
		return syms[id], true
	}

	// Heads.
	headCount, ok := r.readUvarint()
	if !ok {
		return logCacheSnap{}, false
	}
	totalTo, ok := r.readUvarint()
	if !ok || totalTo > uint64(len(raw)) {
		return logCacheSnap{}, false
	}
	headIDLen, ok := r.readUvarint()
	if !ok {
		return logCacheSnap{}, false
	}
	headIDBytes, ok := r.readBytes(int(headIDLen))
	if !ok {
		return logCacheSnap{}, false
	}
	headIDBlob := string(headIDBytes)
	headTextLen, ok := r.readUvarint()
	if !ok {
		return logCacheSnap{}, false
	}
	headTextBytes, ok := r.readBytes(int(headTextLen))
	if !ok {
		return logCacheSnap{}, false
	}
	headTextBlob := string(headTextBytes)

	heads := make([]head, headCount)
	var toSlab []string
	if totalTo > 0 {
		toSlab = make([]string, totalTo)
	}
	toPos := 0
	idPos, txtPos, prevHeadIdx := 0, 0, 0
	hasRemap := len(remap) > 0
	for i := range heads {
		di, ok := r.readUvarint()
		if !ok {
			return logCacheSnap{}, false
		}
		prevHeadIdx += int(di)
		typID, ok := r.readUvarint()
		if !ok {
			return logCacheSnap{}, false
		}
		typ, ok := symAt(typID)
		if !ok {
			return logCacheSnap{}, false
		}
		idL, ok := r.readUvarint()
		if !ok || idPos+int(idL) > len(headIDBlob) {
			return logCacheSnap{}, false
		}
		hid := headIDBlob[idPos : idPos+int(idL)]
		idPos += int(idL)

		fromID, ok := r.readUvarint()
		if !ok {
			return logCacheSnap{}, false
		}
		from, ok := symAt(fromID)
		if !ok {
			return logCacheSnap{}, false
		}
		if hasRemap && typ != store.EntryUser {
			from = mapID(remap, from)
		}

		toCount, ok := r.readUvarint()
		if !ok {
			return logCacheSnap{}, false
		}
		var to []string
		if toCount > 0 {
			if toPos+int(toCount) > len(toSlab) {
				return logCacheSnap{}, false
			}
			to = toSlab[toPos : toPos+int(toCount) : toPos+int(toCount)]
			toPos += int(toCount)
			for j := range to {
				tid, ok := r.readUvarint()
				if !ok {
					return logCacheSnap{}, false
				}
				ts, ok := symAt(tid)
				if !ok {
					return logCacheSnap{}, false
				}
				if hasRemap {
					ts = mapID(remap, ts)
				}
				to[j] = ts
			}
		}

		viaID, ok := r.readUvarint()
		if !ok {
			return logCacheSnap{}, false
		}
		via, ok := symAt(viaID)
		if !ok {
			return logCacheSnap{}, false
		}
		taskID, ok := r.readLenStr()
		if !ok {
			return logCacheSnap{}, false
		}
		hflags, ok := r.readByte()
		if !ok {
			return logCacheSnap{}, false
		}
		txtL, ok := r.readUvarint()
		if !ok || txtPos+int(txtL) > len(headTextBlob) {
			return logCacheSnap{}, false
		}
		htxt := headTextBlob[txtPos : txtPos+int(txtL)]
		txtPos += int(txtL)

		var ht time.Time
		if hflags&2 != 0 {
			ns, ok := r.readUint64()
			if !ok {
				return logCacheSnap{}, false
			}
			ht = time.Unix(0, int64(ns)).UTC()
		} else if hflags&4 != 0 {
			tl, ok := r.readUvarint()
			if !ok {
				return logCacheSnap{}, false
			}
			tb, ok := r.readBytes(int(tl))
			if !ok {
				return logCacheSnap{}, false
			}
			if err := ht.UnmarshalBinary(tb); err != nil {
				return logCacheSnap{}, false
			}
		}

		heads[i] = head{
			i:      prevHeadIdx,
			typ:    typ,
			id:     hid,
			from:   from,
			to:     to,
			via:    via,
			taskID: taskID,
			steer:  hflags&1 != 0,
			text:   htxt,
			time:   ht,
		}
	}

	// edited map.
	editedCount, ok := r.readUvarint()
	if !ok {
		return logCacheSnap{}, false
	}
	edited := make(map[string]string, editedCount)
	for range editedCount {
		k, ok1 := r.readLenStr()
		v, ok2 := r.readLenStr()
		if !ok1 || !ok2 {
			return logCacheSnap{}, false
		}
		edited[k] = v
	}

	// snaps map.
	snapsCount, ok := r.readUvarint()
	if !ok {
		return logCacheSnap{}, false
	}
	snaps := make(map[string]string, snapsCount)
	for range snapsCount {
		k, ok1 := r.readLenStr()
		v, ok2 := r.readLenStr()
		if !ok1 || !ok2 {
			return logCacheSnap{}, false
		}
		snaps[k] = v
	}

	// skip map.
	skipCount, ok := r.readUvarint()
	if !ok {
		return logCacheSnap{}, false
	}
	skip := make(map[skipKey]skipKind, skipCount)
	for range skipCount {
		idx, ok1 := r.readUvarint()
		agID, ok2 := r.readUvarint()
		kind, ok3 := r.readByte()
		if !ok1 || !ok2 || !ok3 {
			return logCacheSnap{}, false
		}
		ag, ok := symAt(agID)
		if !ok {
			return logCacheSnap{}, false
		}
		if hasRemap {
			ag = mapID(remap, ag)
		}
		skip[skipKey{idx: int(idx), agent: ag}] = skipKind(kind)
	}

	if r.pos != len(r.b) {
		return logCacheSnap{}, false
	}
	if hasRemap && lastSpeaker != "" {
		lastSpeaker = mapID(remap, lastSpeaker)
	}
	return logCacheSnap{
		n:           int(n),
		hasLegacy:   flags&1 != 0,
		user:        user,
		lastSpeaker: lastSpeaker,
		marks:       marks,
		index: logIndex{
			at:        at,
			edited:    edited,
			snaps:     snaps,
			heads:     heads,
			firstText: firstText,
			subSnap:   subSnap,
			revert:    revert,
		},
		skip: skip,
	}, true
}

func appendLenStr(b []byte, s string) []byte {
	b = binary.AppendUvarint(b, uint64(len(s)))
	return append(b, s...)
}

type cacheReader struct {
	b   []byte
	pos int
}

func (r *cacheReader) readByte() (byte, bool) {
	if r.pos >= len(r.b) {
		return 0, false
	}
	v := r.b[r.pos]
	r.pos++
	return v, true
}

func (r *cacheReader) readUint64() (uint64, bool) {
	if r.pos+8 > len(r.b) {
		return 0, false
	}
	v := binary.LittleEndian.Uint64(r.b[r.pos:])
	r.pos += 8
	return v, true
}

func (r *cacheReader) readUvarint() (uint64, bool) {
	v, n := binary.Uvarint(r.b[r.pos:])
	if n <= 0 {
		return 0, false
	}
	r.pos += n
	return v, true
}

func (r *cacheReader) readBytes(n int) ([]byte, bool) {
	if n < 0 || r.pos+n > len(r.b) {
		return nil, false
	}
	out := r.b[r.pos : r.pos+n]
	r.pos += n
	return out, true
}

func (r *cacheReader) readLenStr() (string, bool) {
	l, ok := r.readUvarint()
	if !ok {
		return "", false
	}
	bs, ok := r.readBytes(int(l))
	if !ok {
		return "", false
	}
	return string(bs), true
}

// forkSeed holds an exclusive deep snapshot of a thread's in-memory log state
// taken under src.mu so Fork can populate the new thread directly without
// re-reading and re-parsing the copied .jsonl file from disk.
type forkSeed struct {
	n           int
	base        int
	baseOff     int64
	end         int64
	hasTail     bool
	log         []store.Entry
	marks       []mark
	index       logIndex
	skip        map[skipKey]skipKind
	lastSpeaker string
}

// snapshotForkSeedLocked snapshots src's log state for a full-history fork.
// Caller holds src.mu.
func snapshotForkSeedLocked(src *thread, hasTail bool) *forkSeed {
	logCopy := make([]store.Entry, len(src.log))
	copy(logCopy, src.log)

	headsCopy := make([]head, len(src.index.heads))
	copy(headsCopy, src.index.heads)

	return &forkSeed{
		n:       src.size(),
		base:    src.base,
		baseOff: src.disk.baseOff,
		end:     src.disk.end,
		hasTail: hasTail,
		log:     logCopy,
		marks:   slices.Clone(src.disk.marks),
		index: logIndex{
			at:        maps.Clone(src.index.at),
			edited:    maps.Clone(src.index.edited),
			snaps:     maps.Clone(src.index.snaps),
			heads:     headsCopy,
			firstText: src.index.firstText,
			subSnap:   src.index.subSnap,
			revert:    src.index.revert,
		},
		skip:        maps.Clone(src.skip),
		lastSpeaker: src.lastSpeaker,
	}
}

// applyTo populates dst with the snapshotted log state, applying remap cleanly
// to fresh slice copies so dst shares no mutable state with the parent thread.
func (s *forkSeed) applyTo(dst *thread, remap map[string]string, user string) {
	hasRemap := len(remap) > 0
	if hasRemap {
		totalLogTo := 0
		for i := range s.log {
			totalLogTo += len(s.log[i].To)
		}
		var logToSlab []string
		if totalLogTo > 0 {
			logToSlab = make([]string, totalLogTo)
		}
		lpos := 0
		for i := range s.log {
			e := &s.log[i]
			e.AgentID = mapID(remap, e.AgentID)
			if e.Type != store.EntryUser {
				e.Speaker = mapID(remap, e.Speaker)
			}
			if k := len(e.To); k > 0 {
				to := logToSlab[lpos : lpos+k : lpos+k]
				lpos += k
				for j := range to {
					to[j] = mapID(remap, e.To[j])
				}
				e.To = to
			}
		}

		totalHeadTo := 0
		for i := range s.index.heads {
			totalHeadTo += len(s.index.heads[i].to)
		}
		var headToSlab []string
		if totalHeadTo > 0 {
			headToSlab = make([]string, totalHeadTo)
		}
		hpos := 0
		for i := range s.index.heads {
			h := &s.index.heads[i]
			if h.typ != store.EntryUser {
				h.from = mapID(remap, h.from)
			}
			if k := len(h.to); k > 0 {
				to := headToSlab[hpos : hpos+k : hpos+k]
				hpos += k
				for j := range to {
					to[j] = mapID(remap, h.to[j])
				}
				h.to = to
			}
		}
		remappedSkip := make(map[skipKey]skipKind, len(s.skip))
		for k, v := range s.skip {
			k.agent = mapID(remap, k.agent)
			remappedSkip[k] = v
		}
		s.skip = remappedSkip
		if s.lastSpeaker != "" {
			s.lastSpeaker = mapID(remap, s.lastSpeaker)
		}
	}

	dst.base = s.base
	dst.log = s.log
	dst.disk = logDisk{
		n:       s.n,
		end:     s.end,
		baseOff: s.baseOff,
		marks:   s.marks,
		synced:  true,
		fix:     &logFix{user: user, remap: remap, upto: s.n},
	}
	if s.hasTail {
		dst.disk.markLocked(s.n, s.end)
	}
	dst.index = s.index
	dst.skip = s.skip
	dst.lastSpeaker = s.lastSpeaker
	dst.trimLocked(true)
}
