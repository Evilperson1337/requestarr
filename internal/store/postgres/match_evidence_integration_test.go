//go:build integration

package postgres

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/evilperson1337/requestarr/internal/domain"
	"github.com/evilperson1337/requestarr/internal/inventory"
)

// Ticket 13: the evidence shows both records and their comparison; a stable-identifier conflict
// blocks Accept until it is acknowledged, and the acknowledgement is audited.
func TestMatchEvidenceAndConflictGateOnAccept(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	s := openJobStore(t, ctx)
	catalogID, _, userID := newMovieWithRequest(t, ctx, s, domain.RequestRequested)
	title := "Conflict Fixture " + catalogID
	if _, err := s.pool.Exec(ctx, `UPDATE catalog_items SET title=$2,year=2016,provider='tmdb',provider_id='329865' WHERE id=$1`, catalogID, title); err != nil {
		t.Fatal(err)
	}
	d := inventory.Descriptor{ID: newUUID(), Kind: "plex", Name: "Evidence library", MediaTypes: []domain.MediaType{domain.MediaMovie}, IdentifierKinds: []string{"tmdb"}}
	t.Cleanup(func() { _, _ = s.pool.Exec(context.Background(), `DELETE FROM library_sources WHERE id=$1`, d.ID) })
	snap := inventory.Snapshot{SourceID: d.ID, Complete: true, ObservedAt: time.Now().UTC().Truncate(time.Microsecond), Items: []inventory.Item{{
		SourceID: d.ID, SourceItemID: "conflict-item", MediaType: domain.MediaMovie, Title: title, Year: 2016,
		ExternalIDs: map[string]string{"tmdb": "999"}, ExternalURL: "https://plex.example/web#!/conflict", LastSeenAt: time.Now().UTC(),
	}}}
	persistAs(t, ctx, s, d, snap)
	id := suggestionFor(t, ctx, s, catalogID).ID

	evidence, err := s.MatchEvidence(ctx, id)
	if err != nil {
		t.Fatal(err)
	}
	if !domain.StrongIDConflict(evidence.Fields()) || evidence.LibraryExternalURL != "https://plex.example/web#!/conflict" || len(evidence.Requests) != 1 {
		t.Fatalf("evidence = %+v, fields = %+v", evidence, evidence.Fields())
	}

	if err := s.ReviewMatchSuggestionWith(ctx, id, userID, "accept", false); !errors.Is(err, domain.ErrStrongIDConflict) {
		t.Fatalf("unacknowledged accept err = %v, want ErrStrongIDConflict", err)
	}
	var pending string
	if err := s.pool.QueryRow(ctx, `SELECT status FROM match_suggestions WHERE id=$1`, id).Scan(&pending); err != nil || pending != "pending" {
		t.Fatalf("a refused accept left status %q, %v; want pending", pending, err)
	}

	if err := s.ReviewMatchSuggestionWith(ctx, id, userID, "accept", true); err != nil {
		t.Fatalf("acknowledged accept: %v", err)
	}
	var acknowledged int
	if err := s.pool.QueryRow(ctx, `SELECT count(*) FROM match_suggestion_events WHERE suggestion_id=$1 AND event_type='match.conflict_acknowledged' AND actor_user_id=$2`, id, userID).Scan(&acknowledged); err != nil || acknowledged != 1 {
		t.Fatalf("acknowledgement audit rows = %d, %v; want 1", acknowledged, err)
	}
}
