// Package theme provides Deck's resolved color palettes and agent kind tones
// in pure Go, with no terminal rendering dependencies.
package theme

import (
	"image/color"
	"math"
	"strconv"
	"strings"
)

// hexColor parses a "#rrggbb" (or "#rgb") string into an opaque color.NRGBA.
// Returns nil when s is not a valid hex color.
func parseHexColor(s string) color.Color {
	s = strings.TrimPrefix(s, "#")
	switch len(s) {
	case 3:
		r, err1 := strconv.ParseUint(s[0:1], 16, 8)
		g, err2 := strconv.ParseUint(s[1:2], 16, 8)
		b, err3 := strconv.ParseUint(s[2:3], 16, 8)
		if err1 != nil || err2 != nil || err3 != nil {
			return nil
		}
		return color.NRGBA{R: uint8(r * 17), G: uint8(g * 17), B: uint8(b * 17), A: 0xff}
	case 6:
		v, err := strconv.ParseUint(s, 16, 32)
		if err != nil {
			return nil
		}
		return color.NRGBA{R: uint8(v >> 16), G: uint8((v >> 8) & 0xff), B: uint8(v & 0xff), A: 0xff}
	case 8:
		v, err := strconv.ParseUint(s, 16, 32)
		if err != nil {
			return nil
		}
		return color.NRGBA{R: uint8(v >> 24), G: uint8((v >> 16) & 0xff), B: uint8((v >> 8) & 0xff), A: uint8(v & 0xff)}
	default:
		return nil
	}
}

func mustHex(s string) color.Color {
	c := parseHexColor(s)
	if c == nil {
		panic("theme: invalid hex color " + s)
	}
	return c
}

// Hex formats c as "#rrggbb". Returns "" for nil.
func Hex(c color.Color) string {
	if c == nil {
		return ""
	}
	r, g, b, _ := c.RGBA()
	const digits = "0123456789abcdef"
	out := []byte{'#', 0, 0, 0, 0, 0, 0}
	for i, v := range []uint32{r >> 8, g >> 8, b >> 8} {
		out[1+2*i], out[2+2*i] = digits[v>>4], digits[v&15]
	}
	return string(out)
}

// D65 reference white for CIELAB conversions.
var d65 = [3]float64{0.95047, 1.00000, 1.08883}

func linearize(v float64) float64 {
	if v <= 0.04045 {
		return v / 12.92
	}
	return math.Pow((v+0.055)/1.055, 2.4)
}

func delinearize(v float64) float64 {
	if v <= 0.0031308 {
		return 12.92 * v
	}
	return 1.055*math.Pow(v, 1.0/2.4) - 0.055
}

func labF(t float64) float64 {
	if t > 6.0/29.0*6.0/29.0*6.0/29.0 {
		return math.Cbrt(t)
	}
	return t/3.0*29.0/6.0*29.0/6.0 + 4.0/29.0
}

func labFInv(t float64) float64 {
	if t > 6.0/29.0 {
		return t * t * t
	}
	return 3.0 * 6.0 / 29.0 * 6.0 / 29.0 * (t - 4.0/29.0)
}

func colorToLab(c color.Color) (l, a, b float64) {
	r16, g16, b16, _ := c.RGBA()
	r := linearize(float64(r16) / 65535.0)
	g := linearize(float64(g16) / 65535.0)
	bl := linearize(float64(b16) / 65535.0)

	x := 0.41239079926595948*r + 0.35758433938387796*g + 0.18048078840183429*bl
	y := 0.21263900587151036*r + 0.71516867876775593*g + 0.072192315360733715*bl
	z := 0.019330818715591851*r + 0.11919477979462599*g + 0.95053215224966058*bl

	fy := labF(y / d65[1])
	l = 1.16*fy - 0.16
	a = 5.0 * (labF(x/d65[0]) - fy)
	b = 2.0 * (fy - labF(z/d65[2]))
	return l, a, b
}

func labToColor(l, a, b float64) color.Color {
	l2 := (l + 0.16) / 1.16
	x := d65[0] * labFInv(l2+a/5.0)
	y := d65[1] * labFInv(l2)
	z := d65[2] * labFInv(l2-b/2.0)

	lr := 3.2409699419045214*x - 1.5373831775700935*y - 0.49861076029300328*z
	lg := -0.96924363628087983*x + 1.8759675015077207*y + 0.041555057407175613*z
	lb := 0.055630079696993609*x - 0.20397695888897657*y + 1.0569715142428786*z

	clampByte := func(v float64) uint8 {
		v = math.Max(0, math.Min(1, delinearize(v)))
		return uint8(uint32(v*65535.0+0.5) >> 8)
	}
	return color.NRGBA{
		R: clampByte(lr),
		G: clampByte(lg),
		B: clampByte(lb),
		A: 0xff,
	}
}

// blendTint blends fg over bg in CIELAB with the given fraction of fg
// (0 returns bg, 1 returns fg), matching the historical lipgloss.Blend1D
// 101-step quantization.
func blendTint(fg, bg color.Color, fraction float64) color.Color {
	const steps = 101
	i := min(int(math.Round((1-fraction)*(steps-1))), steps-1)
	t := float64(i) / float64(steps-1)
	l1, a1, b1 := colorToLab(fg)
	l2, a2, b2 := colorToLab(bg)
	return labToColor(l1+t*(l2-l1), a1+t*(a2-a1), b1+t*(b2-b1))
}
