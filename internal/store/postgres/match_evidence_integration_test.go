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
		Details: domain.LibraryDetails{Synopsis: "Aliens land, and a linguist is asked to talk to them."},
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
	if evidence.LibrarySynopsis != "Aliens land, and a linguist is asked to talk to them." {
		t.Fatalf("library synopsis = %q", evidence.LibrarySynopsis)
	}
	// The catalog synopsis is read from where each provider stores it: TMDB under movie or tv, IGDB as summary.
	for metadata, want := range map[string]string{
		`{"movie":{"overview":"A linguist is recruited."}}`: "A linguist is recruited.",
		`{"tv":{"overview":"A crew drifts."}}`:              "A crew drifts.",
		`{"summary":"Explore a solar system."}`:             "Explore a solar system.",
		`{}`:                                                "",
	} {
		if _, err := s.pool.Exec(ctx, `UPDATE catalog_items SET metadata=$2::jsonb WHERE id=$1`, catalogID, metadata); err != nil {
			t.Fatal(err)
		}
		got, err := s.MatchEvidence(ctx, id)
		if err != nil || got.CatalogSynopsis != want {
			t.Fatalf("metadata %s: catalog synopsis = %q (err %v), want %q", metadata, got.CatalogSynopsis, err, want)
		}
	}

	if err := s.ReviewMatchSuggestionWith(ctx, id, userID, "accept", ""); !errors.Is(err, domain.ErrStrongIDConflict) {
		t.Fatalf("unacknowledged accept err = %v, want ErrStrongIDConflict", err)
	}
	var pending string
	if err := s.pool.QueryRow(ctx, `SELECT status FROM match_suggestions WHERE id=$1`, id).Scan(&pending); err != nil || pending != "pending" {
		t.Fatalf("a refused accept left status %q, %v; want pending", pending, err)
	}

	evidence, err = s.MatchEvidence(ctx, id)
	if err != nil {
		t.Fatal(err)
	}
	fingerprint := domain.ConflictFingerprint(evidence.Fields())
	if fingerprint == "" {
		t.Fatal("a strong conflict must have a fingerprint")
	}
	if err := s.ReviewMatchSuggestionWith(ctx, id, userID, "accept", "stale-fingerprint"); !errors.Is(err, domain.ErrStrongIDConflict) {
		t.Fatalf("an acknowledgement for other values err = %v, want ErrStrongIDConflict", err)
	}
	if err := s.ReviewMatchSuggestionWith(ctx, id, userID, "accept", fingerprint); err != nil {
		t.Fatalf("acknowledged accept: %v", err)
	}
	var acknowledged int
	if err := s.pool.QueryRow(ctx, `SELECT count(*) FROM match_suggestion_events WHERE suggestion_id=$1 AND event_type='match.conflict_acknowledged' AND actor_user_id=$2`, id, userID).Scan(&acknowledged); err != nil || acknowledged != 1 {
		t.Fatalf("acknowledgement audit rows = %d, %v; want 1", acknowledged, err)
	}
}

// A reviewed suggestion is no longer current: its evidence answers not found, as the contract says.
func TestEvidenceIsNotFoundOnceReviewed(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	s := openJobStore(t, ctx)
	catalogID, _, userID := newMovieWithRequest(t, ctx, s, domain.RequestRequested)
	title := "Reviewed Fixture " + catalogID
	if _, err := s.pool.Exec(ctx, `UPDATE catalog_items SET title=$2,year=2016,provider='tmdb',provider_id='1' WHERE id=$1`, catalogID, title); err != nil {
		t.Fatal(err)
	}
	d := inventory.Descriptor{ID: newUUID(), Kind: "plex", Name: "Reviewed library", MediaTypes: []domain.MediaType{domain.MediaMovie}, IdentifierKinds: []string{"tmdb"}}
	t.Cleanup(func() { _, _ = s.pool.Exec(context.Background(), `DELETE FROM library_sources WHERE id=$1`, d.ID) })
	snap := inventory.Snapshot{SourceID: d.ID, Complete: true, ObservedAt: time.Now().UTC().Truncate(time.Microsecond), Items: []inventory.Item{{
		SourceID: d.ID, SourceItemID: "reviewed-item", MediaType: domain.MediaMovie, Title: title, Year: 2016, ExternalURL: "https://plex.example/web#!/r", LastSeenAt: time.Now().UTC(),
	}}}
	persistAs(t, ctx, s, d, snap)
	id := suggestionFor(t, ctx, s, catalogID).ID
	if _, err := s.MatchEvidence(ctx, id); err != nil {
		t.Fatalf("a pending current suggestion has evidence: %v", err)
	}
	if err := s.ReviewMatchSuggestionWith(ctx, id, userID, "dismiss", ""); err != nil {
		t.Fatal(err)
	}
	if _, err := s.MatchEvidence(ctx, id); !errors.Is(err, domain.ErrMatchNotFound) {
		t.Fatalf("a dismissed suggestion's evidence err = %v, want ErrMatchNotFound", err)
	}
}
