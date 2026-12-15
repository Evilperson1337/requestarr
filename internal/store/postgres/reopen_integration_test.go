//go:build integration

package postgres

import (
	"context"
	"testing"
	"time"

	"github.com/evilperson1337/requestarr/internal/domain"
)

// A cancelled Request is reopened in place for the next requester, and a new
// Request announces itself as awaiting approval (the request_created kind).
func TestCancelledRequestReopensInPlaceForNextRequester(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	s, err := Open(ctx, testDatabaseURL(t))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	itemID := newUUID()
	if _, err := s.pool.Exec(ctx, `INSERT INTO catalog_items(id,media_type,provider,provider_id,title,artwork_kind,external_url,metadata,created_at,updated_at) VALUES($1,'movie','tmdb',$2,'Reopen integration','poster','https://example.test','{}',now(),now())`, itemID, itemID); err != nil {
		t.Fatal(err)
	}
	defer s.pool.Exec(context.Background(), `DELETE FROM catalog_items WHERE id=$1`, itemID)
	first, second := integrationUser(t, ctx, s), integrationUser(t, ctx, s)

	created, isNew, err := s.CreateOrGet(ctx, domain.Request{CatalogItemID: itemID, Status: domain.RequestRequested, RequestedBy: first}, domain.RequestSubscription{UserID: first, Source: domain.SubscriptionRequester})
	if err != nil {
		t.Fatal(err)
	}
	if !isNew {
		t.Fatal("first request should be new")
	}
	if _, _, err := s.Unsubscribe(ctx, created.ID, first, true); err != nil {
		t.Fatal(err)
	}
	var status string
	if err := s.pool.QueryRow(ctx, `SELECT status FROM requests WHERE id=$1`, created.ID).Scan(&status); err != nil || status != "cancelled" {
		t.Fatalf("after cancel status=%q err=%v", status, err)
	}

	reopened, isNew, err := s.CreateOrGet(ctx, domain.Request{CatalogItemID: itemID, Status: domain.RequestRequested, RequestedBy: second}, domain.RequestSubscription{UserID: second, Source: domain.SubscriptionRequester})
	if err != nil {
		t.Fatal(err)
	}
	if !isNew || reopened.ID != created.ID || reopened.Status != domain.RequestRequested || reopened.RequestedBy != second {
		t.Fatalf("reopen isNew=%v request=%#v; want same id %s, requested, by second user", isNew, reopened, created.ID)
	}
	var subscriber string
	var subs int
	if err := s.pool.QueryRow(ctx, `SELECT count(*), COALESCE(max(user_id::text),'') FROM request_subscriptions WHERE request_id=$1`, reopened.ID).Scan(&subs, &subscriber); err != nil {
		t.Fatal(err)
	}
	if subs != 1 || subscriber != second {
		t.Fatalf("subscriptions=%d subscriber=%s, want only the second user", subs, subscriber)
	}
	var reopenEvents, createdEvents int
	if err := s.pool.QueryRow(ctx, `SELECT count(*) FILTER (WHERE event_type='request.reopened'),count(*) FILTER (WHERE event_type='request.created') FROM request_events WHERE request_id=$1`, reopened.ID).Scan(&reopenEvents, &createdEvents); err != nil {
		t.Fatal(err)
	}
	if reopenEvents != 1 || createdEvents != 1 {
		t.Fatalf("reopened=%d created=%d events, want 1 each", reopenEvents, createdEvents)
	}
	// Both the first request and its reopening announce as a new request.
	var announcements int
	if err := s.pool.QueryRow(ctx, `SELECT count(*) FROM notification_outbox WHERE event_key LIKE 'request.created:%' OR event_key LIKE 'request.reopened:%'`).Scan(&announcements); err != nil {
		t.Fatal(err)
	}
	if announcements < 2 {
		t.Fatalf("announcements=%d, want the creation and the reopening", announcements)
	}
	// A second request while it is open is the existing one, not a reopening.
	again, isNew, err := s.CreateOrGet(ctx, domain.Request{CatalogItemID: itemID, Status: domain.RequestRequested, RequestedBy: first}, domain.RequestSubscription{UserID: first, Source: domain.SubscriptionRequester})
	if err != nil {
		t.Fatal(err)
	}
	if isNew || again.ID != reopened.ID {
		t.Fatalf("open request returned isNew=%v id=%s", isNew, again.ID)
	}
}
