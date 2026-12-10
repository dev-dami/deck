package config

import (
	"context"

	"charm.land/catwalk/pkg/catwalk"
)

// Providers returns the list of model providers. Deck's agents are the user's
// own CLIs, logged in on their own: there is no model provider catalogue to
// fetch, and nothing is downloaded.
func Providers(*Config, ...func(context.Context) error) ([]catwalk.Provider, error) {
	return nil, nil
}
