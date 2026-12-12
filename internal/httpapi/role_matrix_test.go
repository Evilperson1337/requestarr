package httpapi

import (
	"context"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/evilperson1337/requestarr/internal/issues"
	"github.com/evilperson1337/requestarr/internal/sources"

	"github.com/evilperson1337/requestarr/internal/auth"
	"github.com/evilperson1337/requestarr/internal/buildinfo"
	"github.com/evilperson1337/requestarr/internal/checklist"
	"github.com/evilperson1337/requestarr/internal/domain"
	"github.com/evilperson1337/requestarr/internal/jobs"
	"github.com/evilperson1337/requestarr/internal/notifications"
	"github.com/evilperson1337/requestarr/internal/requests"
	"github.com/evilperson1337/requestarr/internal/secrets"
)

const matrixUserID = "11111111-1111-4111-8111-111111111111"
const matrixItemID = "22222222-2222-4222-8222-222222222222"

type mutationCase struct {
	name, pattern, path, body string
	policy                    string
	status                    int
	effect                    string
}

// This table is also the input to the production-route coverage guard. A
// valid positive request is required: denial must not be a validation error.
func mutationCases() []mutationCase {
	return []mutationCase{
		{"create recovery account", "POST /admin/settings/authentication/local-administrator", "/admin/settings/authentication/local-administrator", "", "superuser", 201, "localadmin.create"},
		{"disable recovery account", "PUT /admin/settings/authentication/local-administrator/disabled", "/admin/settings/authentication/local-administrator/disabled", `{"disabled":true}`, "superuser", 200, "localadmin.disable"},
		{"save OIDC", "PUT /admin/settings/authentication", "/admin/settings/authentication", `{"enabled":true,"providerName":"Keycloak","issuer":"https://id.test","clientId":"client","clientSecret":"canary-secret"}`, "superuser", 200, "authentication.save"},
		{"test OIDC", "POST /admin/settings/authentication/test", "/admin/settings/authentication/test", `{}`, "superuser", 200, "authentication.test"},
		{"enable OIDC", "PUT /admin/settings/authentication/enabled", "/admin/settings/authentication/enabled", `{"enabled":true}`, "superuser", 200, "authentication.enable"},
		{"discard OIDC", "DELETE /admin/settings/authentication", "/admin/settings/authentication", "", "superuser", 200, "authentication.discard"},
		{"create request", "POST /requests", "/requests", `{"catalogId":"` + matrixItemID + `","platforms":{"any":false}}`, "requester", 201, "request.create"},
		{"resolve metadata", "POST /resolve", "/resolve", `{"url":"https://www.themoviedb.org/movie/11"}`, "authenticated", 200, "metadata.resolve"},
		{"subscribe", "PUT /requests/{requestID}/subscription", "/requests/" + matrixItemID + "/subscription", "", "authenticated", 200, "request.subscribe"},
		{"leave", "DELETE /requests/{requestID}/subscription", "/requests/" + matrixItemID + "/subscription", "", "authenticated", 200, "request.leave"},
		{"approve", "POST /requests/{requestID}/transition", "/requests/" + matrixItemID + "/transition", transitionBody("approved"), "admin", 200, "request.approved"},
		{"deny", "POST /requests/{requestID}/transition", "/requests/" + matrixItemID + "/transition", transitionBody("denied"), "admin", 200, "request.denied"},
		{"cancel", "POST /requests/{requestID}/transition", "/requests/" + matrixItemID + "/transition", transitionBody("cancelled"), "admin", 200, "request.cancelled"},
		{"read notification", "POST /notifications/{notificationID}/read", "/notifications/" + matrixItemID + "/read", "", "authenticated", 204, "notification.read"},
		{"sync source", "POST /admin/sources/{source}/sync", "/admin/sources/jellyfin/sync", "", "admin", 202, "source.sync"},
		{"promote a person to admin", "PUT /admin/users/{userID}/role", "/admin/users/" + matrixItemID + "/role", `{"role":"admin"}`, "admin", 204, "user.role"},
		{"set default first sign-in role", "PUT /admin/settings/people", "/admin/settings/people", `{"defaultRole":"requester"}`, "admin", 200, "people.default_role"},
		{"set auto-approve types", "PUT /admin/settings/approvals", "/admin/settings/approvals", `{"autoApproveTypes":["movie"]}`, "admin", 200, "approvals.auto_types"},
		{"save library shelves", "PUT /account/preferences", "/account/preferences", `{"libraryShelves":["tv","movie"]}`, "authenticated", 200, "account.preferences"},
		{"mark all notifications read", "POST /notifications/read-all", "/notifications/read-all", "", "authenticated", 200, "notification.read_all"},
		{"set approval grants", "PUT /admin/settings/approval-grants", "/admin/settings/approval-grants", `{"expectedRevision":0,"reason":"trusted requesters","grants":[{"subjectKind":"role","subject":"requester","mediaTypes":["movie"]}]}`, "superuser", 200, "approvals.grants"},
		{"accept match", "POST /admin/match-suggestions/{suggestionID}/accept", "/admin/match-suggestions/" + matrixItemID + "/accept", "", "admin", 204, "match.accept"},
		{"dismiss match", "POST /admin/match-suggestions/{suggestionID}/dismiss", "/admin/match-suggestions/" + matrixItemID + "/dismiss", "", "admin", 204, "match.dismiss"},
		{"logout", "POST /auth/logout", "/auth/logout", "", "authenticated", 204, "session.revoke"},
		{"dismiss the Get started checklist", "POST /admin/checklist/dismiss", "/admin/checklist/dismiss", "", "superuser", 204, "checklist.dismiss"},
		{"set the IGDB client ID", "PUT /admin/settings/igdb", "/admin/settings/igdb", `{"clientId":"twitch-id"}`, "superuser", 200, "igdb.client_id"},
		{"send an Apprise test notification", "POST /admin/settings/apprise/test", "/admin/settings/apprise/test", "", "superuser", 200, "apprise.test"},
		{"add an Apprise destination", "POST /admin/settings/apprise/destinations", "/admin/settings/apprise/destinations", `{"revision":"r1","url":"json://notify.example.test/hook"}`, "superuser", 200, "apprise.destination.add"},
		{"remove an Apprise destination", "DELETE /admin/settings/apprise/destinations/{id}", "/admin/settings/apprise/destinations/abc.0?revision=r1", "", "superuser", 200, "apprise.destination.remove"},
		{"save Apprise settings", "PUT /admin/settings/apprise", "/admin/settings/apprise", `{"url":"https://apprise.example.test"}`, "superuser", 200, "apprise.settings"},
		{"set stored secret", "PUT /admin/secrets/{name}", "/admin/secrets/tmdb_read_token", `{"value":"matrix-secret-value"}`, "superuser", 204, "secret.set"},
		{"clear stored secret", "DELETE /admin/secrets/{name}", "/admin/secrets/tmdb_read_token", "", "superuser", 204, "secret.clear"},
		{"save library connection", "PUT /admin/library-connections/{slug}", "/admin/library-connections/plex", `{"url":"https://plex.example.test"}`, "superuser", 200, "connection.save"},
		{"remove library connection", "DELETE /admin/library-connections/{slug}", "/admin/library-connections/plex", "", "superuser", 200, "connection.remove"},
		{"test library connection", "POST /admin/library-connections/{slug}/test", "/admin/library-connections/plex/test", "", "superuser", 200, "connection.test"},
		{"create diagnostics token", "POST /admin/diagnostics-tokens", "/admin/diagnostics-tokens", `{"name":"matrix"}`, "superuser", 201, "diagnostics_token.create"},
		{"revoke diagnostics token", "DELETE /admin/diagnostics-tokens/{id}", "/admin/diagnostics-tokens/" + matrixItemID, "", "superuser", 204, "diagnostics_token.revoke"},
		{"report an issue", "POST /issues", "/issues", `{"libraryItemId":"` + matrixItemID + `","kind":"video"}`, "authenticated", 201, "issue.report"},
		{"comment on an issue", "POST /issues/{id}/comments", "/issues/" + matrixItemID + "/comments", `{"text":"still broken"}`, "authenticated", 204, "issue.comment"},
		{"resolve an issue", "POST /issues/{id}/status", "/issues/" + matrixItemID + "/status", `{"status":"resolved","comment":"fixed"}`, "admin", 200, "issue.status"},
		{"leave an issue", "DELETE /issues/{id}/reporter", "/issues/" + matrixItemID + "/reporter", "", "authenticated", 204, "issue.leave"},
	}
}

func transitionBody(status string) string {
	return `{"toStatus":"` + status + `","expectedVersion":3,"operationId":"33333333-3333-4333-8333-333333333333"}`
}

type matrixBackend struct {
	fakeReadiness
	requests.Repository
	t       *testing.T
	effects []string
	// authRefuses, when set, is what the authentication service answers to a change.
	authRefuses error
}

func (b *matrixBackend) record(effect, actor string) {
	b.t.Helper()
	if actor != matrixUserID {
		b.t.Errorf("%s actor=%q want current user", effect, actor)
	}
	b.effects = append(b.effects, effect)
}

func (*matrixBackend) Upsert(context.Context, domain.ResolvedItem) (domain.CatalogItem, error) {
	return domain.CatalogItem{}, nil
}

func (*matrixBackend) CatalogMediaType(context.Context, string) (domain.MediaType, error) {
	return domain.MediaMovie, nil
}

func (*matrixBackend) ValidatePlatforms(context.Context, string, domain.PlatformSelection) error {
	return nil
}

func (b *matrixBackend) CreateOrGet(_ context.Context, request domain.Request, subscription domain.RequestSubscription) (domain.Request, bool, error) {
	b.record("request.create", request.RequestedBy)
	if subscription.UserID != request.RequestedBy || subscription.Source != domain.SubscriptionRequester {
		b.t.Error("creation did not subscribe the current requester")
	}
	request.ID = matrixItemID
	return request, true, nil
}

func (b *matrixBackend) MergeSelection(context.Context, string, string, domain.Selection) (domain.Request, bool, error) {
	return domain.Request{}, false, nil
}

func (b *matrixBackend) ResolveAndUpsert(context.Context, string) (domain.ResolvedItem, error) {
	b.record("metadata.resolve", matrixUserID)
	return domain.ResolvedItem{Item: domain.CatalogItem{ID: matrixItemID, MediaType: domain.MediaMovie}}, nil
}

func (b *matrixBackend) Subscribe(_ context.Context, requestID, userID string) (bool, error) {
	b.record("request.subscribe", userID)
	return true, nil
}

func (b *matrixBackend) Unsubscribe(_ context.Context, requestID, userID string, _ bool) (bool, bool, error) {
	b.record("request.leave", userID)
	return true, false, nil
}

func (b *matrixBackend) Transition(_ context.Context, input requests.TransitionInput) (domain.Request, bool, error) {
	b.record("request."+string(input.ToStatus), input.Actor.ID)
	if (input.Actor.Role != "admin" && input.Actor.Role != "superuser") || input.ExpectedVersion != 3 || input.RequestID != matrixItemID {
		b.t.Errorf("unexpected transition: %+v", input)
	}
	return domain.Request{ID: input.RequestID, Status: input.ToStatus, Version: 4}, true, nil
}

func (*matrixBackend) ListInbox(context.Context, string) ([]notifications.InboxItem, error) {
	return nil, nil
}

func (*matrixBackend) CountUnreadInbox(context.Context, string) (int, error) { return 0, nil }

func (b *matrixBackend) ListUnreadInbox(context.Context, string) ([]notifications.InboxItem, error) {
	return nil, nil
}

func (b *matrixBackend) MarkAllInboxRead(_ context.Context, userID string, _ time.Time) (int64, error) {
	b.record("notification.read_all", userID)
	return 0, nil
}

func (b *matrixBackend) MarkInboxRead(_ context.Context, userID, notificationID string) (bool, error) {
	b.record("notification.read", userID)
	return true, nil
}

func (b *matrixBackend) SyncNow(_ context.Context, source string) (jobs.Run, error) {
	b.record("source.sync", matrixUserID)
	return jobs.Run{ID: matrixItemID, Status: jobs.StatusRunning, Trigger: jobs.TriggerManual}, nil
}

func (b *matrixBackend) ChangeUserRole(_ context.Context, actor, target, role string, _ time.Time) error {
	b.record("user.role", actor)
	if target != matrixItemID || role != "admin" {
		b.t.Errorf("unexpected role change target=%q role=%q", target, role)
	}
	return nil
}

func (*matrixBackend) AutoApproveTypes(context.Context) ([]domain.MediaType, error) {
	return nil, nil
}

func (b *matrixBackend) LibraryShelves(context.Context, string) ([]domain.MediaType, error) {
	return []domain.MediaType{domain.MediaMovie}, nil
}

func (b *matrixBackend) SetLibraryShelves(_ context.Context, actorID string, order []domain.MediaType) ([]domain.MediaType, error) {
	b.record("account.preferences", actorID)
	return order, nil
}

func (*matrixBackend) ApprovalGrantAllows(context.Context, domain.Role, string, domain.MediaType) (bool, error) {
	return false, nil
}

func (*matrixBackend) ApprovalGrants(context.Context) (domain.ApprovalGrantSet, error) {
	return domain.ApprovalGrantSet{Grants: []domain.ApprovalGrant{}}, nil
}

func (b *matrixBackend) SetApprovalGrants(_ context.Context, actorID string, _ int64, _ string, _ []domain.ApprovalGrant) (domain.ApprovalGrantSet, error) {
	b.record("approvals.grants", actorID)
	return domain.ApprovalGrantSet{Revision: 1, Grants: []domain.ApprovalGrant{}}, nil
}

func (b *matrixBackend) SetAutoApproveTypes(_ context.Context, types []domain.MediaType) error {
	b.record("approvals.auto_types", matrixUserID)
	if len(types) != 1 || types[0] != domain.MediaMovie {
		b.t.Errorf("unexpected auto-approve types %v", types)
	}
	return nil
}

func (b *matrixBackend) DefaultFirstSignInRole(context.Context) (domain.Role, error) {
	return "viewer", nil
}

func (b *matrixBackend) SetDefaultFirstSignInRole(_ context.Context, role domain.Role) error {
	b.record("people.default_role", matrixUserID)
	if role != "requester" {
		b.t.Errorf("unexpected default role %q", role)
	}
	return nil
}

func (*matrixBackend) ListMatchSuggestions(context.Context) ([]domain.MatchSuggestion, error) {
	return nil, nil
}

func (b *matrixBackend) ReviewMatchSuggestionWith(_ context.Context, id, actor, decision string, _ string) error {
	b.record("match."+decision, actor)
	return nil
}

func (b *matrixBackend) MatchEvidence(_ context.Context, id string) (domain.MatchEvidence, error) {
	return domain.MatchEvidence{}, domain.ErrMatchNotFound
}

type matrixAuthRepo struct {
	csrfAuthRepo
	backend *matrixBackend
}

func (r matrixAuthRepo) RevokeSession(context.Context, []byte, time.Time) error {
	r.backend.record("session.revoke", r.user.ID)
	return nil
}

func (b *matrixBackend) Get(context.Context) (checklist.Result, error) {
	return checklist.Result{}, nil
}
func (b *matrixBackend) Dismiss(context.Context) error {
	b.record("checklist.dismiss", matrixUserID)
	return nil
}
func (b *matrixBackend) IGDBClientID(context.Context) (string, bool, error) { return "", false, nil }
func (b *matrixBackend) GetAppriseSettings(context.Context) (AppriseSettings, error) {
	return AppriseSettings{}, nil
}
func (b *matrixBackend) AppriseDestinations(context.Context) (AppriseDestinations, error) {
	return AppriseDestinations{Editable: true, Revision: "r1"}, nil
}
func (b *matrixBackend) AddAppriseDestination(_ context.Context, actor, _, _ string) (AppriseDestinations, error) {
	b.record("apprise.destination.add", actor)
	return AppriseDestinations{Editable: true, Revision: "r2"}, nil
}
func (b *matrixBackend) RemoveAppriseDestination(_ context.Context, actor, _, _ string) (AppriseDestinations, error) {
	b.record("apprise.destination.remove", actor)
	return AppriseDestinations{Editable: true, Revision: "r2"}, nil
}
func (b *matrixBackend) SendAppriseTest(context.Context) (AppriseTestResult, error) {
	b.record("apprise.test", matrixUserID)
	return AppriseTestResult{Outcome: AppriseTestDelivered}, nil
}
func (b *matrixBackend) SaveAppriseSettings(_ context.Context, actor string, _ AppriseSettingsInput) (AppriseSettings, error) {
	b.record("apprise.settings", actor)
	return AppriseSettings{}, nil
}
func (b *matrixBackend) SetIGDBClientID(_ context.Context, id string) error {
	b.record("igdb.client_id", matrixUserID)
	if id != "twitch-id" {
		b.t.Errorf("unexpected client ID %q", id)
	}
	return nil
}

func (b *matrixBackend) Status(context.Context) ([]secrets.Status, bool, error) {
	return nil, true, nil
}
func (b *matrixBackend) Set(_ context.Context, actor string, _ secrets.Name, _ string) error {
	b.record("secret.set", actor)
	return nil
}
func (b *matrixBackend) Clear(_ context.Context, actor string, _ secrets.Name) error {
	b.record("secret.clear", actor)
	return nil
}

func (b *matrixBackend) ListConnections(context.Context) ([]Connection, error) { return nil, nil }
func (b *matrixBackend) SaveConnection(_ context.Context, actor string, c sources.Connection, _ map[secrets.Name]string) (Connection, error) {
	b.record("connection.save", actor)
	return Connection{Slug: c.Slug}, nil
}
func (b *matrixBackend) RemoveConnection(_ context.Context, slug string) (Connection, error) {
	b.record("connection.remove", matrixUserID)
	return Connection{Slug: slug}, nil
}
func (b *matrixBackend) TestConnection(context.Context, string) (ConnectionTest, error) {
	b.record("connection.test", matrixUserID)
	return ConnectionTest{OK: true, Code: "connected"}, nil
}

// matrixBackend is also the diagnostics token store; it keeps nothing and
// records the actor each change is audited under.
func (b *matrixBackend) CreateDiagnosticsToken(_ context.Context, _ auth.DiagnosticsToken, _ []byte, audit auth.AuditEvent) error {
	b.record("diagnostics_token.create", audit.UserID)
	return nil
}
func (b *matrixBackend) ListDiagnosticsTokens(context.Context) ([]auth.DiagnosticsToken, error) {
	return nil, nil
}
func (b *matrixBackend) RevokeDiagnosticsToken(_ context.Context, id string, _ time.Time, audit auth.AuditEvent) error {
	if id != matrixItemID {
		b.t.Errorf("unexpected token id %q", id)
	}
	b.record("diagnostics_token.revoke", audit.UserID)
	return nil
}
func (b *matrixBackend) DiagnosticsTokenByHash(context.Context, []byte) (auth.DiagnosticsTokenRecord, error) {
	return auth.DiagnosticsTokenRecord{}, auth.ErrDiagnosticsTokenNotFound
}
func (b *matrixBackend) TouchDiagnosticsToken(context.Context, string, time.Time) error { return nil }

func matrixRequest(backend *matrixBackend, tc mutationCase, role, csrf, origin string) *httptest.ResponseRecorder {
	repo := matrixAuthRepo{csrfAuthRepo{statusAuthRepo{user: auth.User{ID: matrixUserID, Role: role, Issuer: "https://issuer.example", Subject: "subject-1"}}}, backend}
	h := NewWithBackend(testLogger(), buildinfo.Info{}, backend, backend, backend, backend, &auth.Handler{Repo: repo, Secret: "test-secret", PublicURL: "http://example.test", Diagnostics: &auth.DiagnosticsTokens{Store: backend, Secret: "test-secret"}})
	method, _, _ := strings.Cut(tc.pattern, " ")
	r := httptest.NewRequest(method, "/api/v1"+tc.path, strings.NewReader(tc.body))
	if role != "unauthenticated" {
		r.AddCookie(&http.Cookie{Name: "requestarr_session", Value: "valid"})
	}
	r.AddCookie(&http.Cookie{Name: "requestarr_csrf", Value: "csrf-token"})
	r.Header.Set("Content-Type", "application/json")
	r.Header.Set("X-CSRF-Token", csrf)
	r.Header.Set("Origin", origin)
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	return w
}

// allowed says whether a role passes a route policy. The table is written out,
// not derived from the roles, so it can disagree with the code.
func allowed(policy, role string) bool {
	return map[string]map[string]bool{
		"authenticated": {"viewer": true, "requester": true, "admin": true, "superuser": true},
		"requester":     {"requester": true, "admin": true, "superuser": true},
		"admin":         {"admin": true, "superuser": true},
		"superuser":     {"superuser": true},
	}[policy][role]
}

func TestMutatingEndpointRoleMatrix(t *testing.T) {
	for _, endpoint := range mutationCases() {
		for _, role := range []string{"unauthenticated", "viewer", "requester", "admin", "superuser"} {
			t.Run(endpoint.name+"/"+role, func(t *testing.T) {
				backend := &matrixBackend{t: t}
				w := matrixRequest(backend, endpoint, role, "csrf-token", "http://example.test")
				status, code := endpoint.status, ""
				if role == "unauthenticated" {
					status, code = 401, "authentication_required"
				} else if !allowed(endpoint.policy, role) {
					status, code = 403, "forbidden"
				}
				var effects []string
				if code != "" {
					assertErrorEnvelope(t, w, status, code)
					if code == "forbidden" && !strings.Contains(w.Body.String(), "the "+endpoint.policy+" role") {
						t.Errorf("refusal does not name the %s role: %s", endpoint.policy, w.Body.String())
					}
				} else {
					if w.Code != status {
						t.Fatalf("status=%d want %d body=%s", w.Code, status, w.Body.String())
					}
					effects = []string{endpoint.effect}
				}
				if !reflect.DeepEqual(backend.effects, effects) {
					t.Fatalf("mutation effects=%v want %v", backend.effects, effects)
				}
			})
		}
	}
}

func TestMutatingEndpointsRequireCSRFAndOriginAcrossAuthenticatedRoles(t *testing.T) {
	for _, endpoint := range mutationCases() {
		for _, role := range []string{"viewer", "requester", "admin", "superuser"} {
			for _, protection := range []struct {
				name, csrf, origin, code string
			}{
				{"missing CSRF", "", "http://example.test", "csrf_invalid"},
				{"wrong CSRF", "not-the-session-token", "http://example.test", "csrf_invalid"},
				{"untrusted origin", "csrf-token", "http://untrusted.example", "origin_rejected"},
				{"missing origin", "csrf-token", "", "origin_rejected"},
			} {
				t.Run(endpoint.name+"/"+role+"/"+protection.name, func(t *testing.T) {
					backend := &matrixBackend{t: t}
					w := matrixRequest(backend, endpoint, role, protection.csrf, protection.origin)
					assertErrorEnvelope(t, w, 403, protection.code)
					if len(backend.effects) != 0 {
						t.Fatalf("invalid CSRF/origin reached mutations: %v", backend.effects)
					}
				})
			}
		}
	}
}

func (b *matrixBackend) ReportIssue(_ context.Context, in issues.ReportInput) (issues.ReportResult, error) {
	b.record("issue.report", in.Actor.ID)
	return issues.ReportResult{Issue: domain.Issue{ID: matrixItemID, Status: domain.IssueOpen}}, nil
}
func (b *matrixBackend) ListIssues(context.Context, issues.Actor, domain.IssueQuery) (domain.IssuePage, error) {
	return domain.IssuePage{}, nil
}
func (b *matrixBackend) IssueDetail(context.Context, issues.Actor, string) (domain.IssueDetail, error) {
	return domain.IssueDetail{}, nil
}
func (b *matrixBackend) CommentOnIssue(_ context.Context, actor issues.Actor, _, _ string) error {
	b.record("issue.comment", actor.ID)
	return nil
}
func (b *matrixBackend) TransitionIssue(_ context.Context, actor issues.Actor, _ string, to domain.IssueStatus, _ string) (domain.Issue, error) {
	b.record("issue.status", actor.ID)
	return domain.Issue{ID: matrixItemID, Status: to}, nil
}
func (b *matrixBackend) LeaveIssue(_ context.Context, actor issues.Actor, _ string) error {
	b.record("issue.leave", actor.ID)
	return nil
}
func (b *matrixBackend) OpenIssueCount(context.Context, issues.Actor) (int, error) { return 0, nil }
