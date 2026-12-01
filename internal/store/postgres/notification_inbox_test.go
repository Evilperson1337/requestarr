package postgres

import "testing"

// Artwork in a notice is an application path or a safe https address, in the shape the page draws.
func TestInboxArtworkPassesOnlySafeCovers(t *testing.T) {
	if got := inboxArtwork("", "poster"); got != nil {
		t.Fatalf("no stored cover must give nil, got %+v", got)
	}
	if got := inboxArtwork("http://insecure.example/cover.jpg", "poster"); got != nil {
		t.Fatalf("a plain http cover must be dropped, got %+v", got)
	}
	if got := inboxArtwork("https://image.example/cover.jpg", "square"); got == nil || got.URL != "https://image.example/cover.jpg" || got.Kind != "square" {
		t.Fatalf("a safe https cover keeps its shape: %+v", got)
	}
	if got := inboxArtwork("/api/v1/library/items/x/artwork", "unknown"); got == nil || got.Kind != "poster" {
		t.Fatalf("an application path is kept, and an unknown shape falls back to poster: %+v", got)
	}
}
