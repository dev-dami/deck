package workspace

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"github.com/dev-dami/deck/internal/app"
	"github.com/dev-dami/deck/internal/config"
	"github.com/dev-dami/deck/internal/theme"
)

func TestPaletteToMapMatchesJSON(t *testing.T) {
	t.Setenv("DECK_GLOBAL_CONFIG", t.TempDir())
	for _, name := range theme.BuiltinThemeNames() {
		tf, err := theme.ExportResolvedPalette(name)
		require.NoError(t, err, "theme=%s", name)

		raw, err := json.Marshal(tf.Palette)
		require.NoError(t, err)
		want := map[string]string{}
		require.NoError(t, json.Unmarshal(raw, &want))

		got := paletteToMap(tf.Palette)
		require.Equal(t, want, got, "paletteToMap must match json roundtrip for %s", name)
	}
}

func TestDeckWorkspaceThemeCacheLiveUpdates(t *testing.T) {
	globalDir := t.TempDir()
	t.Setenv("DECK_GLOBAL_CONFIG", globalDir)

	cfg := &config.Config{
		Options: &config.Options{
			TUI: &config.TUIOptions{ActiveTheme: "deck"},
		},
	}
	dw := &DeckWorkspace{
		AppWorkspace: NewAppWorkspace(&app.App{}, config.NewTestStore(cfg)),
	}

	th1, ver1, changed := dw.ThemeIfChanged(0)
	require.True(t, changed)
	require.NotZero(t, ver1)
	require.NotEmpty(t, th1.Palette["primary"])
	require.NotEmpty(t, th1.Kinds)

	// Unchanged poll reports no change with same version.
	_, verSame, changed := dw.ThemeIfChanged(ver1)
	require.False(t, changed)
	require.Equal(t, ver1, verSame)

	// Switching ActiveTheme in config invalidates cache immediately.
	cfg.Options.TUI.ActiveTheme = "deck-light"
	th2, ver2, changed := dw.ThemeIfChanged(ver1)
	require.True(t, changed)
	require.NotEqual(t, ver1, ver2)
	require.NotEqual(t, th1.Palette["bg_base"], th2.Palette["bg_base"])

	// Creating a custom theme override file invalidates cache.
	themesDir := filepath.Join(globalDir, "themes")
	require.NoError(t, os.MkdirAll(themesDir, 0o755))
	customFile := filepath.Join(themesDir, "deck-light.json")
	require.NoError(t, os.WriteFile(customFile, []byte(`{"base":"deck-light","primary":"#abcdef"}`), 0o644))

	th3, ver3, changed := dw.ThemeIfChanged(ver2)
	require.True(t, changed)
	require.NotEqual(t, ver2, ver3)
	require.Equal(t, "#abcdef", th3.Palette["primary"])

	// Editing the custom theme file in place invalidates cache.
	require.NoError(t, os.WriteFile(customFile, []byte(`{"base":"deck-light","primary":"#123456"}`), 0o644))
	future := time.Now().Add(2 * time.Second)
	require.NoError(t, os.Chtimes(customFile, future, future))

	th4, ver4, changed := dw.ThemeIfChanged(ver3)
	require.True(t, changed)
	require.NotEqual(t, ver3, ver4)
	require.Equal(t, "#123456", th4.Palette["primary"])

	// Deleting the custom theme file reverts to built-in deck-light.
	require.NoError(t, os.Remove(customFile))
	th5, ver5, changed := dw.ThemeIfChanged(ver4)
	require.True(t, changed)
	require.NotEqual(t, ver4, ver5)
	require.Equal(t, th2.Palette["primary"], th5.Palette["primary"])
}

func TestDeckWorkspaceThemeCacheTracksBaseInheritanceChain(t *testing.T) {
	globalDir := t.TempDir()
	t.Setenv("DECK_GLOBAL_CONFIG", globalDir)

	themesDir := filepath.Join(globalDir, "themes")
	require.NoError(t, os.MkdirAll(themesDir, 0o755))

	parentFile := filepath.Join(themesDir, "parent.json")
	childFile := filepath.Join(themesDir, "child.json")
	require.NoError(t, os.WriteFile(parentFile, []byte(`{"base":"deck","primary":"#112233","secondary":"#445566"}`), 0o644))
	require.NoError(t, os.WriteFile(childFile, []byte(`{"base":"parent","primary":"#abcdef"}`), 0o644))

	cfg := &config.Config{
		Options: &config.Options{
			TUI: &config.TUIOptions{ActiveTheme: "child"},
		},
	}
	dw := &DeckWorkspace{
		AppWorkspace: NewAppWorkspace(&app.App{}, config.NewTestStore(cfg)),
	}

	th1, ver1, changed := dw.ThemeIfChanged(0)
	require.True(t, changed)
	require.Equal(t, "#abcdef", th1.Palette["primary"])
	require.Equal(t, "#445566", th1.Palette["secondary"])

	// Edit the inherited parent theme file in-place (themesDir mtime and child.json are untouched).
	require.NoError(t, os.WriteFile(parentFile, []byte(`{"base":"deck","primary":"#112233","secondary":"#778899"}`), 0o644))
	future := time.Now().Add(2 * time.Second)
	require.NoError(t, os.Chtimes(parentFile, future, future))

	th2, ver2, changed := dw.ThemeIfChanged(ver1)
	require.True(t, changed, "in-place edit to inherited base theme file must invalidate cache")
	require.NotEqual(t, ver1, ver2)
	require.Equal(t, "#abcdef", th2.Palette["primary"])
	require.Equal(t, "#778899", th2.Palette["secondary"])
}

func TestDeckWorkspaceThemeCacheTracksMixedCaseFileOnLinux(t *testing.T) {
	globalDir := t.TempDir()
	t.Setenv("DECK_GLOBAL_CONFIG", globalDir)

	themesDir := filepath.Join(globalDir, "themes")
	require.NoError(t, os.MkdirAll(themesDir, 0o755))

	mixedFile := filepath.Join(themesDir, "MyTheme.json")
	require.NoError(t, os.WriteFile(mixedFile, []byte(`{"base":"deck","primary":"#111111"}`), 0o644))

	cfg := &config.Config{
		Options: &config.Options{
			TUI: &config.TUIOptions{ActiveTheme: "mytheme"},
		},
	}
	dw := &DeckWorkspace{
		AppWorkspace: NewAppWorkspace(&app.App{}, config.NewTestStore(cfg)),
	}

	th1, ver1, changed := dw.ThemeIfChanged(0)
	require.True(t, changed)
	require.Equal(t, "#111111", th1.Palette["primary"])

	// Edit mixed-case file in-place (themesDir mtime untouched).
	require.NoError(t, os.WriteFile(mixedFile, []byte(`{"base":"deck","primary":"#222222"}`), 0o644))
	future := time.Now().Add(2 * time.Second)
	require.NoError(t, os.Chtimes(mixedFile, future, future))

	th2, ver2, changed := dw.ThemeIfChanged(ver1)
	require.True(t, changed, "in-place edit to mixed-case theme file must invalidate cache")
	require.NotEqual(t, ver1, ver2)
	require.Equal(t, "#222222", th2.Palette["primary"])
}

func TestDeckWorkspaceThemeCacheUnrelatedFileTouchDoesNotBumpVersion(t *testing.T) {
	globalDir := t.TempDir()
	t.Setenv("DECK_GLOBAL_CONFIG", globalDir)

	themesDir := filepath.Join(globalDir, "themes")
	require.NoError(t, os.MkdirAll(themesDir, 0o755))

	cfg := &config.Config{
		Options: &config.Options{
			TUI: &config.TUIOptions{ActiveTheme: "deck"},
		},
	}
	dw := &DeckWorkspace{
		AppWorkspace: NewAppWorkspace(&app.App{}, config.NewTestStore(cfg)),
	}

	_, ver1, changed := dw.ThemeIfChanged(0)
	require.True(t, changed)
	require.NotZero(t, ver1)

	// Touching/adding an unrelated file changes themesDir mtime, but the resolved
	// theme for "deck" is unchanged so version must not bump.
	unrelated := filepath.Join(themesDir, "unrelated.json")
	require.NoError(t, os.WriteFile(unrelated, []byte(`{"base":"deck","primary":"#999999"}`), 0o644))
	future := time.Now().Add(2 * time.Second)
	require.NoError(t, os.Chtimes(themesDir, future, future))

	_, ver2, changed := dw.ThemeIfChanged(ver1)
	require.False(t, changed, "unrelated file change in themesDir must not trigger theme change")
	require.Equal(t, ver1, ver2, "version must not bump when resolved theme is identical")
}
