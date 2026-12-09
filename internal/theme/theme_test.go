package theme_test

import (
	"encoding/json"
	"os"
	"path/filepath"
	"regexp"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/dev-dami/deck/internal/theme"
)

func TestDefaultThemeAndDeckPalette(t *testing.T) {
	t.Parallel()
	require.Equal(t, "deck", theme.DefaultThemeName())

	tf, err := theme.ExportResolvedPalette("deck")
	require.NoError(t, err)
	require.Equal(t, "deck", tf.Base)
	require.Equal(t, "#19191b", resolveHex(tf.BgBase))
	require.Equal(t, "#0a84ff", resolveHex(tf.Primary))
	require.Equal(t, "#e3e3e5", resolveHex(tf.FgBase))
	require.Equal(t, "#30d158", resolveHex(tf.DiffInsertFg))
	require.Equal(t, "#ff6961", resolveHex(tf.DiffDeleteFg))
	require.Equal(t, "#253927", tf.DiffInsertCodeBg)
	require.Equal(t, "#212d23", tf.DiffInsertGutterBg)
	require.Equal(t, "#382524", tf.DiffDeleteCodeBg)
	require.Equal(t, "#291f20", tf.DiffDeleteGutterBg)

	light, err := theme.ExportResolvedPalette("deck-light")
	require.NoError(t, err)
	require.Equal(t, "deck-light", light.Base)
	require.Equal(t, "#fbfbfd", resolveHex(light.BgBase))
	require.Equal(t, "#007aff", resolveHex(light.Primary))
}

func TestAllBuiltinThemesResolveToHex(t *testing.T) {
	t.Parallel()
	hexRe := regexp.MustCompile(`^#[0-9a-f]{6}$`)

	builtins := theme.BuiltinThemeNames()
	require.Equal(t, []string{
		"catppuccin-latte",
		"catppuccin-mocha",
		"deck",
		"deck-light",
		"dracula",
		"gruvbox-dark",
		"nord",
		"rose-pine",
		"tokyo-night",
	}, builtins)

	names := append([]string{}, builtins...)
	names = append(names, "charmtone", "charmtone-panther")
	for _, name := range names {
		tf, err := theme.ExportResolvedPalette(name)
		require.NoError(t, err, name)
		raw, err := json.Marshal(tf.Palette)
		require.NoError(t, err, name)
		var tokens map[string]string
		require.NoError(t, json.Unmarshal(raw, &tokens), name)
		require.Len(t, tokens, 55, "%s should resolve all 55 palette tokens", name)
		for tok, v := range tokens {
			h := resolveHex(v)
			require.Regexp(t, hexRe, h, "%s.%s = %q (resolved %q)", name, tok, v, h)
		}
	}

	_, err := theme.ExportResolvedPalette("does-not-exist")
	require.Error(t, err)
}

func TestUserThemeFileInheritanceAndCycles(t *testing.T) {
	cfgDir := t.TempDir()
	t.Setenv("DECK_GLOBAL_CONFIG", cfgDir)
	themesDir := filepath.Join(cfgDir, "themes")
	require.NoError(t, os.MkdirAll(themesDir, 0o755))

	writeJSON := func(name, body string) {
		t.Helper()
		require.NoError(t, os.WriteFile(filepath.Join(themesDir, name+".json"), []byte(body), 0o644))
	}

	writeJSON("parent", `{"base":"gruvbox-dark","primary":"#112233"}`)
	writeJSON("child", `{"base":"parent","secondary":"#445566","bg_base":"canvas"}`)
	tf, err := theme.ExportResolvedPalette("child")
	require.NoError(t, err)
	require.Equal(t, "gruvbox-dark", tf.Base)
	require.Equal(t, "#112233", resolveHex(tf.Primary))
	require.Equal(t, "#445566", resolveHex(tf.Secondary))
	require.Equal(t, "#19191b", resolveHex(tf.BgBase))

	writeJSON("loop-a", `{"base":"loop-b"}`)
	writeJSON("loop-b", `{"base":"loop-a"}`)
	_, err = theme.ExportResolvedPalette("loop-a")
	require.Error(t, err)
	require.Contains(t, err.Error(), "cycle")
}

func TestAgentTonesAndNamedColors(t *testing.T) {
	t.Parallel()
	cases := []struct {
		kind string
		hex  string
		mark string
	}{
		{"claude", "#ff9f5a", "✻"},
		{"codex", "#a1a1a6", ">_"},
		{"opencode", "#64d2ff", "▯"},
		{"antigravity", "#bf5af2", "◎"},
		{"pi", "#30d158", "π"},
		{"other", "#a1a1a6", "▌"},
	}
	for _, tc := range cases {
		require.Equal(t, tc.hex, theme.Hex(theme.Tint(tc.kind)), tc.kind)
		require.Equal(t, tc.mark, theme.Mark(tc.kind), tc.kind)
	}

	h, ok := theme.ByName("canvas")
	require.True(t, ok)
	require.Equal(t, "#19191b", h)
	h, ok = theme.ByName("SIGNAL")
	require.True(t, ok)
	require.Equal(t, "#0a84ff", h)
	_, ok = theme.ByName("no-such-color")
	require.False(t, ok)
}

func resolveHex(v string) string {
	if h, ok := theme.ByName(v); ok {
		return h
	}
	return v
}
