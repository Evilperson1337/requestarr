//go:build integration

package postgres

import (
	"testing"
	"time"
)

// A notice carries its category from its event key, and the catalog cover of the request it is about
// when that cover is stored and safe. Notices with no such item have no artwork.
func TestInboxNoticesCarryCategoryAndCover(t *testing.T) {
	ctx, s, _ := integrationStore(t)
	user := integrationUser(t, ctx, s)
	safeCatalog, safeRequest := newAudiobookRequest(t, ctx, s, "B0INBOXOK", "Cover title")
	if _, err := s.pool.Exec(ctx, `UPDATE catalog_items SET artwork_url=$2, artwork_kind='square' WHERE id=$1`, safeCatalog, "https://image.example.test/cover.jpg"); err != nil {
		t.Fatal(err)
	}
	unsafeCatalog, unsafeRequest := newAudiobookRequest(t, ctx, s, "B0INBOXBAD", "Unsafe cover title")
	if _, err := s.pool.Exec(ctx, `UPDATE catalog_items SET artwork_url=$2 WHERE id=$1`, unsafeCatalog, "http://insecure.example.test/cover.jpg"); err != nil {
		t.Fatal(err)
	}
	base := time.Now().UTC()
	insert := func(i int, eventKey, title string) {
		if _, err := s.pool.Exec(ctx, `INSERT INTO notification_deliveries(id,event_key,user_id,channel,status,title,body,created_at,available_at,updated_at) VALUES(gen_random_uuid(),$1,$2,'in_app','pending',$3,'b',$4,$4,$4)`, eventKey, user, title, base.Add(time.Duration(i)*time.Second)); err != nil {
			t.Fatal(err)
		}
	}
	insert(0, "request.available:"+safeRequest, "safe")
	insert(1, "request.available:"+unsafeRequest, "unsafe")
	insert(2, "issue.reported:"+newUUID(), "issue")
	insert(3, "user.first_sign_in:"+user, "welcome")

	items, err := s.ListInbox(ctx, user)
	if err != nil {
		t.Fatal(err)
	}
	byTitle := map[string]struct {
		category string
		artwork  bool
		url      string
		kind     string
	}{}
	for _, it := range items {
		entry := struct {
			category string
			artwork  bool
			url      string
			kind     string
		}{category: it.Category, artwork: it.Artwork != nil}
		if it.Artwork != nil {
			entry.url, entry.kind = it.Artwork.URL, it.Artwork.Kind
		}
		byTitle[it.Title] = entry
	}
	want := map[string]struct {
		category string
		artwork  bool
		url      string
		kind     string
	}{
		"safe":    {category: "availability", artwork: true, url: "https://image.example.test/cover.jpg", kind: "square"},
		"unsafe":  {category: "availability"},
		"issue":   {category: "issues"},
		"welcome": {category: "other"},
	}
	for title, w := range want {
		got, ok := byTitle[title]
		if !ok {
			t.Fatalf("notice %q missing from the inbox", title)
		}
		if got.category != w.category || got.artwork != w.artwork || got.url != w.url || got.kind != w.kind {
			t.Errorf("notice %q = %+v, want %+v", title, got, w)
		}
	}
}
