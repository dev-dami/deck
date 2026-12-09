package theme

import (
	"image/color"
	"sort"
	"strings"
)

// TonePalette holds Deck's desktop tokens for dark and light looks.
type TonePalette struct {
	Canvas, Surface1, Surface2, Code, Bubble, Selected, Control color.Color
	Hairline, HairlineStrong                                    color.Color
	Text, Secondary, Muted, Faint, Quaternary                   color.Color
	Signal, OnSignal, Link                                      color.Color
	Destructive, DestructiveText                                color.Color
	Warning, WarningText                                        color.Color
	Success, SuccessText                                        color.Color
	Teal, Purple, Indigo, Yellow, Pink                          color.Color
	DiffAddText, DiffDelText                                    color.Color
	Claude, Codex, Opencode, Antigravity, Pi                    color.Color
}

// Dark is Deck's default dark look (Liquid Glass on Apple's system colours).
var Dark = TonePalette{
	Canvas:         mustHex("#19191b"),
	Surface1:       mustHex("#222225"),
	Surface2:       mustHex("#2a2a2d"),
	Code:           mustHex("#141416"),
	Bubble:         mustHex("#1e3856"),
	Selected:       mustHex("#353537"),
	Control:        mustHex("#3a3a3c"),
	Hairline:       mustHex("#303032"),
	HairlineStrong: mustHex("#3e3e40"),

	Text:       mustHex("#e3e3e5"),
	Secondary:  mustHex("#c7c7cc"),
	Muted:      mustHex("#a1a1a6"),
	Faint:      mustHex("#8e8e93"),
	Quaternary: mustHex("#636366"),

	Signal:   mustHex("#0a84ff"),
	OnSignal: mustHex("#ffffff"),
	Link:     mustHex("#409cff"),

	Destructive:     mustHex("#ff453a"),
	DestructiveText: mustHex("#ff6961"),
	Warning:         mustHex("#ff9f0a"),
	WarningText:     mustHex("#ffb340"),
	Success:         mustHex("#30d158"),
	SuccessText:     mustHex("#30d158"),

	Teal:   mustHex("#64d2ff"),
	Purple: mustHex("#bf5af2"),
	Indigo: mustHex("#5e5ce6"),
	Yellow: mustHex("#ffd60a"),
	Pink:   mustHex("#ff375f"),

	DiffAddText: mustHex("#5fe07f"),
	DiffDelText: mustHex("#ff7b72"),

	Claude:      mustHex("#ff9f5a"),
	Codex:       mustHex("#a1a1a6"),
	Opencode:    mustHex("#64d2ff"),
	Antigravity: mustHex("#bf5af2"),
	Pi:          mustHex("#30d158"),
}

// Light is Deck's light look.
var Light = TonePalette{
	Canvas:         mustHex("#fbfbfd"),
	Surface1:       mustHex("#f3f3f6"),
	Surface2:       mustHex("#ededf0"),
	Code:           mustHex("#f3f3f6"),
	Bubble:         mustHex("#d2e2f6"),
	Selected:       mustHex("#e8e8eb"),
	Control:        mustHex("#d1d1d6"),
	Hairline:       mustHex("#e2e2e4"),
	HairlineStrong: mustHex("#d3d3d5"),

	Text:       mustHex("#1d1d1f"),
	Secondary:  mustHex("#3a3a3c"),
	Muted:      mustHex("#636366"),
	Faint:      mustHex("#78787d"),
	Quaternary: mustHex("#aeaeb2"),

	Signal:   mustHex("#007aff"),
	OnSignal: mustHex("#ffffff"),
	Link:     mustHex("#0066cc"),

	Destructive:     mustHex("#ff3b30"),
	DestructiveText: mustHex("#d70015"),
	Warning:         mustHex("#ff9500"),
	WarningText:     mustHex("#c93400"),
	Success:         mustHex("#28cd41"),
	SuccessText:     mustHex("#248a3d"),

	Teal:   mustHex("#0077a8"),
	Purple: mustHex("#8944ab"),
	Indigo: mustHex("#5856d6"),
	Yellow: mustHex("#a05a00"),
	Pink:   mustHex("#d30f45"),

	DiffAddText: mustHex("#1a7f37"),
	DiffDelText: mustHex("#c4161c"),

	Claude:      mustHex("#c4581b"),
	Codex:       mustHex("#6e6e73"),
	Opencode:    mustHex("#0077a8"),
	Antigravity: mustHex("#8944ab"),
	Pi:          mustHex("#248a3d"),
}

// Kinds are the agent kinds with a tint and a mark of their own.
var Kinds = []string{"claude", "codex", "opencode", "antigravity", "pi"}

// Tint returns an agent kind's color (dark palette), or Muted for any other kind.
func Tint(kind string) color.Color {
	switch kind {
	case "claude":
		return Dark.Claude
	case "codex":
		return Dark.Codex
	case "opencode":
		return Dark.Opencode
	case "antigravity":
		return Dark.Antigravity
	case "pi":
		return Dark.Pi
	}
	return Dark.Muted
}

// Mark returns the short glyph representing an agent kind.
func Mark(kind string) string {
	switch kind {
	case "claude":
		return "✻"
	case "codex":
		return ">_"
	case "opencode":
		return "▯"
	case "antigravity":
		return "◎"
	case "pi":
		return "π"
	}
	return "▌"
}

var namedColors = func() map[string]color.Color {
	m := map[string]color.Color{}
	for n, h := range map[string]string{
		"ink": "#0e1211", "slate": "#141918", "coal": "#1a201f", "shale": "#222928", "rule": "#2a3130", "stone": "#3a4341",
		"fog": "#6f7a77", "mist": "#bfc8c5", "paper": "#f5f8f7",
		"mint": "#5fd7af", "teal": "#2fa387", "deepteal": "#1d6b59", "seafoam": "#a8ebd4",
		"amber": "#e8b04b", "honey": "#f2cc7a", "coral": "#f0716a", "ember": "#d9534f", "moss": "#9ccb8a", "fern": "#6fa35e",
		"sky": "#7fb8ff", "dusk": "#5b7fb0", "plum": "#b48ead", "addbg": "#1c2a1c", "delbg": "#2e1c1b",
	} {
		m[n] = mustHex(h)
	}
	d := Dark
	for n, c := range map[string]color.Color{
		"canvas": d.Canvas, "surface1": d.Surface1, "surface2": d.Surface2, "code": d.Code, "bubble": d.Bubble,
		"hairline": d.Hairline, "hairlinestrong": d.HairlineStrong,
		"fg": d.Text, "secondary": d.Secondary, "muted": d.Muted, "faint": d.Faint, "quaternary": d.Quaternary,
		"signal": d.Signal, "link": d.Link,
		"destructive": d.Destructive, "warning": d.Warning, "success": d.Success,
		"cyan": d.Teal, "purple": d.Purple, "indigo": d.Indigo, "yellow": d.Yellow, "pink": d.Pink,
		"claude": d.Claude, "codex": d.Codex, "opencode": d.Opencode, "antigravity": d.Antigravity, "pi": d.Pi,
	} {
		m[n] = c
	}
	return m
}()

// Names returns all named palette colors, sorted.
func Names() []string {
	out := make([]string, 0, len(namedColors))
	for n := range namedColors {
		out = append(out, n)
	}
	sort.Strings(out)
	return out
}

// ByName returns the "#rrggbb" hex of a named palette color (case-insensitive).
func ByName(name string) (string, bool) {
	c, ok := namedColors[strings.ToLower(name)]
	if !ok {
		return "", false
	}
	return Hex(c), true
}

// NameFromHex returns the canonical palette name for a hex color, or "" if none.
func NameFromHex(hex string) string {
	hex = strings.ToLower(hex)
	for _, n := range Names() {
		if Hex(namedColors[n]) == hex {
			return n
		}
	}
	return ""
}
