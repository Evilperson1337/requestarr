package httpapi

import (
	"context"
	"encoding/json"
	"net/http"
	"testing"

	"github.com/evilperson1337/requestarr/internal/domain"
)

// Ticket 05 over HTTP: any signed-in person reads and saves their own shelf order,
// and a save that names an unknown or repeated shelf is refused without change.

func (b *approvalBackend) LibraryShelves(_ context.Context, userID string) ([]domain.MediaType, error) {
	b.shelfUser = userID
	return append([]domain.MediaType{}, b.shelves...), nil
}

// SetLibraryShelves enforces the same rule as the app-layer service it stands in for.
func (b *approvalBackend) SetLibraryShelves(_ context.Context, userID string, order []domain.MediaType) ([]domain.MediaType, error) {
	b.shelfUser = userID
	if !domain.ValidShelfOrder(order) {
		return nil, ErrInvalidShelf
	}
	b.shelves = append([]domain.MediaType{}, order...)
	return b.shelves, nil
}

func TestAccountPreferencesReadsTheEffectiveOrderForTheSignedInPerson(t *testing.T) {
	b := &approvalBackend{shelves: []domain.MediaType{domain.MediaTV, domain.MediaMovie}}
	rec := approvalCall(t, b, "viewer", http.MethodGet, "/account/preferences", "")
	if rec.Code != http.StatusOK {
		t.Fatalf("status %d: %s", rec.Code, rec.Body.String())
	}
	var got struct {
		LibraryShelves []string `json:"libraryShelves"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &got); err != nil {
		t.Fatal(err)
	}
	if len(got.LibraryShelves) != 2 || got.LibraryShelves[0] != "tv" {
		t.Fatalf("shelves %v, want the saved order", got.LibraryShelves)
	}
	if b.shelfUser != "u-1" {
		t.Fatalf("read for %q, want the signed-in person u-1", b.shelfUser)
	}
}

func TestAccountPreferencesSaveIsScopedToTheSignedInPerson(t *testing.T) {
	b := &approvalBackend{}
	rec := approvalCall(t, b, "requester", http.MethodPut, "/account/preferences", `{"libraryShelves":["audiobook","movie"]}`)
	if rec.Code != http.StatusOK {
		t.Fatalf("status %d: %s", rec.Code, rec.Body.String())
	}
	if b.shelfUser != "u-1" || len(b.shelves) != 2 || b.shelves[0] != domain.MediaAudiobook {
		t.Fatalf("saved %v for %q, want the order for u-1", b.shelves, b.shelfUser)
	}
}

func TestAccountPreferencesSaveRefusesBadOrdersWithoutChange(t *testing.T) {
	for _, body := range []string{
		`{"libraryShelves":["song"]}`,
		`{"libraryShelves":["movie","movie"]}`,
		`{"libraryShelves":["podcast"]}`,
		`{}`,
		`{"libraryShelves":["movie"],"extra":1}`,
	} {
		b := &approvalBackend{shelves: []domain.MediaType{domain.MediaTV}}
		rec := approvalCall(t, b, "requester", http.MethodPut, "/account/preferences", body)
		if rec.Code != http.StatusBadRequest {
			t.Fatalf("%s: status %d, want 400: %s", body, rec.Code, rec.Body.String())
		}
		if len(b.shelves) != 1 || b.shelves[0] != domain.MediaTV {
			t.Fatalf("%s: a refused save changed the order to %v", body, b.shelves)
		}
	}
}
