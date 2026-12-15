//go:build integration

package postgres

import (
	"context"
	"encoding/json"
	"reflect"
	"testing"
	"time"

	"github.com/evilperson1337/requestarr/internal/notifications"
)

// A rich outbox row keeps its plain title and body, and its kind and snapshot
// round-trip through the migrated columns. A row without a snapshot stays plain.
func TestRichOutboxRowRoundTripsKindAndSnapshot(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	s, err := Open(ctx, testDatabaseURL(t))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	key := "test-rich-" + newUUID()
	t.Cleanup(func() {
		_, _ = s.pool.Exec(context.Background(), `DELETE FROM notification_outbox WHERE event_key=$1`, key)
	})
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	rich := notifications.RichEvent{Kind: notifications.RichRequestApproved, Title: "Dune", Year: 2024, Synopsis: "Paul.", RequestID: "req-1", Actor: "Administrator"}
	if err := enqueueRichGlobalEvent(ctx, tx, key, "Dune", "plain body", rich); err != nil {
		t.Fatal(err)
	}
	if err := tx.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	var kind, raw string
	if err := s.pool.QueryRow(ctx, `SELECT event_kind,rich::text FROM notification_outbox WHERE event_key=$1`, key).Scan(&kind, &raw); err != nil {
		t.Fatal(err)
	}
	var got notifications.RichEvent
	if err := json.Unmarshal([]byte(raw), &got); err != nil {
		t.Fatal(err)
	}
	if kind != "request_approved" || !reflect.DeepEqual(got, rich) {
		t.Fatalf("stored kind=%q snapshot=%+v, want request_approved and %+v", kind, got, rich)
	}

	plain := "test-plain-" + newUUID()
	t.Cleanup(func() {
		_, _ = s.pool.Exec(context.Background(), `DELETE FROM notification_outbox WHERE event_key=$1`, plain)
	})
	if _, err := s.pool.Exec(ctx, `INSERT INTO notification_outbox(event_key,title,body) VALUES($1,'plain','body')`, plain); err != nil {
		t.Fatal(err)
	}
	var nullKind *string
	var nullRich *string
	if err := s.pool.QueryRow(ctx, `SELECT event_kind,rich::text FROM notification_outbox WHERE event_key=$1`, plain).Scan(&nullKind, &nullRich); err != nil {
		t.Fatal(err)
	}
	if nullKind != nil || nullRich != nil {
		t.Fatal("a plain row must leave the rich columns NULL")
	}
}

// An invalid kind is refused before anything is written.
func TestRichOutboxRejectsUnknownKind(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	s, err := Open(ctx, testDatabaseURL(t))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(ctx)
	if err := enqueueRichGlobalEvent(ctx, tx, "bogus-"+newUUID(), "t", "b", notifications.RichEvent{Kind: "not_an_event"}); err == nil {
		t.Fatal("an unknown kind must be refused")
	}
}
