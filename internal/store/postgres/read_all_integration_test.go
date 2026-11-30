//go:build integration

package postgres

import "testing"

// Ticket 09: read-all touches only the caller's unread in-app entries, a second call changes nothing,
// and the unread list shows exactly what the count shows.
func TestMarkAllInboxReadIsScopedAndIdempotent(t *testing.T) {
	ctx, s, _ := integrationStore(t)
	a, b := integrationUser(t, ctx, s), integrationUser(t, ctx, s)
	add := func(user, channel string) {
		id := newUUID()
		if _, err := s.pool.Exec(ctx, `INSERT INTO notification_deliveries(id,event_key,user_id,channel,status,title,body,created_at,available_at,updated_at) VALUES($1,$2,$3,$4,'pending','t','b',now(),now(),now())`, id, "readall.test:"+id, user, channel); err != nil {
			t.Fatal(err)
		}
	}
	add(a, "in_app")
	add(a, "in_app")
	add(a, "apprise") // not an inbox entry, so it is never marked
	add(b, "in_app")

	unread, err := s.ListUnreadInbox(ctx, a)
	if err != nil || len(unread) != 2 {
		t.Fatalf("unread list = %d, %v; want 2", len(unread), err)
	}
	marked, err := s.MarkAllInboxRead(ctx, a)
	if err != nil || marked != 2 {
		t.Fatalf("first read-all marked %d, %v; want 2", marked, err)
	}
	if n, _ := s.CountUnreadInbox(ctx, b); n != 1 {
		t.Fatalf("another person's unread count = %d, want 1", n)
	}
	if n, _ := s.CountUnreadInbox(ctx, a); n != 0 {
		t.Fatalf("after read-all the count = %d, want 0", n)
	}
	if again, err := s.MarkAllInboxRead(ctx, a); err != nil || again != 0 {
		t.Fatalf("second read-all marked %d, %v; want 0", again, err)
	}
	if left, _ := s.ListUnreadInbox(ctx, a); len(left) != 0 {
		t.Fatalf("unread list after read-all has %d entries, want 0", len(left))
	}
}
