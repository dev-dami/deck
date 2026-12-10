package oauth

import (
	"time"
)

// minRefreshBuffer is the minimum number of seconds before actual
// expiry at which IsExpired returns true. Prevents very short-lived
// tokens from having a meaningless refresh window.
const minRefreshBuffer = 30

// OAuthClient stores the client registration and authorization-server
// endpoints captured on the first successful authorization. Persisting
// them lets a later start rebuild the oauth2 config and refresh a saved
// token without re-running discovery or the browser flow.
type OAuthClient struct {
	ClientID     string `json:"client_id,omitempty"`
	ClientSecret string `json:"client_secret,omitempty"`
	AuthURL      string `json:"auth_url,omitempty"`
	TokenURL     string `json:"token_url,omitempty"`
	AuthStyle    int    `json:"auth_style,omitempty"`
}

// Token represents an OAuth2 token.
type Token struct {
	AccessToken  string `json:"access_token"`
	RefreshToken string `json:"refresh_token,omitempty"`
	IDToken      string `json:"id_token,omitempty"`
	// AccountID is the provider account the token belongs to, extracted
	// from the ID token when the provider embeds one. The ChatGPT
	// backend requires it as a header on every request.
	AccountID string       `json:"account_id,omitempty"`
	ExpiresIn int          `json:"expires_in"`
	ExpiresAt int64        `json:"expires_at"`
	Client    *OAuthClient `json:"client,omitempty"`
}

// IsExpired checks if the token is expired or about to expire. It
// uses a buffer of max(expires_in/10, minRefreshBuffer) seconds to
// trigger proactive refresh before the token actually expires.
func (t *Token) IsExpired() bool {
	buffer := max(int64(t.ExpiresIn)/10, minRefreshBuffer)
	return time.Now().Unix() >= (t.ExpiresAt - buffer)
}
