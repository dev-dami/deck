package theme

import (
	"encoding/json"
	"errors"
	"fmt"
	"image/color"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"

	"github.com/dev-dami/deck/internal/config"
)

// ThemeFile is a standalone JSON theme definition wrapping a Palette and base.
type ThemeFile struct {
	Base string `json:"base,omitempty"`
	Palette
}

// Palette is a JSON-serializable theme palette matching the wire/CSS tokens.
type Palette struct {
	Primary   string `json:"primary,omitempty"`
	Secondary string `json:"secondary,omitempty"`
	Accent    string `json:"accent,omitempty"`
	Keyword   string `json:"keyword,omitempty"`

	FgBase       string `json:"fg_base,omitempty"`
	FgSubtle     string `json:"fg_subtle,omitempty"`
	FgMoreSubtle string `json:"fg_more_subtle,omitempty"`
	FgMostSubtle string `json:"fg_most_subtle,omitempty"`

	BgBase         string `json:"bg_base,omitempty"`
	BgMostVisible  string `json:"bg_most_visible,omitempty"`
	BgLessVisible  string `json:"bg_less_visible,omitempty"`
	BgLeastVisible string `json:"bg_least_visible,omitempty"`

	OnPrimary string `json:"on_primary,omitempty"`
	Separator string `json:"separator,omitempty"`

	Destructive       string `json:"destructive,omitempty"`
	Error             string `json:"error,omitempty"`
	Warning           string `json:"warning,omitempty"`
	WarningSubtle     string `json:"warning_subtle,omitempty"`
	Attention         string `json:"attention,omitempty"`
	Busy              string `json:"busy,omitempty"`
	Info              string `json:"info,omitempty"`
	InfoMoreSubtle    string `json:"info_more_subtle,omitempty"`
	InfoMostSubtle    string `json:"info_most_subtle,omitempty"`
	Success           string `json:"success,omitempty"`
	SuccessMoreSubtle string `json:"success_more_subtle,omitempty"`
	SuccessMostSubtle string `json:"success_most_subtle,omitempty"`

	DiffInsertFg       string `json:"diff_insert_fg,omitempty"`
	DiffInsertCodeBg   string `json:"diff_insert_code_bg,omitempty"`
	DiffInsertGutterBg string `json:"diff_insert_gutter_bg,omitempty"`
	DiffDeleteFg       string `json:"diff_delete_fg,omitempty"`
	DiffDeleteCodeBg   string `json:"diff_delete_code_bg,omitempty"`
	DiffDeleteGutterBg string `json:"diff_delete_gutter_bg,omitempty"`

	Yolo           string `json:"yolo,omitempty"`
	Plan           string `json:"plan,omitempty"`
	PlanMoreSubtle string `json:"plan_more_subtle,omitempty"`

	Button         string `json:"button,omitempty"`
	ButtonSubtle   string `json:"button_subtle,omitempty"`
	ButtonInactive string `json:"button_inactive,omitempty"`
	ButtonHovered  string `json:"button_hovered,omitempty"`

	AnsiBlack         string `json:"ansi_black,omitempty"`
	AnsiRed           string `json:"ansi_red,omitempty"`
	AnsiGreen         string `json:"ansi_green,omitempty"`
	AnsiYellow        string `json:"ansi_yellow,omitempty"`
	AnsiBlue          string `json:"ansi_blue,omitempty"`
	AnsiMagenta       string `json:"ansi_magenta,omitempty"`
	AnsiCyan          string `json:"ansi_cyan,omitempty"`
	AnsiWhite         string `json:"ansi_white,omitempty"`
	AnsiBrightBlack   string `json:"ansi_bright_black,omitempty"`
	AnsiBrightRed     string `json:"ansi_bright_red,omitempty"`
	AnsiBrightGreen   string `json:"ansi_bright_green,omitempty"`
	AnsiBrightYellow  string `json:"ansi_bright_yellow,omitempty"`
	AnsiBrightBlue    string `json:"ansi_bright_blue,omitempty"`
	AnsiBrightMagenta string `json:"ansi_bright_magenta,omitempty"`
	AnsiBrightCyan    string `json:"ansi_bright_cyan,omitempty"`
	AnsiBrightWhite   string `json:"ansi_bright_white,omitempty"`
}

type paletteOpts struct {
	primary, secondary, accent, keyword                   color.Color
	fgBase, fgSubtle, fgMoreSubtle, fgMostSubtle          color.Color
	bgBase, bgMostVisible, bgLessVisible, bgLeastVisible  color.Color
	onPrimary, separator                                  color.Color
	destructive, error, warning, warningSubtle, attention color.Color
	busy, info, infoMoreSubtle, infoMostSubtle            color.Color
	success, successMoreSubtle, successMostSubtle         color.Color
	diffInsertFg, diffInsertCodeBg, diffInsertGutterBg    color.Color
	diffDeleteFg, diffDeleteCodeBg, diffDeleteGutterBg    color.Color
	yolo, plan, planMoreSubtle                            color.Color
	button, buttonSubtle, buttonInactive, buttonHovered   color.Color
	ansiBlack, ansiRed, ansiGreen, ansiYellow             color.Color
	ansiBlue, ansiMagenta, ansiCyan, ansiWhite            color.Color
	ansiBrightBlack, ansiBrightRed, ansiBrightGreen       color.Color
	ansiBrightYellow, ansiBrightBlue, ansiBrightMagenta   color.Color
	ansiBrightCyan, ansiBrightWhite                       color.Color
}

const (
	diffInsertCodeBlend   = 0.20
	diffInsertGutterBlend = 0.13
	diffDeleteCodeBlend   = 0.15
	diffDeleteGutterBlend = 0.08
)

func (o *paletteOpts) deriveDiffColors() {
	if o.diffInsertFg == nil {
		o.diffInsertFg = o.success
	}
	if o.diffDeleteFg == nil {
		o.diffDeleteFg = o.destructive
	}
	if o.diffInsertCodeBg == nil && o.diffInsertFg != nil && o.bgBase != nil {
		o.diffInsertCodeBg = blendTint(o.diffInsertFg, o.bgBase, diffInsertCodeBlend)
	}
	if o.diffInsertGutterBg == nil && o.diffInsertFg != nil && o.bgBase != nil {
		o.diffInsertGutterBg = blendTint(o.diffInsertFg, o.bgBase, diffInsertGutterBlend)
	}
	if o.diffDeleteCodeBg == nil && o.diffDeleteFg != nil && o.bgBase != nil {
		o.diffDeleteCodeBg = blendTint(o.diffDeleteFg, o.bgBase, diffDeleteCodeBlend)
	}
	if o.diffDeleteGutterBg == nil && o.diffDeleteFg != nil && o.bgBase != nil {
		o.diffDeleteGutterBg = blendTint(o.diffDeleteFg, o.bgBase, diffDeleteGutterBlend)
	}
}

// DefaultThemeName returns Deck's default theme name.
func DefaultThemeName() string { return "deck" }

var deprecatedThemeNames = map[string]string{
	"charmtone":         "deck",
	"charmtone-panther": "deck",
}

func normalizeThemeName(name string) string {
	key := strings.ToLower(name)
	if renamed, ok := deprecatedThemeNames[key]; ok {
		return renamed
	}
	return key
}

// BuiltinThemeNames returns the sorted names of all built-in themes.
func BuiltinThemeNames() []string {
	names := make([]string, 0, len(builtinThemes))
	for name := range builtinThemes {
		names = append(names, name)
	}
	sort.Strings(names)
	return names
}

// ExportResolvedPalette resolves a built-in or user theme into a ThemeFile with
// all palette tokens populated.
func ExportResolvedPalette(name string) (*ThemeFile, error) {
	key := strings.ToLower(name)
	pal, root, err := resolveThemePalette(key, map[string]bool{})
	if err != nil {
		return nil, err
	}
	rootOpts, err := builtinThemeOpts(root)
	if err != nil {
		return nil, err
	}
	opts := pal.toOpts(rootOpts)
	opts.deriveDiffColors()
	return &ThemeFile{Base: root, Palette: paletteFromOpts(opts)}, nil
}

var (
	validThemeName = regexp.MustCompile(`^[a-z0-9]+([-_][a-z0-9]+)*$`)
	validHexColor  = regexp.MustCompile(`^#([0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$`)
	validANSIColor = regexp.MustCompile(`^([0-9]|[1-9][0-9]|1[0-9]{2}|2[0-4][0-9]|25[0-5])$`)
)

func findThemeFile(name string) (string, error) {
	lower := strings.ToLower(name)
	if !validThemeName.MatchString(lower) {
		return "", errors.New("invalid theme name")
	}
	dir := filepath.Join(filepath.Dir(config.GlobalConfig()), "themes")
	direct := filepath.Join(dir, lower+".json")
	if _, err := os.Stat(direct); err == nil {
		return direct, nil
	}
	entries, err := os.ReadDir(dir)
	if err != nil {
		return "", err
	}
	target := lower + ".json"
	for _, entry := range entries {
		if !entry.IsDir() && strings.EqualFold(entry.Name(), target) {
			return filepath.Join(dir, entry.Name()), nil
		}
	}
	return "", fmt.Errorf("theme file %q not found", lower)
}

func loadThemeFile(path string) (*ThemeFile, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, fmt.Errorf("read theme file: %w", err)
	}
	var tf ThemeFile
	if err := json.Unmarshal(data, &tf); err != nil {
		return nil, fmt.Errorf("decode theme file: %w", err)
	}
	if err := tf.Palette.validate(); err != nil {
		return nil, fmt.Errorf("theme file %s: %w", filepath.Base(path), err)
	}
	return &tf, nil
}

func isValidColor(s string) bool {
	if s == "" {
		return false
	}
	if strings.HasPrefix(s, "#") {
		return validHexColor.MatchString(s)
	}
	if validANSIColor.MatchString(s) {
		return true
	}
	_, ok := namedColors[strings.ToLower(s)]
	return ok
}

func (p Palette) validate() error {
	fields := []struct {
		name, val string
	}{
		{"primary", p.Primary}, {"secondary", p.Secondary}, {"accent", p.Accent}, {"keyword", p.Keyword},
		{"fg_base", p.FgBase}, {"fg_subtle", p.FgSubtle}, {"fg_more_subtle", p.FgMoreSubtle}, {"fg_most_subtle", p.FgMostSubtle},
		{"bg_base", p.BgBase}, {"bg_most_visible", p.BgMostVisible}, {"bg_less_visible", p.BgLessVisible}, {"bg_least_visible", p.BgLeastVisible},
		{"on_primary", p.OnPrimary}, {"separator", p.Separator},
		{"destructive", p.Destructive}, {"error", p.Error}, {"warning", p.Warning}, {"warning_subtle", p.WarningSubtle},
		{"attention", p.Attention}, {"busy", p.Busy}, {"info", p.Info}, {"info_more_subtle", p.InfoMoreSubtle}, {"info_most_subtle", p.InfoMostSubtle},
		{"success", p.Success}, {"success_more_subtle", p.SuccessMoreSubtle}, {"success_most_subtle", p.SuccessMostSubtle},
		{"diff_insert_fg", p.DiffInsertFg}, {"diff_insert_code_bg", p.DiffInsertCodeBg}, {"diff_insert_gutter_bg", p.DiffInsertGutterBg},
		{"diff_delete_fg", p.DiffDeleteFg}, {"diff_delete_code_bg", p.DiffDeleteCodeBg}, {"diff_delete_gutter_bg", p.DiffDeleteGutterBg},
		{"yolo", p.Yolo}, {"plan", p.Plan}, {"plan_more_subtle", p.PlanMoreSubtle},
		{"button", p.Button}, {"button_subtle", p.ButtonSubtle}, {"button_inactive", p.ButtonInactive}, {"button_hovered", p.ButtonHovered},
		{"ansi_black", p.AnsiBlack}, {"ansi_red", p.AnsiRed}, {"ansi_green", p.AnsiGreen}, {"ansi_yellow", p.AnsiYellow},
		{"ansi_blue", p.AnsiBlue}, {"ansi_magenta", p.AnsiMagenta}, {"ansi_cyan", p.AnsiCyan}, {"ansi_white", p.AnsiWhite},
		{"ansi_bright_black", p.AnsiBrightBlack}, {"ansi_bright_red", p.AnsiBrightRed}, {"ansi_bright_green", p.AnsiBrightGreen}, {"ansi_bright_yellow", p.AnsiBrightYellow},
		{"ansi_bright_blue", p.AnsiBrightBlue}, {"ansi_bright_magenta", p.AnsiBrightMagenta}, {"ansi_bright_cyan", p.AnsiBrightCyan}, {"ansi_bright_white", p.AnsiBrightWhite},
	}
	var errs []string
	for _, f := range fields {
		if f.val != "" && !isValidColor(f.val) {
			errs = append(errs, fmt.Sprintf("%s: invalid color %q", f.name, f.val))
		}
	}
	if len(errs) > 0 {
		return fmt.Errorf("invalid palette colors: %s", strings.Join(errs, "; "))
	}
	return nil
}

func resolveThemePalette(name string, visiting map[string]bool) (Palette, string, error) {
	if name == "" {
		name = "deck"
	}
	key := normalizeThemeName(name)
	if visiting[key] {
		return Palette{}, "", fmt.Errorf("theme inheritance cycle at %q", key)
	}
	visiting[key] = true
	defer delete(visiting, key)

	if path, err := findThemeFile(key); err == nil {
		tf, err := loadThemeFile(path)
		if err != nil {
			return Palette{}, "", err
		}
		baseName := tf.Base
		if baseName == "" {
			baseName = "deck"
		}
		var base Palette
		var root string
		if _, isBuiltin := builtinThemes[normalizeThemeName(key)]; isBuiltin && strings.EqualFold(baseName, key) {
			opts, err := builtinThemeOpts(key)
			if err != nil {
				return Palette{}, "", err
			}
			base = paletteFromOpts(opts)
			root = key
		} else {
			base, root, err = resolveThemePalette(baseName, visiting)
			if err != nil {
				return Palette{}, "", err
			}
		}
		rootOpts, err := builtinThemeOpts(root)
		if err != nil {
			return Palette{}, "", err
		}
		return paletteFromOpts(mergeOpts(tf.Palette, base, rootOpts)), root, nil
	}

	optsFn, ok := builtinThemes[key]
	if !ok {
		return Palette{}, "", fmt.Errorf("unknown theme %q; available themes: %s", name, strings.Join(BuiltinThemeNames(), ", "))
	}
	return paletteFromOpts(optsFn()), key, nil
}

func builtinThemeOpts(name string) (paletteOpts, error) {
	if name == "" {
		name = "deck"
	}
	optsFn, ok := builtinThemes[normalizeThemeName(name)]
	if !ok {
		return paletteOpts{}, fmt.Errorf("unknown theme %q; available themes: %s", name, strings.Join(BuiltinThemeNames(), ", "))
	}
	return optsFn(), nil
}

func mergeOpts(override, base Palette, root paletteOpts) paletteOpts {
	baseOpts := base.toOpts(root)
	opts := override.toOpts(baseOpts)
	if override.BgBase == "" || Hex(opts.bgBase) == Hex(baseOpts.bgBase) {
		return opts
	}
	derived := opts
	derived.diffInsertCodeBg, derived.diffInsertGutterBg = nil, nil
	derived.diffDeleteCodeBg, derived.diffDeleteGutterBg = nil, nil
	derived.deriveDiffColors()
	if override.DiffInsertCodeBg == "" {
		opts.diffInsertCodeBg = derived.diffInsertCodeBg
	}
	if override.DiffInsertGutterBg == "" {
		opts.diffInsertGutterBg = derived.diffInsertGutterBg
	}
	if override.DiffDeleteCodeBg == "" {
		opts.diffDeleteCodeBg = derived.diffDeleteCodeBg
	}
	if override.DiffDeleteGutterBg == "" {
		opts.diffDeleteGutterBg = derived.diffDeleteGutterBg
	}
	return opts
}

func resolveColor(s string, fallback color.Color) color.Color {
	s = strings.TrimSpace(s)
	if s == "" {
		return fallback
	}
	if strings.HasPrefix(s, "#") {
		if c := parseHexColor(s); c != nil {
			return c
		}
		return fallback
	}
	if c, ok := namedColors[strings.ToLower(s)]; ok {
		return c
	}
	return fallback
}

func paletteFromOpts(o paletteOpts) Palette {
	return Palette{
		Primary:            Hex(o.primary),
		Secondary:          Hex(o.secondary),
		Accent:             Hex(o.accent),
		Keyword:            Hex(o.keyword),
		FgBase:             Hex(o.fgBase),
		FgSubtle:           Hex(o.fgSubtle),
		FgMoreSubtle:       Hex(o.fgMoreSubtle),
		FgMostSubtle:       Hex(o.fgMostSubtle),
		BgBase:             Hex(o.bgBase),
		BgMostVisible:      Hex(o.bgMostVisible),
		BgLessVisible:      Hex(o.bgLessVisible),
		BgLeastVisible:     Hex(o.bgLeastVisible),
		OnPrimary:          Hex(o.onPrimary),
		Separator:          Hex(o.separator),
		Destructive:        Hex(o.destructive),
		Error:              Hex(o.error),
		Warning:            Hex(o.warning),
		WarningSubtle:      Hex(o.warningSubtle),
		Attention:          Hex(o.attention),
		Busy:               Hex(o.busy),
		Info:               Hex(o.info),
		InfoMoreSubtle:     Hex(o.infoMoreSubtle),
		InfoMostSubtle:     Hex(o.infoMostSubtle),
		Success:            Hex(o.success),
		SuccessMoreSubtle:  Hex(o.successMoreSubtle),
		SuccessMostSubtle:  Hex(o.successMostSubtle),
		DiffInsertFg:       Hex(o.diffInsertFg),
		DiffInsertCodeBg:   Hex(o.diffInsertCodeBg),
		DiffInsertGutterBg: Hex(o.diffInsertGutterBg),
		DiffDeleteFg:       Hex(o.diffDeleteFg),
		DiffDeleteCodeBg:   Hex(o.diffDeleteCodeBg),
		DiffDeleteGutterBg: Hex(o.diffDeleteGutterBg),
		Yolo:               Hex(o.yolo),
		Plan:               Hex(o.plan),
		PlanMoreSubtle:     Hex(o.planMoreSubtle),
		Button:             Hex(o.button),
		ButtonSubtle:       Hex(o.buttonSubtle),
		ButtonInactive:     Hex(o.buttonInactive),
		ButtonHovered:      Hex(o.buttonHovered),
		AnsiBlack:          Hex(o.ansiBlack),
		AnsiRed:            Hex(o.ansiRed),
		AnsiGreen:          Hex(o.ansiGreen),
		AnsiYellow:         Hex(o.ansiYellow),
		AnsiBlue:           Hex(o.ansiBlue),
		AnsiMagenta:        Hex(o.ansiMagenta),
		AnsiCyan:           Hex(o.ansiCyan),
		AnsiWhite:          Hex(o.ansiWhite),
		AnsiBrightBlack:    Hex(o.ansiBrightBlack),
		AnsiBrightRed:      Hex(o.ansiBrightRed),
		AnsiBrightGreen:    Hex(o.ansiBrightGreen),
		AnsiBrightYellow:   Hex(o.ansiBrightYellow),
		AnsiBrightBlue:     Hex(o.ansiBrightBlue),
		AnsiBrightMagenta:  Hex(o.ansiBrightMagenta),
		AnsiBrightCyan:     Hex(o.ansiBrightCyan),
		AnsiBrightWhite:    Hex(o.ansiBrightWhite),
	}
}

func (p Palette) toOpts(base paletteOpts) paletteOpts {
	return paletteOpts{
		primary:            resolveColor(p.Primary, base.primary),
		secondary:          resolveColor(p.Secondary, base.secondary),
		accent:             resolveColor(p.Accent, base.accent),
		keyword:            resolveColor(p.Keyword, base.keyword),
		fgBase:             resolveColor(p.FgBase, base.fgBase),
		fgSubtle:           resolveColor(p.FgSubtle, base.fgSubtle),
		fgMoreSubtle:       resolveColor(p.FgMoreSubtle, base.fgMoreSubtle),
		fgMostSubtle:       resolveColor(p.FgMostSubtle, base.fgMostSubtle),
		bgBase:             resolveColor(p.BgBase, base.bgBase),
		bgMostVisible:      resolveColor(p.BgMostVisible, base.bgMostVisible),
		bgLessVisible:      resolveColor(p.BgLessVisible, base.bgLessVisible),
		bgLeastVisible:     resolveColor(p.BgLeastVisible, base.bgLeastVisible),
		onPrimary:          resolveColor(p.OnPrimary, base.onPrimary),
		separator:          resolveColor(p.Separator, base.separator),
		destructive:        resolveColor(p.Destructive, base.destructive),
		error:              resolveColor(p.Error, base.error),
		warning:            resolveColor(p.Warning, base.warning),
		warningSubtle:      resolveColor(p.WarningSubtle, base.warningSubtle),
		attention:          resolveColor(p.Attention, base.attention),
		busy:               resolveColor(p.Busy, base.busy),
		info:               resolveColor(p.Info, base.info),
		infoMoreSubtle:     resolveColor(p.InfoMoreSubtle, base.infoMoreSubtle),
		infoMostSubtle:     resolveColor(p.InfoMostSubtle, base.infoMostSubtle),
		success:            resolveColor(p.Success, base.success),
		successMoreSubtle:  resolveColor(p.SuccessMoreSubtle, base.successMoreSubtle),
		successMostSubtle:  resolveColor(p.SuccessMostSubtle, base.successMostSubtle),
		diffInsertFg:       resolveColor(p.DiffInsertFg, base.diffInsertFg),
		diffInsertCodeBg:   resolveColor(p.DiffInsertCodeBg, base.diffInsertCodeBg),
		diffInsertGutterBg: resolveColor(p.DiffInsertGutterBg, base.diffInsertGutterBg),
		diffDeleteFg:       resolveColor(p.DiffDeleteFg, base.diffDeleteFg),
		diffDeleteCodeBg:   resolveColor(p.DiffDeleteCodeBg, base.diffDeleteCodeBg),
		diffDeleteGutterBg: resolveColor(p.DiffDeleteGutterBg, base.diffDeleteGutterBg),
		yolo:               resolveColor(p.Yolo, base.yolo),
		plan:               resolveColor(p.Plan, base.plan),
		planMoreSubtle:     resolveColor(p.PlanMoreSubtle, base.planMoreSubtle),
		button:             resolveColor(p.Button, base.button),
		buttonSubtle:       resolveColor(p.ButtonSubtle, base.buttonSubtle),
		buttonInactive:     resolveColor(p.ButtonInactive, base.buttonInactive),
		buttonHovered:      resolveColor(p.ButtonHovered, base.buttonHovered),
		ansiBlack:          resolveColor(p.AnsiBlack, base.ansiBlack),
		ansiRed:            resolveColor(p.AnsiRed, base.ansiRed),
		ansiGreen:          resolveColor(p.AnsiGreen, base.ansiGreen),
		ansiYellow:         resolveColor(p.AnsiYellow, base.ansiYellow),
		ansiBlue:           resolveColor(p.AnsiBlue, base.ansiBlue),
		ansiMagenta:        resolveColor(p.AnsiMagenta, base.ansiMagenta),
		ansiCyan:           resolveColor(p.AnsiCyan, base.ansiCyan),
		ansiWhite:          resolveColor(p.AnsiWhite, base.ansiWhite),
		ansiBrightBlack:    resolveColor(p.AnsiBrightBlack, base.ansiBrightBlack),
		ansiBrightRed:      resolveColor(p.AnsiBrightRed, base.ansiBrightRed),
		ansiBrightGreen:    resolveColor(p.AnsiBrightGreen, base.ansiBrightGreen),
		ansiBrightYellow:   resolveColor(p.AnsiBrightYellow, base.ansiBrightYellow),
		ansiBrightBlue:     resolveColor(p.AnsiBrightBlue, base.ansiBrightBlue),
		ansiBrightMagenta:  resolveColor(p.AnsiBrightMagenta, base.ansiBrightMagenta),
		ansiBrightCyan:     resolveColor(p.AnsiBrightCyan, base.ansiBrightCyan),
		ansiBrightWhite:    resolveColor(p.AnsiBrightWhite, base.ansiBrightWhite),
	}
}

var builtinThemes = map[string]func() paletteOpts{
	"deck":             func() paletteOpts { return deckOpts(Dark, false) },
	"deck-light":       func() paletteOpts { return deckOpts(Light, true) },
	"gruvbox-dark":     gruvboxDarkOpts,
	"tokyo-night":      tokyoNightOpts,
	"catppuccin-mocha": catppuccinMochaOpts,
	"catppuccin-latte": catppuccinLatteOpts,
	"nord":             nordOpts,
	"rose-pine":        rosePineOpts,
	"dracula":          draculaOpts,
}

func deckOpts(p TonePalette, light bool) paletteOpts {
	o := paletteOpts{
		primary:           p.Signal,
		secondary:         p.Link,
		accent:            p.Link,
		keyword:           p.Purple,
		fgBase:            p.Text,
		fgSubtle:          p.Text,
		fgMoreSubtle:      p.Muted,
		fgMostSubtle:      p.Faint,
		onPrimary:         p.OnSignal,
		bgBase:            p.Canvas,
		bgLeastVisible:    p.Surface1,
		bgLessVisible:     p.Surface2,
		bgMostVisible:     p.Control,
		separator:         p.Hairline,
		destructive:       p.DestructiveText,
		error:             p.Destructive,
		warningSubtle:     p.WarningText,
		warning:           p.Warning,
		attention:         p.Warning,
		busy:              p.Signal,
		info:              p.Link,
		infoMoreSubtle:    p.Teal,
		infoMostSubtle:    p.Muted,
		success:           p.Success,
		successMoreSubtle: p.DiffAddText,
		successMostSubtle: p.SuccessText,
		yolo:              p.Destructive,
		plan:              p.Link,
		planMoreSubtle:    p.Indigo,
		button:            p.Signal,
		buttonSubtle:      p.Surface2,
		buttonInactive:    p.Control,
		buttonHovered:     p.Link,
		ansiBlack:         p.Surface2,
		ansiRed:           p.DestructiveText,
		ansiGreen:         p.SuccessText,
		ansiYellow:        p.WarningText,
		ansiBlue:          p.Link,
		ansiMagenta:       p.Purple,
		ansiCyan:          p.Teal,
		ansiWhite:         p.Secondary,
		ansiBrightBlack:   p.Quaternary,
		ansiBrightRed:     p.DiffDelText,
		ansiBrightGreen:   p.DiffAddText,
		ansiBrightYellow:  p.Yellow,
		ansiBrightBlue:    p.Signal,
		ansiBrightMagenta: p.Pink,
		ansiBrightCyan:    p.Teal,
		ansiBrightWhite:   p.Text,
	}
	if light {
		o.warning, o.attention = p.WarningText, p.WarningText
		o.ansiBlack, o.ansiWhite = p.Text, p.Muted
		o.ansiBrightBlack, o.ansiBrightWhite = p.Faint, p.Secondary
	}
	return o
}

func gruvboxDarkOpts() paletteOpts {
	return paletteOpts{
		primary:           mustHex("#fabd2f"),
		secondary:         mustHex("#d3869b"),
		accent:            mustHex("#b8bb26"),
		keyword:           mustHex("#fe8019"),
		fgBase:            mustHex("#ebdbb2"),
		fgMoreSubtle:      mustHex("#a89984"),
		fgSubtle:          mustHex("#bdae93"),
		fgMostSubtle:      mustHex("#928374"),
		onPrimary:         mustHex("#282828"),
		bgBase:            mustHex("#282828"),
		bgLeastVisible:    mustHex("#3c3836"),
		bgLessVisible:     mustHex("#504945"),
		bgMostVisible:     mustHex("#665c54"),
		separator:         mustHex("#504945"),
		destructive:       mustHex("#fb4934"),
		error:             mustHex("#cc241d"),
		warningSubtle:     mustHex("#fabd2f"),
		warning:           mustHex("#d79921"),
		attention:         mustHex("#fe8019"),
		busy:              mustHex("#fabd2f"),
		info:              mustHex("#83a598"),
		infoMoreSubtle:    mustHex("#83a598"),
		infoMostSubtle:    mustHex("#458588"),
		success:           mustHex("#b8bb26"),
		successMoreSubtle: mustHex("#b8bb26"),
		successMostSubtle: mustHex("#8ec07c"),
		yolo:              mustHex("#fabd2f"),
		plan:              mustHex("#d3869b"),
		planMoreSubtle:    mustHex("#665c54"),
		button:            mustHex("#d3869b"),
		buttonSubtle:      mustHex("#504945"),
		buttonInactive:    mustHex("#665c54"),
		buttonHovered:     mustHex("#928374"),
		ansiBlack:         mustHex("#282828"),
		ansiRed:           mustHex("#cc241d"),
		ansiGreen:         mustHex("#98971a"),
		ansiYellow:        mustHex("#d79921"),
		ansiBlue:          mustHex("#458588"),
		ansiMagenta:       mustHex("#b16286"),
		ansiCyan:          mustHex("#689d6a"),
		ansiWhite:         mustHex("#a89984"),
		ansiBrightBlack:   mustHex("#928374"),
		ansiBrightRed:     mustHex("#fb4934"),
		ansiBrightGreen:   mustHex("#b8bb26"),
		ansiBrightYellow:  mustHex("#fabd2f"),
		ansiBrightBlue:    mustHex("#83a598"),
		ansiBrightMagenta: mustHex("#d3869b"),
		ansiBrightCyan:    mustHex("#8ec07c"),
		ansiBrightWhite:   mustHex("#ebdbb2"),
	}
}

func tokyoNightOpts() paletteOpts {
	return paletteOpts{
		primary:           mustHex("#7aa2f7"),
		secondary:         mustHex("#bb9af7"),
		accent:            mustHex("#7dcfff"),
		keyword:           mustHex("#9d7cd8"),
		fgBase:            mustHex("#c0caf5"),
		fgSubtle:          mustHex("#a9b1d6"),
		fgMoreSubtle:      mustHex("#737aa2"),
		fgMostSubtle:      mustHex("#565f89"),
		onPrimary:         mustHex("#1a1b26"),
		bgBase:            mustHex("#1a1b26"),
		bgLeastVisible:    mustHex("#1f2335"),
		bgLessVisible:     mustHex("#292e42"),
		bgMostVisible:     mustHex("#3b4261"),
		separator:         mustHex("#3b4261"),
		destructive:       mustHex("#f7768e"),
		error:             mustHex("#db4b4b"),
		warningSubtle:     mustHex("#e0af68"),
		warning:           mustHex("#e0af68"),
		attention:         mustHex("#ff9e64"),
		busy:              mustHex("#7aa2f7"),
		info:              mustHex("#7dcfff"),
		infoMoreSubtle:    mustHex("#2ac3de"),
		infoMostSubtle:    mustHex("#3d59a1"),
		success:           mustHex("#9ece6a"),
		successMoreSubtle: mustHex("#73daca"),
		successMostSubtle: mustHex("#41a6b5"),
		yolo:              mustHex("#ff9e64"),
		plan:              mustHex("#bb9af7"),
		planMoreSubtle:    mustHex("#565f89"),
		button:            mustHex("#7aa2f7"),
		buttonSubtle:      mustHex("#292e42"),
		buttonInactive:    mustHex("#3b4261"),
		buttonHovered:     mustHex("#3d59a1"),
		ansiBlack:         mustHex("#15161e"),
		ansiRed:           mustHex("#f7768e"),
		ansiGreen:         mustHex("#9ece6a"),
		ansiYellow:        mustHex("#e0af68"),
		ansiBlue:          mustHex("#7aa2f7"),
		ansiMagenta:       mustHex("#bb9af7"),
		ansiCyan:          mustHex("#7dcfff"),
		ansiWhite:         mustHex("#a9b1d6"),
		ansiBrightBlack:   mustHex("#414868"),
		ansiBrightRed:     mustHex("#f7768e"),
		ansiBrightGreen:   mustHex("#9ece6a"),
		ansiBrightYellow:  mustHex("#e0af68"),
		ansiBrightBlue:    mustHex("#7aa2f7"),
		ansiBrightMagenta: mustHex("#bb9af7"),
		ansiBrightCyan:    mustHex("#7dcfff"),
		ansiBrightWhite:   mustHex("#c0caf5"),
	}
}

func catppuccinMochaOpts() paletteOpts {
	return paletteOpts{
		primary:           mustHex("#cba6f7"),
		secondary:         mustHex("#b4befe"),
		accent:            mustHex("#94e2d5"),
		keyword:           mustHex("#cba6f7"),
		fgBase:            mustHex("#cdd6f4"),
		fgSubtle:          mustHex("#bac2de"),
		fgMoreSubtle:      mustHex("#a6adc8"),
		fgMostSubtle:      mustHex("#7f849c"),
		onPrimary:         mustHex("#1e1e2e"),
		bgBase:            mustHex("#1e1e2e"),
		bgLeastVisible:    mustHex("#181825"),
		bgLessVisible:     mustHex("#313244"),
		bgMostVisible:     mustHex("#45475a"),
		separator:         mustHex("#45475a"),
		destructive:       mustHex("#f38ba8"),
		error:             mustHex("#f38ba8"),
		warningSubtle:     mustHex("#f9e2af"),
		warning:           mustHex("#f9e2af"),
		attention:         mustHex("#fab387"),
		busy:              mustHex("#cba6f7"),
		info:              mustHex("#89b4fa"),
		infoMoreSubtle:    mustHex("#89dceb"),
		infoMostSubtle:    mustHex("#74c7ec"),
		success:           mustHex("#a6e3a1"),
		successMoreSubtle: mustHex("#a6e3a1"),
		successMostSubtle: mustHex("#94e2d5"),
		yolo:              mustHex("#fab387"),
		plan:              mustHex("#89b4fa"),
		planMoreSubtle:    mustHex("#6c7086"),
		button:            mustHex("#cba6f7"),
		buttonSubtle:      mustHex("#313244"),
		buttonInactive:    mustHex("#45475a"),
		buttonHovered:     mustHex("#b4befe"),
		ansiBlack:         mustHex("#45475a"),
		ansiRed:           mustHex("#f38ba8"),
		ansiGreen:         mustHex("#a6e3a1"),
		ansiYellow:        mustHex("#f9e2af"),
		ansiBlue:          mustHex("#89b4fa"),
		ansiMagenta:       mustHex("#f5c2e7"),
		ansiCyan:          mustHex("#94e2d5"),
		ansiWhite:         mustHex("#bac2de"),
		ansiBrightBlack:   mustHex("#585b70"),
		ansiBrightRed:     mustHex("#f38ba8"),
		ansiBrightGreen:   mustHex("#a6e3a1"),
		ansiBrightYellow:  mustHex("#f9e2af"),
		ansiBrightBlue:    mustHex("#89b4fa"),
		ansiBrightMagenta: mustHex("#f5c2e7"),
		ansiBrightCyan:    mustHex("#94e2d5"),
		ansiBrightWhite:   mustHex("#a6adc8"),
	}
}

func catppuccinLatteOpts() paletteOpts {
	return paletteOpts{
		primary:           mustHex("#8839ef"),
		secondary:         mustHex("#1e66f5"),
		accent:            mustHex("#179299"),
		keyword:           mustHex("#8839ef"),
		fgBase:            mustHex("#4c4f69"),
		fgSubtle:          mustHex("#5c5f77"),
		fgMoreSubtle:      mustHex("#6c6f85"),
		fgMostSubtle:      mustHex("#8c8fa1"),
		onPrimary:         mustHex("#eff1f5"),
		bgBase:            mustHex("#eff1f5"),
		bgLeastVisible:    mustHex("#e6e9ef"),
		bgLessVisible:     mustHex("#dce0e8"),
		bgMostVisible:     mustHex("#ccd0da"),
		separator:         mustHex("#ccd0da"),
		destructive:       mustHex("#d20f39"),
		error:             mustHex("#d20f39"),
		warningSubtle:     mustHex("#df8e1d"),
		warning:           mustHex("#df8e1d"),
		attention:         mustHex("#fe640b"),
		busy:              mustHex("#8839ef"),
		info:              mustHex("#1e66f5"),
		infoMoreSubtle:    mustHex("#209fb5"),
		infoMostSubtle:    mustHex("#04a5e5"),
		success:           mustHex("#40a02b"),
		successMoreSubtle: mustHex("#179299"),
		successMostSubtle: mustHex("#40a02b"),
		yolo:              mustHex("#fe640b"),
		plan:              mustHex("#1e66f5"),
		planMoreSubtle:    mustHex("#8c8fa1"),
		button:            mustHex("#8839ef"),
		buttonSubtle:      mustHex("#dce0e8"),
		buttonInactive:    mustHex("#ccd0da"),
		buttonHovered:     mustHex("#7287fd"),
		ansiBlack:         mustHex("#5c5f77"),
		ansiRed:           mustHex("#d20f39"),
		ansiGreen:         mustHex("#40a02b"),
		ansiYellow:        mustHex("#df8e1d"),
		ansiBlue:          mustHex("#1e66f5"),
		ansiMagenta:       mustHex("#ea76cb"),
		ansiCyan:          mustHex("#179299"),
		ansiWhite:         mustHex("#6c6f85"),
		ansiBrightBlack:   mustHex("#8c8fa1"),
		ansiBrightRed:     mustHex("#d20f39"),
		ansiBrightGreen:   mustHex("#40a02b"),
		ansiBrightYellow:  mustHex("#df8e1d"),
		ansiBrightBlue:    mustHex("#1e66f5"),
		ansiBrightMagenta: mustHex("#ea76cb"),
		ansiBrightCyan:    mustHex("#179299"),
		ansiBrightWhite:   mustHex("#4c4f69"),
	}
}

func nordOpts() paletteOpts {
	return paletteOpts{
		primary:           mustHex("#88c0d0"),
		secondary:         mustHex("#8fbcbb"),
		accent:            mustHex("#81a1c1"),
		keyword:           mustHex("#81a1c1"),
		fgBase:            mustHex("#eceff4"),
		fgSubtle:          mustHex("#d8dee9"),
		fgMoreSubtle:      mustHex("#a9b3c5"),
		fgMostSubtle:      mustHex("#7b88a1"),
		onPrimary:         mustHex("#2e3440"),
		bgBase:            mustHex("#2e3440"),
		bgLeastVisible:    mustHex("#3b4252"),
		bgLessVisible:     mustHex("#434c5e"),
		bgMostVisible:     mustHex("#4c566a"),
		separator:         mustHex("#4c566a"),
		destructive:       mustHex("#bf616a"),
		error:             mustHex("#bf616a"),
		warningSubtle:     mustHex("#ebcb8b"),
		warning:           mustHex("#ebcb8b"),
		attention:         mustHex("#d08770"),
		busy:              mustHex("#88c0d0"),
		info:              mustHex("#81a1c1"),
		infoMoreSubtle:    mustHex("#88c0d0"),
		infoMostSubtle:    mustHex("#5e81ac"),
		success:           mustHex("#a3be8c"),
		successMoreSubtle: mustHex("#8fbcbb"),
		successMostSubtle: mustHex("#88c0d0"),
		yolo:              mustHex("#d08770"),
		plan:              mustHex("#b48ead"),
		planMoreSubtle:    mustHex("#4c566a"),
		button:            mustHex("#88c0d0"),
		buttonSubtle:      mustHex("#434c5e"),
		buttonInactive:    mustHex("#4c566a"),
		buttonHovered:     mustHex("#81a1c1"),
		ansiBlack:         mustHex("#3b4252"),
		ansiRed:           mustHex("#bf616a"),
		ansiGreen:         mustHex("#a3be8c"),
		ansiYellow:        mustHex("#ebcb8b"),
		ansiBlue:          mustHex("#81a1c1"),
		ansiMagenta:       mustHex("#b48ead"),
		ansiCyan:          mustHex("#88c0d0"),
		ansiWhite:         mustHex("#e5e9f0"),
		ansiBrightBlack:   mustHex("#4c566a"),
		ansiBrightRed:     mustHex("#bf616a"),
		ansiBrightGreen:   mustHex("#a3be8c"),
		ansiBrightYellow:  mustHex("#ebcb8b"),
		ansiBrightBlue:    mustHex("#81a1c1"),
		ansiBrightMagenta: mustHex("#b48ead"),
		ansiBrightCyan:    mustHex("#8fbcbb"),
		ansiBrightWhite:   mustHex("#eceff4"),
	}
}

func rosePineOpts() paletteOpts {
	return paletteOpts{
		primary:           mustHex("#ebbcba"),
		secondary:         mustHex("#c4a7e7"),
		accent:            mustHex("#9ccfd8"),
		keyword:           mustHex("#31748f"),
		fgBase:            mustHex("#e0def4"),
		fgSubtle:          mustHex("#e0def4"),
		fgMoreSubtle:      mustHex("#908caa"),
		fgMostSubtle:      mustHex("#6e6a86"),
		onPrimary:         mustHex("#191724"),
		bgBase:            mustHex("#191724"),
		bgLeastVisible:    mustHex("#1f1d2e"),
		bgLessVisible:     mustHex("#26233a"),
		bgMostVisible:     mustHex("#403d52"),
		separator:         mustHex("#403d52"),
		destructive:       mustHex("#eb6f92"),
		error:             mustHex("#eb6f92"),
		warningSubtle:     mustHex("#f6c177"),
		warning:           mustHex("#f6c177"),
		attention:         mustHex("#f6c177"),
		busy:              mustHex("#ebbcba"),
		info:              mustHex("#9ccfd8"),
		infoMoreSubtle:    mustHex("#9ccfd8"),
		infoMostSubtle:    mustHex("#31748f"),
		success:           mustHex("#9ccfd8"),
		successMoreSubtle: mustHex("#9ccfd8"),
		successMostSubtle: mustHex("#ebbcba"),
		yolo:              mustHex("#eb6f92"),
		plan:              mustHex("#c4a7e7"),
		planMoreSubtle:    mustHex("#6e6a86"),
		button:            mustHex("#ebbcba"),
		buttonSubtle:      mustHex("#26233a"),
		buttonInactive:    mustHex("#403d52"),
		buttonHovered:     mustHex("#c4a7e7"),
		ansiBlack:         mustHex("#26233a"),
		ansiRed:           mustHex("#eb6f92"),
		ansiGreen:         mustHex("#31748f"),
		ansiYellow:        mustHex("#f6c177"),
		ansiBlue:          mustHex("#9ccfd8"),
		ansiMagenta:       mustHex("#c4a7e7"),
		ansiCyan:          mustHex("#ebbcba"),
		ansiWhite:         mustHex("#e0def4"),
		ansiBrightBlack:   mustHex("#6e6a86"),
		ansiBrightRed:     mustHex("#eb6f92"),
		ansiBrightGreen:   mustHex("#31748f"),
		ansiBrightYellow:  mustHex("#f6c177"),
		ansiBrightBlue:    mustHex("#9ccfd8"),
		ansiBrightMagenta: mustHex("#c4a7e7"),
		ansiBrightCyan:    mustHex("#ebbcba"),
		ansiBrightWhite:   mustHex("#e0def4"),
	}
}

func draculaOpts() paletteOpts {
	return paletteOpts{
		primary:           mustHex("#bd93f9"),
		secondary:         mustHex("#ff79c6"),
		accent:            mustHex("#8be9fd"),
		keyword:           mustHex("#ff79c6"),
		fgBase:            mustHex("#f8f8f2"),
		fgSubtle:          mustHex("#f8f8f2"),
		fgMoreSubtle:      mustHex("#adb5cb"),
		fgMostSubtle:      mustHex("#6272a4"),
		onPrimary:         mustHex("#282a36"),
		bgBase:            mustHex("#282a36"),
		bgLeastVisible:    mustHex("#21222c"),
		bgLessVisible:     mustHex("#343746"),
		bgMostVisible:     mustHex("#44475a"),
		separator:         mustHex("#44475a"),
		destructive:       mustHex("#ff5555"),
		error:             mustHex("#ff5555"),
		warningSubtle:     mustHex("#f1fa8c"),
		warning:           mustHex("#ffb86c"),
		attention:         mustHex("#ffb86c"),
		busy:              mustHex("#bd93f9"),
		info:              mustHex("#8be9fd"),
		infoMoreSubtle:    mustHex("#8be9fd"),
		infoMostSubtle:    mustHex("#6272a4"),
		success:           mustHex("#50fa7b"),
		successMoreSubtle: mustHex("#50fa7b"),
		successMostSubtle: mustHex("#50fa7b"),
		yolo:              mustHex("#ffb86c"),
		plan:              mustHex("#8be9fd"),
		planMoreSubtle:    mustHex("#6272a4"),
		button:            mustHex("#bd93f9"),
		buttonSubtle:      mustHex("#343746"),
		buttonInactive:    mustHex("#44475a"),
		buttonHovered:     mustHex("#ff79c6"),
		ansiBlack:         mustHex("#21222c"),
		ansiRed:           mustHex("#ff5555"),
		ansiGreen:         mustHex("#50fa7b"),
		ansiYellow:        mustHex("#f1fa8c"),
		ansiBlue:          mustHex("#bd93f9"),
		ansiMagenta:       mustHex("#ff79c6"),
		ansiCyan:          mustHex("#8be9fd"),
		ansiWhite:         mustHex("#f8f8f2"),
		ansiBrightBlack:   mustHex("#6272a4"),
		ansiBrightRed:     mustHex("#ff6e6e"),
		ansiBrightGreen:   mustHex("#69ff94"),
		ansiBrightYellow:  mustHex("#ffffa5"),
		ansiBrightBlue:    mustHex("#d6acff"),
		ansiBrightMagenta: mustHex("#ff92df"),
		ansiBrightCyan:    mustHex("#a4ffff"),
		ansiBrightWhite:   mustHex("#ffffff"),
	}
}
