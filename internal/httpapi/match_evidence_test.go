package httpapi

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/evilperson1337/requestarr/internal/auth"
	"github.com/evilperson1337/requestarr/internal/buildinfo"
	"github.com/evilperson1337/requestarr/internal/domain"
)

const evidenceID = "11111111-1111-4111-8111-111111111111"

// evidenceFixture is a suggestion whose stable identifiers agree and whose catalog link is unsafe.
func evidenceFixture(libraryTMDB string) *domain.MatchEvidence {
	return &domain.MatchEvidence{
		ID: evidenceID, Status: "pending", Confidence: "title_year", Reason: "Normalized title and year match.",
		ObservedAt: time.Date(2026, 11, 1, 10, 0, 0, 0, time.UTC),
		CatalogID:  "22222222-2222-4222-8222-222222222222", CatalogMediaType: domain.MediaMovie, CatalogTitle: "Arrival", CatalogYear: 2016,
		CatalogProvider: "tmdb", CatalogProviderID: "329865", CatalogIDs: map[string]string{"tmdb": "329865"}, CatalogExternalURL: "http://insecure.example/x", CatalogArtworkURL: "", CatalogArtworkKind: "poster",
		LibraryID: "33333333-3333-4333-8333-333333333333", LibraryTitle: "Arrival", LibraryYear: 2016, LibraryPlatform: "pc",
		LibrarySource: "Plex", LibrarySourceKind: "plex", LibrarySourceItemID: "rating-1", LibraryExternalURL: "https://plex.example/web#!/1",
		LibraryIDs: map[string]string{"tmdb": libraryTMDB}, LibraryHasArt: true,
		LibraryFirstSeen: time.Date(2026, 10, 1, 0, 0, 0, 0, time.UTC), LibraryLastSeen: time.Date(2026, 11, 1, 0, 0, 0, 0, time.UTC),
		Requests: []domain.AffectedRequest{{ID: "44444444-4444-4444-8444-444444444444", Status: "requested", RequestedAt: time.Date(2026, 10, 20, 0, 0, 0, 0, time.UTC)}},
	}
}

func evidenceCall(t *testing.T, b *suggestionBackend, role, method, path, body string) *httptest.ResponseRecorder {
	t.Helper()
	h := New(testLogger(), buildinfo.Info{}, b, &auth.Handler{Repo: csrfAuthRepo{statusAuthRepo{user: auth.User{ID: "admin-1", Role: role}}}, Secret: "test-secret", PublicURL: "http://example.test"})
	r := httptest.NewRequest(method, "/api/v1/admin/match-suggestions"+path, strings.NewReader(body))
	r.AddCookie(&http.Cookie{Name: "requestarr_session", Value: "valid"})
	r.AddCookie(&http.Cookie{Name: "requestarr_csrf", Value: "csrf-token"})
	r.Header.Set("Origin", "http://example.test")
	r.Header.Set("X-CSRF-Token", "csrf-token")
	r.Header.Set("Content-Type", "application/json")
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	return w
}

func TestMatchEvidenceShowsComparisonsAndOnlySafeLinks(t *testing.T) {
	b := &suggestionBackend{evidence: evidenceFixture("329865")}
	w := evidenceCall(t, b, "admin", http.MethodGet, "/"+evidenceID, "")
	if w.Code != http.StatusOK {
		t.Fatalf("status %d: %s", w.Code, w.Body.String())
	}
	var got struct {
		Catalog struct {
			ExternalURL *string               `json:"externalUrl"`
			Artwork     *struct{ URL string } `json:"artwork"`
		} `json:"catalog"`
		Library struct {
			ExternalURL *string               `json:"externalUrl"`
			Artwork     *struct{ URL string } `json:"artwork"`
		} `json:"library"`
		Comparisons      []struct{ Field, Status string } `json:"comparisons"`
		StrongIDConflict bool                             `json:"strongIdConflict"`
		AffectedRequests []struct{ Status string }        `json:"affectedRequests"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &got); err != nil {
		t.Fatal(err)
	}
	if got.Catalog.ExternalURL != nil {
		t.Fatalf("a plain http catalog link must be dropped, got %q", *got.Catalog.ExternalURL)
	}
	if got.Catalog.Artwork != nil {
		t.Fatalf("catalog artwork absent in storage must stay null, got %+v", got.Catalog.Artwork)
	}
	if got.Library.ExternalURL == nil || *got.Library.ExternalURL != "https://plex.example/web#!/1" {
		t.Fatalf("the safe library link must be kept: %+v", got.Library.ExternalURL)
	}
	if got.Library.Artwork == nil || got.Library.Artwork.URL != "/api/v1/library/items/33333333-3333-4333-8333-333333333333/artwork" {
		t.Fatalf("library artwork must point at the artwork endpoint when stored: %+v", got.Library.Artwork)
	}
	if got.StrongIDConflict || len(got.AffectedRequests) != 1 || got.AffectedRequests[0].Status != "requested" {
		t.Fatalf("agreeing ids and one affected request: conflict=%v requests=%+v", got.StrongIDConflict, got.AffectedRequests)
	}
	statuses := map[string]string{}
	for _, c := range got.Comparisons {
		statuses[c.Field] = c.Status
	}
	if statuses["title"] != "match" || statuses["externalId:tmdb"] != "match" || statuses["platform"] != "missing_catalog" {
		t.Fatalf("comparison statuses %v", statuses)
	}
}

func TestMatchEvidenceFlagsAStrongIDConflict(t *testing.T) {
	b := &suggestionBackend{evidence: evidenceFixture("999")}
	w := evidenceCall(t, b, "admin", http.MethodGet, "/"+evidenceID, "")
	if !strings.Contains(w.Body.String(), `"strongIdConflict":true`) {
		t.Fatalf("a disagreeing tmdb id must be flagged: %s", w.Body.String())
	}
	if strings.Contains(w.Body.String(), `"conflictFingerprint":null`) || !strings.Contains(w.Body.String(), `"conflictFingerprint":"`) {
		t.Fatalf("a conflict must carry the fingerprint an acknowledgement echoes: %s", w.Body.String())
	}
}

func TestMatchEvidenceIsAdministratorOnlyAndUnknownIsNotFound(t *testing.T) {
	b := &suggestionBackend{evidence: evidenceFixture("329865")}
	for _, role := range []string{"requester", "viewer"} {
		if w := evidenceCall(t, b, role, http.MethodGet, "/"+evidenceID, ""); w.Code != http.StatusForbidden {
			t.Fatalf("%s read evidence: %d, want 403", role, w.Code)
		}
	}
	gone := &suggestionBackend{}
	if w := evidenceCall(t, gone, "admin", http.MethodGet, "/"+evidenceID, ""); w.Code != http.StatusNotFound || !strings.Contains(w.Body.String(), "match_not_found") {
		t.Fatalf("unknown suggestion: %d %s", w.Code, w.Body.String())
	}
}

func TestAcceptRefusesAStrongConflictUnlessAcknowledged(t *testing.T) {
	b := &suggestionBackend{err: domain.ErrStrongIDConflict}
	w := evidenceCall(t, b, "admin", http.MethodPost, "/"+evidenceID+"/accept", "")
	if w.Code != http.StatusConflict || !strings.Contains(w.Body.String(), "strong_id_conflict") {
		t.Fatalf("unacknowledged conflict: %d %s", w.Code, w.Body.String())
	}
	ok := &suggestionBackend{}
	if w := evidenceCall(t, ok, "admin", http.MethodPost, "/"+evidenceID+"/accept", `{"acknowledgeConflict":true,"conflictFingerprint":"abc"}`); w.Code != http.StatusNoContent || !ok.acknowledged {
		t.Fatalf("acknowledged accept: %d acknowledged=%v", w.Code, ok.acknowledged)
	}
	if w := evidenceCall(t, ok, "admin", http.MethodPost, "/"+evidenceID+"/accept", ""); w.Code != http.StatusNoContent || ok.acknowledged {
		t.Fatalf("an empty body means no acknowledgement: %d acknowledged=%v", w.Code, ok.acknowledged)
	}
	if w := evidenceCall(t, ok, "admin", http.MethodPost, "/"+evidenceID+"/accept", `{"acknowledgeConflict":true,"extra":1}`); w.Code != http.StatusBadRequest || !strings.Contains(w.Body.String(), "invalid_json") {
		t.Fatalf("unknown body fields are refused: %d %s", w.Code, w.Body.String())
	}
	if w := evidenceCall(t, ok, "admin", http.MethodPost, "/"+evidenceID+"/accept", `{"acknowledgeConflict":true}{}`); w.Code != http.StatusBadRequest || !strings.Contains(w.Body.String(), "invalid_json") {
		t.Fatalf("trailing data after the body is refused: %d %s", w.Code, w.Body.String())
	}
}
