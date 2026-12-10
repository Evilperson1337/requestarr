//go:build integration

package postgres

import (
	"testing"
	"time"

	"github.com/evilperson1337/requestarr/internal/domain"
	"github.com/evilperson1337/requestarr/internal/inventory"
)

// The library's own copy of an audiobook, found by its ASIN, carries the details Audiobookshelf
// reported and whether it has a cover; an unknown ASIN finds nothing.
func TestAudiobookByASINReadsTheLibraryCopyIntegration(t *testing.T) {
	ctx, s, _ := integrationStore(t)
	asin := "B3" + newUUID()[:8]
	d := inventory.Descriptor{ID: newUUID(), Kind: "audiobookshelf", Name: "Audiobookshelf", MediaTypes: []domain.MediaType{domain.MediaAudiobook}, IdentifierKinds: []string{"audible"}}
	abridged := false
	snap := inventory.Snapshot{SourceID: d.ID, Complete: true, ObservedAt: time.Now().UTC(), Items: []inventory.Item{
		{SourceID: d.ID, SourceItemID: "li-held", MediaType: domain.MediaAudiobook, Title: "Held book", ArtworkRef: "/api/items/li-held/cover",
			ExternalIDs: map[string]string{"audible": asin},
			Details:     domain.LibraryDetails{Authors: []string{"An Author"}, Narrators: []string{"A Narrator"}, Language: "english", Abridged: &abridged, Chapters: 9}.Clean()},
	}}
	if err := s.PersistSnapshot(ctx, d, "http://abs.example.test", snap); err != nil {
		t.Fatal(err)
	}
	held, ok, err := s.AudiobookByASIN(ctx, asin)
	if err != nil || !ok {
		t.Fatalf("held ASIN: ok=%v err=%v", ok, err)
	}
	if held.Title != "Held book" || !held.HasArtwork || held.ItemID == "" || len(held.Details.Authors) != 1 || held.Details.Authors[0] != "An Author" ||
		held.Details.Abridged == nil || *held.Details.Abridged || held.Details.Chapters != 9 || held.Details.Language != "english" {
		t.Fatalf("held audiobook = %+v", held)
	}
	if _, ok, err := s.AudiobookByASIN(ctx, "B4"+newUUID()[:8]); err != nil || ok {
		t.Fatalf("an unknown ASIN must not be held: ok=%v err=%v", ok, err)
	}
}
