package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"

	"github.com/evilperson1337/requestarr/internal/domain"
)

// AudiobookByASIN returns the library's copy of an audiobook with this Audible ASIN, when a
// library holds one. It matches on the identifier the library itself recorded, the same way
// local search decides an audiobook is held; the newest sighting wins when several match.
func (s *Store) AudiobookByASIN(ctx context.Context, asin string) (domain.LibraryAudiobook, bool, error) {
	var held domain.LibraryAudiobook
	var raw []byte
	err := s.pool.QueryRow(ctx, `SELECT i.id::text,i.title,i.artwork_ref<>'',i.details
		FROM inventory_items i
		WHERE i.media_type='audiobook' AND i.external_ids @> jsonb_build_object('audible',$1::text)
		ORDER BY i.last_seen_at DESC LIMIT 1`, asin).Scan(&held.ItemID, &held.Title, &held.HasArtwork, &raw)
	if errors.Is(err, pgx.ErrNoRows) {
		return domain.LibraryAudiobook{}, false, nil
	}
	if err != nil {
		return domain.LibraryAudiobook{}, false, fmt.Errorf("find held audiobook: %w", err)
	}
	if err := json.Unmarshal(raw, &held.Details); err != nil {
		return domain.LibraryAudiobook{}, false, fmt.Errorf("decode held audiobook details: %w", err)
	}
	return held, true, nil
}
