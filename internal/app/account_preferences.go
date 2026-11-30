package app

import (
	"context"

	"github.com/evilperson1337/requestarr/internal/domain"
	"github.com/evilperson1337/requestarr/internal/httpapi"
)

type preferencesStore interface {
	ShelfChoice(ctx context.Context, userID string) ([]domain.MediaType, error)
	SetShelfChoice(ctx context.Context, userID string, order []domain.MediaType) error
	HeldMediaTypes(ctx context.Context) ([]domain.MediaType, error)
}

// accountPreferences is the Library preference the HTTP layer sees. It combines the
// person's own order with the libraries that are enabled right now (ticket 05).
type accountPreferences struct{ store preferencesStore }

func (a accountPreferences) LibraryShelves(ctx context.Context, userID string) ([]domain.MediaType, error) {
	chosen, err := a.store.ShelfChoice(ctx, userID)
	if err != nil {
		return nil, err
	}
	held, err := a.store.HeldMediaTypes(ctx)
	if err != nil {
		return nil, err
	}
	return domain.EffectiveShelves(chosen, domain.EnabledShelves(held)), nil
}

func (a accountPreferences) SetLibraryShelves(ctx context.Context, userID string, order []domain.MediaType) ([]domain.MediaType, error) {
	if !domain.ValidShelfOrder(order) {
		return nil, httpapi.ErrInvalidShelf
	}
	if err := a.store.SetShelfChoice(ctx, userID, order); err != nil {
		return nil, err
	}
	return a.LibraryShelves(ctx, userID)
}
