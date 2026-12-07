package auth

import (
	"context"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"github.com/evilperson1337/requestarr/internal/apierror"
	"github.com/evilperson1337/requestarr/internal/domain"
	"io"
	"log/slog"
	"net/http"
	"net/netip"
	"net/url"
	"strings"
	"sync"
	"time"

	"github.com/evilperson1337/requestarr/internal/auth/oidc"
	"github.com/evilperson1337/requestarr/internal/authsettings"
)

const sessionCookie = "requestarr_session"
const preauthCookie = "requestarr_oidc_preauth"
const lifetime = 12 * time.Hour

type Handler struct {
	Repo     Repository
	Provider oidc.Provider
	// OIDC returns the live immutable snapshot; static Provider is retained for embedders.
	OIDC                      func() *authsettings.Snapshot
	pendingMu                 sync.Mutex
	pending                   map[string]pendingOIDC
	Issuer, PublicURL, Secret string
	// AllowedOrigins are exact additional origins for development-only access
	// paths such as a test instance opened through its LAN address.
	AllowedOrigins []string
	Secure         bool

	// The local administrator (D040). Local may be nil, which turns local
	// sign-in off. Hasher, Clock, Throttle and Logger default sensibly.
	Local LocalStore
	// GroupRoles applies the role the person's groups map to. Nil turns group
	// mapping off whatever the settings say.
	GroupRoles GroupRoleStore
	// Approvals reports the media types a person's new requests start approved for. Nil reports none.
	Approvals AutomaticApproval
	Hasher    PasswordHasher
	Clock     func() time.Time
	Throttle  *Throttle
	Logger    *slog.Logger
	// Diagnostics judges "Authorization: Bearer rqd_..." (D043). Nil means
	// every bearer request is refused.
	Diagnostics *DiagnosticsTokens
	// TrustedProxies are the reverse proxies whose X-Forwarded-For is believed
	// when finding the client address. Empty means never (D040).
	TrustedProxies []netip.Prefix
	// Sleep holds a failed sign-in response; nil uses a real timer.
	Sleep func(ctx context.Context, d time.Duration)

	throttleOnce, dummyOnce, auditOnce sync.Once
	auditLim                           *auditLimiter
	dummy                              string
	bearer                             bearerState
}

func (h *Handler) Register(mux *http.ServeMux) {
	if h.Local != nil {
		h.dummyHash() // made now, at startup, so the first unknown username costs no extra hash
	}
	mux.HandleFunc("GET /auth/login", h.login)
	mux.HandleFunc("GET /auth/callback", h.callback)
	mux.HandleFunc("POST /auth/logout", h.logout)
	mux.HandleFunc("GET /auth/me", h.me)
	mux.HandleFunc("POST /auth/local/login", h.localLogin)
	mux.Handle("POST /auth/local/password", h.CSRFMiddleware(http.HandlerFunc(h.changePassword)))
}

func requireEOF(d *json.Decoder) error {
	var extra json.RawMessage
	if err := d.Decode(&extra); err != io.EOF {
		if err == nil {
			return errors.New("trailing JSON value")
		}
		return err
	}
	return nil
}
func (h *Handler) login(w http.ResponseWriter, r *http.Request) {
	snap := &authsettings.Snapshot{Provider: h.Provider, Issuer: h.Issuer}
	if h.OIDC != nil {
		snap = h.OIDC()
	}
	if snap == nil || snap.Provider == nil {
		h.log(r.Context(), slog.LevelWarn, "OIDC sign-in failed", "stage", "login", "step", "start", "reason", "oidc_not_active")
		apierror.Write(w, r, 503, "oidc_unavailable", "OIDC sign-in is not available; use administrator sign-in")
		return
	}

	preauth, err := oidc.RandomValue()
	if err != nil {
		h.log(r.Context(), slog.LevelError, "OIDC sign-in failed", "stage", "login", "step", "start", "reason", "random_value_failed")
		apierror.Write(w, r, 500, "auth_unavailable", "auth unavailable")
		return
	}
	state, err := oidc.RandomValue()
	if err != nil {
		h.log(r.Context(), slog.LevelError, "OIDC sign-in failed", "stage", "login", "step", "start", "reason", "random_value_failed")
		apierror.Write(w, r, 500, "auth_unavailable", "auth unavailable")
		return
	}
	nonce, err := oidc.RandomValue()
	if err != nil {
		h.log(r.Context(), slog.LevelError, "OIDC sign-in failed", "stage", "login", "step", "start", "reason", "random_value_failed")
		apierror.Write(w, r, 500, "auth_unavailable", "auth unavailable")
		return
	}
	verifier, err := oidc.RandomValue()
	if err != nil {
		h.log(r.Context(), slog.LevelError, "OIDC sign-in failed", "stage", "login", "step", "start", "reason", "random_value_failed")
		apierror.Write(w, r, 500, "auth_unavailable", "auth unavailable")
		return
	}
	if err = h.Repo.SaveTransaction(r.Context(), HashString(h.Secret, state), nonce, verifier, HashString(h.Secret, preauth), h.now().Add(5*time.Minute)); err != nil {
		h.log(r.Context(), slog.LevelError, "OIDC sign-in failed", "stage", "login", "step", "save_transaction", "reason", "storage_error")
		apierror.Write(w, r, 500, "auth_unavailable", "auth unavailable")
		return
	}
	if !h.rememberOIDC(HashString(h.Secret, state), snap) {
		h.log(r.Context(), slog.LevelWarn, "OIDC sign-in failed", "stage", "login", "step", "remember_snapshot", "reason", "too_many_pending_sign_ins")
		apierror.Write(w, r, 503, "auth_unavailable", "too many pending sign-ins; try again shortly")
		return
	}
	http.SetCookie(w, &http.Cookie{Name: preauthCookie, Value: preauth, Path: "/api/v1/auth", HttpOnly: true, Secure: h.Secure, SameSite: http.SameSiteLaxMode, MaxAge: 300})
	http.SetCookie(w, &http.Cookie{Name: "requestarr_oidc_state", Value: state, Path: "/api/v1/auth", HttpOnly: true, Secure: h.Secure, SameSite: http.SameSiteLaxMode, MaxAge: 300})
	http.Redirect(w, r, snap.Provider.AuthorizationURL(state, nonce, oidc.PKCEChallenge(verifier)), http.StatusFound)
}
func (h *Handler) callback(w http.ResponseWriter, r *http.Request) {
	c, err := r.Cookie("requestarr_oidc_state")
	if err != nil || !Equal(c.Value, r.URL.Query().Get("state")) {
		h.log(r.Context(), slog.LevelWarn, "OIDC sign-in failed", "stage", "callback", "step", "state_cookie", "reason", "missing_or_mismatch")
		apierror.Write(w, r, 400, "invalid_login_transaction", "invalid login transaction")
		return
	}
	preauth, err := r.Cookie(preauthCookie)
	if err != nil {
		h.log(r.Context(), slog.LevelWarn, "OIDC sign-in failed", "stage", "callback", "step", "preauth_cookie", "reason", "missing")
		apierror.Write(w, r, 400, "invalid_login_transaction", "invalid login transaction")
		return
	}
	clearCookie(w, preauthCookie, "/api/v1/auth", h.Secure)
	clearCookie(w, "requestarr_oidc_state", "/api/v1/auth", h.Secure)
	nonce, verifier, err := h.Repo.ConsumeTransaction(r.Context(), HashString(h.Secret, c.Value), HashString(h.Secret, preauth.Value), h.now())
	if err != nil {
		h.log(r.Context(), slog.LevelWarn, "OIDC sign-in failed", "stage", "callback", "step", "consume_transaction", "reason", "unknown_or_expired")
		apierror.Write(w, r, 400, "invalid_login_transaction", "invalid login transaction")
		return
	}
	snap := h.takeOIDC(HashString(h.Secret, c.Value))
	if snap == nil {
		h.log(r.Context(), slog.LevelWarn, "OIDC sign-in failed", "stage", "callback", "step", "login_snapshot", "reason", "expired_or_unknown")
		apierror.Write(w, r, 400, "invalid_login_transaction", "login expired; start sign-in again")
		return
	}
	if r.URL.Query().Get("error") != "" {
		h.log(r.Context(), slog.LevelWarn, "OIDC sign-in failed: the identity provider returned an error", "stage", "callback", "step", "provider_response", "reason", "oauth_"+oidc.OAuthErrorCode(r.URL.Query().Get("error")))
		apierror.Write(w, r, 401, "sign_in_rejected", "identity provider rejected sign-in")
		return
	}
	id, err := snap.Provider.Exchange(r.Context(), r.URL.Query().Get("code"), verifier, nonce)
	if err != nil {
		h.signInFailed(r.Context(), "callback", err)
		apierror.Write(w, r, 401, "sign_in_failed", "sign-in failed")
		return
	}
	uid, err := oidc.RandomUUID()
	if err != nil {
		h.log(r.Context(), slog.LevelError, "OIDC sign-in failed", "stage", "callback", "step", "user_id", "reason", "random_value_failed")
		apierror.Write(w, r, 500, "auth_unavailable", "auth unavailable")
		return
	}
	u, err := h.Repo.Login(r.Context(), snap.Issuer, id.Subject, id.Email, id.DisplayName, uid, h.now())
	if err != nil {
		h.log(r.Context(), slog.LevelError, "OIDC sign-in failed", "stage", "callback", "step", "save_user", "reason", "storage_error")
		apierror.Write(w, r, 500, "sign_in_failed", "sign-in failed")
		return
	}
	if err = h.applyGroupRole(r.Context(), snap, u, id); err != nil {
		h.log(r.Context(), slog.LevelError, "OIDC sign-in failed", "stage", "callback", "step", "apply_group_role", "reason", "storage_error")
		apierror.Write(w, r, 500, "sign_in_failed", "sign-in failed")
		return
	}
	if err = h.issueSession(w, r, u.ID); err != nil {
		h.log(r.Context(), slog.LevelError, "OIDC sign-in failed", "stage", "callback", "step", "issue_session", "reason", "storage_error")
		apierror.Write(w, r, 500, "auth_unavailable", "auth unavailable")
		return
	}
	http.Redirect(w, r, h.PublicURL+"/", http.StatusSeeOther)
}

// signInFailed logs a failed code exchange or ID token check by its fixed
// step and reason (oidc.SignInError), never the code, a token or the
// provider's own text, so Settings, Logs says what to fix.
func (h *Handler) signInFailed(ctx context.Context, stage string, err error) {
	var failure *oidc.SignInError
	if errors.As(err, &failure) {
		h.log(ctx, slog.LevelWarn, "OIDC sign-in failed", "stage", stage, "step", failure.Step, "reason", failure.Reason)
		return
	}
	h.log(ctx, slog.LevelWarn, "OIDC sign-in failed", "stage", stage, "step", "exchange", "reason", "unknown")
}

// issueSession creates a session for the user and sets its cookies.
func (h *Handler) issueSession(w http.ResponseWriter, r *http.Request, userID string) error {
	return h.issueSessionUsing(w, r, userID, h.Repo.CreateSession)
}

func (h *Handler) issueSessionUsing(w http.ResponseWriter, r *http.Request, userID string, create func(context.Context, string, []byte, []byte, time.Time) error) error {
	token, err := oidc.RandomValue()
	if err != nil {
		return err
	}
	csrf, err := oidc.RandomValue()
	if err != nil {
		return err
	}
	exp := h.now().Add(lifetime)
	if err = create(r.Context(), userID, Hash(h.Secret, token), Hash(h.Secret, csrf), exp); err != nil {
		return err
	}
	http.SetCookie(w, &http.Cookie{Name: sessionCookie, Value: token, Path: "/", HttpOnly: true, Secure: h.Secure, SameSite: http.SameSiteLaxMode, Expires: exp})
	http.SetCookie(w, &http.Cookie{Name: "requestarr_csrf", Value: csrf, Path: "/", Secure: h.Secure, SameSite: http.SameSiteLaxMode, Expires: exp})
	return nil
}
func (h *Handler) current(r *http.Request) (User, []byte, time.Time, error) {
	c, e := r.Cookie(sessionCookie)
	if e != nil {
		return User{}, nil, time.Time{}, e
	}
	return h.Repo.GetSession(r.Context(), Hash(h.Secret, c.Value), h.now())
}

// CurrentSession reports whether the request carries a valid session.
func (h *Handler) CurrentSession(r *http.Request) (User, error) {
	u, _, _, err := h.current(r)
	return u, err
}

// automaticTypes is what the session reports; a failed read reports none rather than failing sign-in, and the
// account page says nothing is automatic, which is the safe answer (requests wait for an administrator).
func (h *Handler) automaticTypes(r *http.Request, u User) []domain.MediaType {
	if h.Approvals == nil {
		return []domain.MediaType{}
	}
	types, err := h.Approvals.AutomaticTypesFor(r.Context(), domain.Role(u.Role), u.ID)
	if err != nil || types == nil {
		return []domain.MediaType{}
	}
	return types
}

func (h *Handler) me(w http.ResponseWriter, r *http.Request) {
	u, csrf, exp, e := h.current(r)
	if e != nil {
		apierror.Write(w, r, 401, "authentication_required", "authentication required")
		return
	}
	// The synchronizer token is returned only to the authenticated same-origin client.
	var token string
	if x, err := r.Cookie("requestarr_csrf"); err == nil && subtleHashEqual(Hash(h.Secret, x.Value), csrf) {
		token = x.Value
	}
	if token == "" {
		apierror.Write(w, r, 401, "session_invalid", "session invalid")
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Session-Expires", exp.UTC().Format(time.RFC3339))
	_ = json.NewEncoder(w).Encode(struct {
		User               User                `json:"user"`
		CSRF               string              `json:"csrfToken"`
		MustChange         bool                `json:"mustChangePassword"`
		LocalAdministrator bool                `json:"localAdministrator"`
		Capabilities       domain.Capabilities `json:"capabilities"`
		AutomaticApproval  []domain.MediaType  `json:"automaticApproval"`
	}{User: u, CSRF: token, MustChange: u.MustChange, LocalAdministrator: u.LocalAdministrator, Capabilities: domain.Role(u.Role).Capabilities(), AutomaticApproval: h.automaticTypes(r, u)})
}

func (h *Handler) logout(w http.ResponseWriter, r *http.Request) {
	if !sameOrigin(r, h.PublicURL, h.AllowedOrigins...) {
		apierror.Write(w, r, 403, "origin_rejected", "origin rejected")
		return
	}
	u, csrf, _, err := h.current(r)
	_ = u
	if err != nil {
		apierror.Write(w, r, 401, "authentication_required", "authentication required")
		return
	}
	c, _ := r.Cookie(sessionCookie)
	tc, err := r.Cookie("requestarr_csrf")
	if err != nil || !subtleHashEqual(Hash(h.Secret, tc.Value), csrf) || !Equal(tc.Value, r.Header.Get("X-CSRF-Token")) {
		apierror.Write(w, r, 403, "csrf_invalid", "CSRF validation failed")
		return
	}
	if err = h.Repo.RevokeSession(r.Context(), Hash(h.Secret, c.Value), h.now()); err != nil {
		apierror.Write(w, r, 500, "logout_failed", "logout failed")
		return
	}
	clearCookie(w, sessionCookie, "/", h.Secure)
	clearCookie(w, "requestarr_csrf", "/", h.Secure)
	w.WriteHeader(http.StatusNoContent)
}
func (h *Handler) CSRFMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if unsafeMethod(r.Method) {
			if _, _, _, err := h.current(r); err != nil {
				apierror.Write(w, r, http.StatusUnauthorized, "authentication_required", "authentication required")
				return
			}
			if !sameOrigin(r, h.PublicURL, h.AllowedOrigins...) {
				apierror.Write(w, r, 403, "origin_rejected", "origin rejected")
				return
			}
			_, csrf, _, _ := h.current(r)
			tc, e := r.Cookie("requestarr_csrf")
			if e != nil || !Equal(tc.Value, r.Header.Get("X-CSRF-Token")) || !subtleHashEqual(Hash(h.Secret, tc.Value), csrf) {
				apierror.Write(w, r, 403, "csrf_invalid", "CSRF validation failed")
				return
			}
		}
		next.ServeHTTP(w, r)
	})
}

func unsafeMethod(method string) bool {
	return method != http.MethodGet && method != http.MethodHead && method != http.MethodOptions
}

func (h *Handler) RequireSession(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/auth/login" || r.URL.Path == "/auth/callback" || r.URL.Path == "/auth/me" || r.URL.Path == "/auth/logout" {
			next.ServeHTTP(w, r)
			return
		}
		if _, _, _, err := h.current(r); err != nil {
			apierror.Write(w, r, http.StatusUnauthorized, "authentication_required", "authentication required")
			return
		}
		next.ServeHTTP(w, r)
	})
}
func sameOrigin(r *http.Request, public string, allowed ...string) bool {
	origin := r.Header.Get("Origin")
	if origin == "" {
		return false
	}
	a, e := url.Parse(origin)
	if e != nil {
		return false
	}
	b, e := url.Parse(public)
	if e != nil || a.User != nil || a.Path != "" || a.RawQuery != "" || a.Fragment != "" || !strings.EqualFold(a.Scheme, b.Scheme) {
		return false
	}
	if sameOriginHost(a, b) {
		return true
	}
	for _, candidate := range allowed {
		target, err := url.Parse(candidate)
		if err == nil && target.User == nil && (target.Path == "" || target.Path == "/") && target.RawQuery == "" && target.Fragment == "" && sameOriginHost(a, target) {
			return true
		}
	}
	// Development runs may be opened through either loopback name. Keep the
	// scheme and port fixed so this does not broaden production HTTPS origins.
	if !strings.EqualFold(a.Scheme, "http") || a.Port() != b.Port() {
		return false
	}
	aHost, bHost := strings.ToLower(a.Hostname()), strings.ToLower(b.Hostname())
	return (aHost == "localhost" && bHost == "127.0.0.1") || (aHost == "127.0.0.1" && bHost == "localhost")
}

func sameOriginHost(a, b *url.URL) bool {
	return strings.EqualFold(a.Scheme, b.Scheme) && strings.EqualFold(a.Host, b.Host)
}
func subtleHashEqual(a, b []byte) bool {
	return len(a) == len(b) && subtle.ConstantTimeCompare(a, b) == 1
}
func clearCookie(w http.ResponseWriter, name, path string, secure bool) {
	http.SetCookie(w, &http.Cookie{Name: name, Value: "", Path: path, HttpOnly: name != "requestarr_csrf", Secure: secure, SameSite: http.SameSiteLaxMode, MaxAge: -1, Expires: time.Unix(1, 0)})
}

// Pending snapshots have the same lifetime as the browser-bound transaction.
// Bounded storage prevents abandoned sign-ins from retaining providers forever.
type pendingOIDC struct {
	snapshot *authsettings.Snapshot
	expires  time.Time
}

func (h *Handler) rememberOIDC(key string, snapshot *authsettings.Snapshot) bool {
	h.pendingMu.Lock()
	defer h.pendingMu.Unlock()
	now := h.now()
	if h.pending == nil {
		h.pending = map[string]pendingOIDC{}
	}
	for key, p := range h.pending {
		if !p.expires.After(now) {
			delete(h.pending, key)
		}
	}
	if len(h.pending) >= 4096 {
		return false
	}
	h.pending[key] = pendingOIDC{snapshot: snapshot, expires: now.Add(5 * time.Minute)}
	return true
}
func (h *Handler) takeOIDC(key string) *authsettings.Snapshot {
	h.pendingMu.Lock()
	defer h.pendingMu.Unlock()
	p := h.pending[key]
	delete(h.pending, key)
	if !p.expires.After(h.now()) {
		return nil
	}
	return p.snapshot
}

// GroupRoleStore sets a person's role because of their groups. It ends their
// sessions and records the change with the group-mapping source, the person
// themselves as the actor. It returns ErrLastSuperuser when the change would
// leave no superuser who can sign in.
// AutomaticApproval lists the media types a person's new requests start approved for.
type AutomaticApproval interface {
	AutomaticTypesFor(ctx context.Context, role domain.Role, userID string) ([]domain.MediaType, error)
}

type GroupRoleStore interface {
	ApplyGroupRole(ctx context.Context, userID string, role domain.Role, now time.Time) error
}

// applyGroupRole sets the role the person's groups map to, before the session
// is issued so the new session starts with it. The groups are used here and
// go nowhere else: not stored, not logged. A mapping that would leave no
// superuser is skipped with a warning and the person signs in with their role.
//
// Every OIDC sign-in logs what the mapping decided, so an operator can tell
// from Settings, Logs why a role did or did not change: the switch is off, the
// ID token has no groups claim (with the names of the claims it does have),
// no group matched (with how many groups there were), or the role it chose.
func (h *Handler) applyGroupRole(ctx context.Context, snap *authsettings.Snapshot, u User, id *oidc.Identity) error {
	if h.GroupRoles == nil {
		return nil
	}
	m := snap.Groups
	base := []any{"user_id", u.ID, "role", u.Role}
	// A provider that reports groups had the claim, whatever it says about finding it.
	claimFound := id.GroupsClaimFound || len(id.Groups) > 0
	switch {
	case !m.Enabled:
		h.log(ctx, slog.LevelInfo, "OIDC sign-in: roles from groups are off, role unchanged", append(base, "groups_claim_found", claimFound)...)
		return nil
	case !claimFound:
		h.log(ctx, slog.LevelWarn, "OIDC sign-in: the ID token has no groups claim, role unchanged; add the claim to the ID token at the identity provider (Keycloak: a Group Membership or User Realm Role mapper with Add to ID token on) or change the groups claim in Settings, Authentication",
			append(base, "groups_claim", m.Claim, "token_claims", strings.Join(id.ClaimNames, ","))...)
		return nil
	}
	role, ok := m.RoleFor(id.Groups)
	if !ok {
		h.log(ctx, slog.LevelInfo, "OIDC sign-in: no group matched a mapped group, role unchanged", append(base, "groups_claim", m.Claim, "group_count", len(id.Groups))...)
		return nil
	}
	if role == domain.Role(u.Role) {
		h.log(ctx, slog.LevelInfo, "OIDC sign-in: groups map to the role the person already has", base...)
		return nil
	}
	err := h.GroupRoles.ApplyGroupRole(ctx, u.ID, role, h.now())
	if errors.Is(err, ErrLastSuperuser) {
		h.log(ctx, slog.LevelWarn, "OIDC sign-in: group mapping skipped because it would leave no superuser who can sign in, role unchanged", base...)
		return nil
	}
	if err == nil {
		h.log(ctx, slog.LevelInfo, "OIDC sign-in: role set from groups", "user_id", u.ID, "previous_role", u.Role, "role", string(role))
	}
	return err
}

func (h *Handler) log(ctx context.Context, level slog.Level, msg string, args ...any) {
	if h.Logger != nil {
		h.Logger.Log(ctx, level, msg, args...)
	}
}
