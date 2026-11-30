//go:build integration

package postgres

import (
	"context"
	"reflect"
	"testing"
	"time"

	"github.com/evilperson1337/requestarr/internal/domain"
)

// Ticket 05 in PostgreSQL: a person's shelf order is theirs alone, and the held
// media types come only from enabled libraries.

func TestShelfChoiceIsPerPersonAndRoundTrips(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	s, err := Open(ctx, testDatabaseURL(t))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	ana := grantUser(t, ctx, s, "requester")
	bo := grantUser(t, ctx, s, "viewer")

	if got, err := s.ShelfChoice(ctx, ana); err != nil || len(got) != 0 {
		t.Fatalf("default choice = %v, %v; want none", got, err)
	}
	want := []domain.MediaType{domain.MediaAudiobook, domain.MediaMovie}
	if err := s.SetShelfChoice(ctx, ana, want); err != nil {
		t.Fatal(err)
	}
	if got, err := s.ShelfChoice(ctx, ana); err != nil || !reflect.DeepEqual(got, want) {
		t.Fatalf("read back %v, %v; want %v", got, err, want)
	}
	if err := s.SetShelfChoice(ctx, ana, []domain.MediaType{domain.MediaTV}); err != nil {
		t.Fatal(err)
	}
	if got, _ := s.ShelfChoice(ctx, ana); !reflect.DeepEqual(got, []domain.MediaType{domain.MediaTV}) {
		t.Fatalf("a second save replaces the first, got %v", got)
	}
	if got, _ := s.ShelfChoice(ctx, bo); len(got) != 0 {
		t.Fatalf("another person's choice leaked: %v", got)
	}
}

func TestHeldMediaTypesComeOnlyFromEnabledLibraries(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	s, err := Open(ctx, testDatabaseURL(t))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	id := newUUID()
	if _, err := s.pool.Exec(ctx, `INSERT INTO library_sources(id,kind,name,base_url,enabled,authoritative_media_types,created_at,updated_at) VALUES($1,'romm','Games fixture','http://games.example.test',true,'["game"]',now(),now())`, id); err != nil {
		t.Fatal(err)
	}
	defer func() { _, _ = s.pool.Exec(context.Background(), `DELETE FROM library_sources WHERE id=$1`, id) }()

	held, err := s.HeldMediaTypes(ctx)
	if err != nil || !contains(held, domain.MediaGame) {
		t.Fatalf("enabled game library: held %v, %v; want game", held, err)
	}
	if _, err := s.pool.Exec(ctx, `UPDATE library_sources SET enabled=false WHERE id=$1`, id); err != nil {
		t.Fatal(err)
	}
	held, err = s.HeldMediaTypes(ctx)
	if err != nil || contains(held, domain.MediaGame) {
		t.Fatalf("disabled game library: held %v, %v; want no game", held, err)
	}
}

func contains(list []domain.MediaType, want domain.MediaType) bool {
	for _, m := range list {
		if m == want {
			return true
		}
	}
	return false
}
