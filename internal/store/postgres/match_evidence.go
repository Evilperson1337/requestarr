package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"

	"github.com/evilperson1337/requestarr/internal/domain"
)

// rowQuerier is what the evidence reads need from either the pool or a transaction.
type rowQuerier interface {
	QueryRow(context.Context, string, ...any) pgx.Row
	Query(context.Context, string, ...any) (pgx.Rows, error)
}

// MatchEvidence reads one suggestion's evidence. An unknown suggestion is domain.ErrMatchNotFound.
func (s *Store) MatchEvidence(ctx context.Context, id string) (domain.MatchEvidence, error) {
	return loadMatchEvidence(ctx, s.pool, id)
}

func loadMatchEvidence(ctx context.Context, q rowQuerier, id string) (domain.MatchEvidence, error) {
	var r domain.MatchEvidence
	var externalIDs, mediaType string
	err := q.QueryRow(ctx, `SELECT m.id::text,m.status,m.confidence,m.reason,
		c.id::text,c.title,COALESCE(c.year,0),c.media_type,c.provider,c.provider_id,COALESCE(c.external_url,''),COALESCE(c.artwork_url,''),c.artwork_kind,
		i.id::text,i.title,COALESCE(i.year,0),COALESCE(i.platform_key,''),src.name,src.kind,i.source_item_id,COALESCE(i.external_url,''),i.external_ids::text,i.artwork_ref<>'',i.first_seen_at,i.last_seen_at
		FROM match_suggestions m JOIN catalog_items c ON c.id=m.catalog_item_id
		JOIN inventory_items i ON i.id=m.inventory_item_id JOIN library_sources src ON src.id=i.source_id
		WHERE m.id=$1::uuid`, id).Scan(&r.ID, &r.Status, &r.Confidence, &r.Reason,
		&r.CatalogID, &r.CatalogTitle, &r.CatalogYear, &mediaType, &r.CatalogProvider, &r.CatalogProviderID, &r.CatalogExternalURL, &r.CatalogArtworkURL, &r.CatalogArtworkKind,
		&r.LibraryID, &r.LibraryTitle, &r.LibraryYear, &r.LibraryPlatform, &r.LibrarySource, &r.LibrarySourceKind, &r.LibrarySourceItemID, &r.LibraryExternalURL, &externalIDs, &r.LibraryHasArt, &r.LibraryFirstSeen, &r.LibraryLastSeen)
	if errors.Is(err, pgx.ErrNoRows) {
		return domain.MatchEvidence{}, domain.ErrMatchNotFound
	}
	if err != nil {
		return domain.MatchEvidence{}, fmt.Errorf("load match evidence: %w", err)
	}
	r.ObservedAt = r.LibraryLastSeen
	r.CatalogMediaType = domain.MediaType(mediaType)
	r.LibraryIDs = stringIDs(externalIDs)
	rows, err := q.Query(ctx, `SELECT id::text,status,requested_at FROM requests WHERE catalog_item_id=$1::uuid ORDER BY requested_at DESC LIMIT 50`, r.CatalogID)
	if err != nil {
		return domain.MatchEvidence{}, fmt.Errorf("load affected requests: %w", err)
	}
	defer rows.Close()
	r.Requests = []domain.AffectedRequest{}
	for rows.Next() {
		var a domain.AffectedRequest
		if err := rows.Scan(&a.ID, &a.Status, &a.RequestedAt); err != nil {
			return domain.MatchEvidence{}, fmt.Errorf("scan affected request: %w", err)
		}
		r.Requests = append(r.Requests, a)
	}
	return r, rows.Err()
}

// stringIDs keeps only the string-valued identifiers as stored; anything else is ignored.
func stringIDs(raw string) map[string]string {
	out := map[string]string{}
	var generic map[string]any
	if json.Unmarshal([]byte(raw), &generic) != nil {
		return out
	}
	for k, v := range generic {
		if str, ok := v.(string); ok {
			out[k] = str
		}
	}
	return out
}
