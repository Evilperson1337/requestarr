package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"

	"github.com/evilperson1337/requestarr/internal/domain"
)

// ShelfChoice returns the shelf order a person chose; empty when they never chose one.
// Only the person's own row is read.
func (s *Store) ShelfChoice(ctx context.Context, userID string) ([]domain.MediaType, error) {
	var raw []byte
	err := s.pool.QueryRow(ctx, `SELECT shelf_order FROM account_library_preferences WHERE user_id=$1::uuid`, userID).Scan(&raw)
	if errors.Is(err, pgx.ErrNoRows) {
		return []domain.MediaType{}, nil
	}
	if err != nil {
		return nil, fmt.Errorf("read library preferences: %w", err)
	}
	var order []domain.MediaType
	if err := json.Unmarshal(raw, &order); err != nil {
		return nil, fmt.Errorf("decode library preferences: %w", err)
	}
	return order, nil
}

// SetShelfChoice replaces the person's shelf order. The caller validates the order.
func (s *Store) SetShelfChoice(ctx context.Context, userID string, order []domain.MediaType) error {
	if _, err := s.pool.Exec(ctx, `INSERT INTO account_library_preferences(user_id,shelf_order,updated_at) VALUES($1::uuid,$2,now()) ON CONFLICT(user_id) DO UPDATE SET shelf_order=EXCLUDED.shelf_order, updated_at=EXCLUDED.updated_at`, userID, mustJSON(order)); err != nil {
		return fmt.Errorf("store library preferences: %w", err)
	}
	return nil
}

// HeldMediaTypes lists the media types that enabled libraries are authoritative for.
// Disabled libraries are left out, so their shelves do not show.
func (s *Store) HeldMediaTypes(ctx context.Context) ([]domain.MediaType, error) {
	rows, err := s.pool.Query(ctx, `SELECT DISTINCT jsonb_array_elements_text(authoritative_media_types) FROM library_sources WHERE enabled`)
	if err != nil {
		return nil, fmt.Errorf("list held media types: %w", err)
	}
	defer rows.Close()
	var out []domain.MediaType
	for rows.Next() {
		var name string
		if err := rows.Scan(&name); err != nil {
			return nil, fmt.Errorf("scan held media type: %w", err)
		}
		out = append(out, domain.MediaType(name))
	}
	return out, rows.Err()
}
