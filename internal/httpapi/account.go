package httpapi

import (
	"context"
	"errors"
	"net/http"

	"github.com/evilperson1337/requestarr/internal/apierror"
	"github.com/evilperson1337/requestarr/internal/auth"
	"github.com/evilperson1337/requestarr/internal/domain"
)

// ErrInvalidShelf is returned for a shelf that is not one of the Library shelves, or one listed twice.
var ErrInvalidShelf = errors.New("library shelves must be known shelves, each listed once")

// AccountPreferences holds a person's Library preferences (ticket 05). Every method
// works only on the signed-in person's own choices.
type AccountPreferences interface {
	// LibraryShelves is the order the person sees: their chosen order for the
	// enabled shelves, with newly enabled shelves appended.
	LibraryShelves(ctx context.Context, userID string) ([]domain.MediaType, error)
	SetLibraryShelves(ctx context.Context, userID string, order []domain.MediaType) ([]domain.MediaType, error)
}

// registerAccountRoutes serves any signed-in person's Library preferences.
func registerAccountRoutes(rt *routeTable, prefs AccountPreferences) {
	rt.handle("GET /account/preferences", accessSession, func(w http.ResponseWriter, r *http.Request, user auth.User) {
		w.Header().Set("Cache-Control", "no-store")
		shelves, err := prefs.LibraryShelves(r.Context(), user.ID)
		if err != nil {
			apierror.Write(w, r, 500, "preferences_failed", "could not load your library preferences")
			return
		}
		writeJSON(w, 200, map[string][]domain.MediaType{"libraryShelves": nonNilTypes(shelves)})
	})
	rt.handle("PUT /account/preferences", accessSession, func(w http.ResponseWriter, r *http.Request, user auth.User) {
		var input struct {
			LibraryShelves *[]domain.MediaType `json:"libraryShelves"`
		}
		if !decodeSettingsBody(w, r, &input, settingsBodyLimit) {
			return
		}
		if input.LibraryShelves == nil {
			apierror.Write(w, r, 400, "invalid_shelves", "libraryShelves must be a list of shelves")
			return
		}
		saved, err := prefs.SetLibraryShelves(r.Context(), user.ID, *input.LibraryShelves)
		switch {
		case errors.Is(err, ErrInvalidShelf):
			apierror.Write(w, r, 400, "invalid_shelves", "libraryShelves must be known shelves, each listed once")
		case err != nil:
			apierror.Write(w, r, 500, "preferences_failed", "could not save your library preferences")
		default:
			writeJSON(w, 200, map[string][]domain.MediaType{"libraryShelves": nonNilTypes(saved)})
		}
	})
}
