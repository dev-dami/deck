package chat

import (
	"strings"
	"testing"

	"github.com/dev-dami/deck/internal/message"
	"github.com/dev-dami/deck/internal/ui/styles"
	"github.com/stretchr/testify/require"
)

func TestAssistantTurnEndRendering(t *testing.T) {
	t.Parallel()

	for _, theme := range []struct {
		name string
		sty  styles.Styles
	}{
		{"dark", styles.DeckDark()},
		{"light", styles.DeckLight()},
	} {
		t.Run(theme.name, func(t *testing.T) {
			t.Parallel()
			sty := theme.sty

			for _, end := range []string{"done", "handoff", "blocked"} {
				t.Run(end, func(t *testing.T) {
					t.Parallel()
					msg := assistantWith(
						message.TextContent{Text: "All checks ran."},
						message.Finish{Reason: message.FinishReasonEndTurn, Time: 1, TurnEnd: end},
					)
					item := NewAssistantMessageItem(&sty, msg)
					out := stripStyle(item.Render(80))
					lines := strings.Split(out, "\n")

					found := -1
					for i, l := range lines {
						if strings.TrimSpace(l) == end {
							found = i
						}
					}
					require.Greater(t, found, 0, "expected %q turn-end line in:\n%s", end, out)
					require.Empty(t, strings.TrimSpace(lines[found-1]),
						"turn-end indicator should be set off from content above it")
				})
			}

			for _, tc := range []struct {
				name string
				end  string
			}{
				{"continue", "continue"},
				{"empty", ""},
				{"unknown", "something-else"},
			} {
				t.Run("omits_"+tc.name, func(t *testing.T) {
					t.Parallel()
					msg := assistantWith(
						message.TextContent{Text: "All checks ran."},
						message.Finish{Reason: message.FinishReasonEndTurn, Time: 1, TurnEnd: tc.end},
					)
					item := NewAssistantMessageItem(&sty, msg)
					out := stripStyle(item.Render(80))
					for _, word := range []string{"done", "handoff", "blocked", "continue", "something-else"} {
						require.NotContains(t, out, word, "must not render %q for turn_end=%q", word, tc.end)
					}
				})
			}
		})
	}
}

func TestAssistantTurnEndPrefixCacheInvalidation(t *testing.T) {
	t.Parallel()

	sty := styles.DeckDark()
	msg := assistantWith(
		message.TextContent{Text: "Waiting for your decision."},
		message.Finish{Reason: message.FinishReasonEndTurn, Time: 1},
	)
	item := NewAssistantMessageItem(&sty, msg).(*AssistantMessageItem)

	before := stripStyle(item.Render(80))
	require.NotContains(t, before, "blocked")

	msg.SetTurnEnd("blocked")
	item.SetMessage(msg)

	after := stripStyle(item.Render(80))
	require.Contains(t, after, "blocked")
}

func TestAssistantTurnEndYieldsToErrorAndCanceled(t *testing.T) {
	t.Parallel()

	sty := styles.DeckDark()
	msg := assistantWith(
		message.TextContent{Text: "Partial reply."},
		message.Finish{Reason: message.FinishReasonCanceled, Time: 1, TurnEnd: "blocked"},
	)
	item := NewAssistantMessageItem(&sty, msg)
	out := stripStyle(item.Render(80))
	require.Contains(t, out, "Canceled")
	require.NotContains(t, out, "blocked")
}
