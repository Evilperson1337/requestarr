package app

import (
	"context"
	"reflect"
	"testing"

	"github.com/evilperson1337/requestarr/internal/domain"
	"github.com/evilperson1337/requestarr/internal/httpapi"
)

// fakePreferences holds one person's saved order and the held media types of the enabled libraries.
type fakePreferences struct {
	saved []domain.MediaType
	held  []domain.MediaType
}

func (f *fakePreferences) ShelfChoice(context.Context, string) ([]domain.MediaType, error) {
	return append([]domain.MediaType{}, f.saved...), nil
}
func (f *fakePreferences) SetShelfChoice(_ context.Context, _ string, order []domain.MediaType) error {
	f.saved = append([]domain.MediaType{}, order...)
	return nil
}
func (f *fakePreferences) HeldMediaTypes(context.Context) ([]domain.MediaType, error) {
	return append([]domain.MediaType{}, f.held...), nil
}

// A save made while a library is disabled does not move the disabled shelf out of its saved place.
func TestSavingWhileAShelfIsDisabledKeepsItsPlace(t *testing.T) {
	f := &fakePreferences{saved: []domain.MediaType{domain.MediaGame, domain.MediaMovie, domain.MediaTV}, held: []domain.MediaType{domain.MediaMovie, domain.MediaTV}}
	prefs := accountPreferences{store: f}
	if _, err := prefs.SetLibraryShelves(context.Background(), "u", []domain.MediaType{domain.MediaTV, domain.MediaMovie}); err != nil {
		t.Fatal(err)
	}
	want := []domain.MediaType{domain.MediaGame, domain.MediaTV, domain.MediaMovie}
	if !reflect.DeepEqual(f.saved, want) {
		t.Fatalf("saved %v, want %v", f.saved, want)
	}
	// Re-enabling the game library puts the game shelf back where the person left it.
	f.held = []domain.MediaType{domain.MediaGame, domain.MediaMovie, domain.MediaTV}
	shown, err := prefs.LibraryShelves(context.Background(), "u")
	if err != nil || !reflect.DeepEqual(shown, want) {
		t.Fatalf("shown %v, %v; want %v", shown, err, want)
	}
}

func TestSavingAnInvalidOrderIsRefusedWithoutChange(t *testing.T) {
	f := &fakePreferences{saved: []domain.MediaType{domain.MediaMovie}, held: []domain.MediaType{domain.MediaMovie}}
	_, err := accountPreferences{store: f}.SetLibraryShelves(context.Background(), "u", []domain.MediaType{domain.MediaMovie, domain.MediaMovie})
	if err != httpapi.ErrInvalidShelf {
		t.Fatalf("err = %v, want ErrInvalidShelf", err)
	}
	if !reflect.DeepEqual(f.saved, []domain.MediaType{domain.MediaMovie}) {
		t.Fatalf("a refused order changed the saved choice to %v", f.saved)
	}
}
