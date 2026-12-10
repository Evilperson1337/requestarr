//go:build integration

package postgres

import (
	"errors"
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/evilperson1337/requestarr/internal/domain"
	"github.com/evilperson1337/requestarr/internal/inventory"
)

func TestBrowseLibraryGroupsCopiesAndKeepsIssuesSourceSpecificIntegration(t *testing.T) {
	ctx, s, _ := integrationStore(t)
	plex := inventory.Descriptor{ID: newUUID(), Kind: "plex", Name: "Plex grouping fixture", MediaTypes: []domain.MediaType{domain.MediaMovie}}
	jellyfin := inventory.Descriptor{ID: newUUID(), Kind: "jellyfin", Name: "Jellyfin grouping fixture", MediaTypes: []domain.MediaType{domain.MediaMovie}}
	tag := newUUID()[:8]
	title := func(name string) string { return "grp " + name + " " + tag }
	fixtureName := func(name string) string { return strings.TrimPrefix(strings.TrimSuffix(name, " "+tag), "grp ") }
	observed := time.Now().UTC()
	plexItems := []inventory.Item{
		{SourceID: plex.ID, SourceItemID: "no-id", MediaType: domain.MediaMovie, Title: title("No IDs"), Year: 2020, ExternalURL: "https://plex.example.test/no-id"},
		{SourceID: plex.ID, SourceItemID: "different-id-kind", MediaType: domain.MediaMovie, Title: title("No Shared ID"), Year: 2021, ExternalIDs: map[string]string{"tmdb": "42"}, ExternalURL: "https://plex.example.test/different-id-kind"},
		{SourceID: plex.ID, SourceItemID: "shared-id", MediaType: domain.MediaMovie, Title: title("Old Catalog Title"), Year: 2018, ExternalIDs: map[string]string{"tmdb": "9001"}, AddedAt: observed.Add(-48 * time.Hour)},
		{SourceID: plex.ID, SourceItemID: "edition-a", MediaType: domain.MediaMovie, Title: title("Distinct Editions"), Year: 2019, ExternalIDs: map[string]string{"tmdb": "111"}},
	}
	jellyfinItems := []inventory.Item{
		{SourceID: jellyfin.ID, SourceItemID: "no-id", MediaType: domain.MediaMovie, Title: title("No IDs"), Year: 2020, ExternalURL: "https://jellyfin.example.test/no-id"},
		{SourceID: jellyfin.ID, SourceItemID: "different-id-kind", MediaType: domain.MediaMovie, Title: title("No Shared ID"), Year: 2021, ExternalIDs: map[string]string{"imdb": "tt42"}, ExternalURL: "https://jellyfin.example.test/different-id-kind"},
		{SourceID: jellyfin.ID, SourceItemID: "shared-id", MediaType: domain.MediaMovie, Title: title("Current Catalog Title"), Year: 2022, ExternalIDs: map[string]string{"tmdb": "9001"}, AddedAt: observed.Add(-24 * time.Hour)},
		{SourceID: jellyfin.ID, SourceItemID: "edition-b", MediaType: domain.MediaMovie, Title: title("Distinct Editions"), Year: 2019, ExternalIDs: map[string]string{"tmdb": "222"}},
	}
	for _, fixture := range []struct {
		descriptor inventory.Descriptor
		items      []inventory.Item
		url        string
	}{{plex, plexItems, "https://plex.example.test"}, {jellyfin, jellyfinItems, "https://jellyfin.example.test"}} {
		if err := s.PersistSnapshot(ctx, fixture.descriptor, fixture.url, inventory.Snapshot{SourceID: fixture.descriptor.ID, Complete: true, ObservedAt: observed, Items: fixture.items}); err != nil {
			t.Fatal(err)
		}
	}

	page, err := s.BrowseLibrary(ctx, domain.LibraryQuery{Type: domain.MediaMovie, Search: tag, Limit: 100})
	if err != nil {
		t.Fatal(err)
	}
	if page.Total != 5 || len(page.Items) != 5 {
		t.Fatalf("canonical titles = %d, got %d entries: %+v", page.Total, len(page.Items), page.Items)
	}
	byTitle := make(map[string]domain.LibraryItem, len(page.Items))
	for _, item := range page.Items {
		byTitle[fixtureName(item.Title)] = item
	}
	// The shared-identity group is named by its most recently added copy, here Jellyfin's.
	for _, name := range []string{"No IDs", "No Shared ID", "Current Catalog Title"} {
		item := byTitle[name]
		if len(item.Copies) != 2 {
			t.Fatalf("%s item = %+v, want one Plex and one Jellyfin copy", name, item)
		}
	}
	var sharedIdentityGroup bool
	for _, item := range page.Items {
		name := fixtureName(item.Title)
		if (name == "Current Catalog Title" || name == "Old Catalog Title") && len(item.Copies) == 2 {
			sharedIdentityGroup = true
		}
	}
	if !sharedIdentityGroup {
		t.Fatalf("shared catalog identity did not group title variations: %+v", page.Items)
	}
	if byTitle["Distinct Editions"].ID == "" || len(byTitle["Distinct Editions"].Copies) != 1 {
		t.Fatalf("Plex edition was merged across conflicting TMDb IDs: %+v", byTitle["Distinct Editions"])
	}
	var editionEntries int
	for _, item := range page.Items {
		if fixtureName(item.Title) == "Distinct Editions" {
			editionEntries++
			if len(item.Copies) != 1 {
				t.Fatalf("conflicting edition entry has copies: %+v", item)
			}
		}
	}
	if editionEntries != 2 {
		t.Fatalf("conflicting stable IDs produced %d entries, want 2", editionEntries)
	}

	var jellyfinCopy string
	for _, copy := range byTitle["No Shared ID"].Copies {
		if copy.SourceKind == "jellyfin" {
			jellyfinCopy = copy.ID
		}
	}
	if jellyfinCopy == "" {
		t.Fatalf("grouped title has no Jellyfin copy: %+v", byTitle["No Shared ID"].Copies)
	}
	userID := integrationUser(t, ctx, s)
	if _, err := s.pool.Exec(ctx, `INSERT INTO issues(id,inventory_item_id,kind,part,part_key,status,created_by,created_at,updated_at) VALUES($1,$2,'missing','{}','', 'open',$3,now(),now())`, newUUID(), jellyfinCopy, userID); err != nil {
		t.Fatal(err)
	}
	withIssue, err := s.BrowseLibrary(ctx, domain.LibraryQuery{Type: domain.MediaMovie, Search: title("No Shared ID"), Limit: 100})
	if err != nil || len(withIssue.Items) != 1 || withIssue.Items[0].OpenIssues != 1 {
		t.Fatalf("grouped Issue summary = %+v, err %v", withIssue, err)
	}
	copyIssues := map[string]int{}
	for _, copy := range withIssue.Items[0].Copies {
		copyIssues[copy.SourceKind] = copy.OpenIssues
	}
	if copyIssues["plex"] != 0 || copyIssues["jellyfin"] != 1 {
		t.Fatalf("Issue count escaped its source copy: %v", copyIssues)
	}

	filtered, err := s.BrowseLibrary(ctx, domain.LibraryQuery{Type: domain.MediaMovie, Search: title("No Shared ID"), Source: "plex", Limit: 100})
	if err != nil || len(filtered.Items) != 1 || len(filtered.Items[0].Copies) != 1 || filtered.Items[0].Copies[0].SourceKind != "plex" {
		t.Fatalf("source filter did not restrict copies: %+v, err %v", filtered, err)
	}
}

func TestBrowseLibraryFiltersPagesAndHidesWhatLeftIntegration(t *testing.T) {
	ctx, s, _ := integrationStore(t)
	d := inventory.Descriptor{ID: newUUID(), Kind: "romm", Name: "Browse fixture", MediaTypes: []domain.MediaType{domain.MediaGame, domain.MediaMovie}}
	base := time.Now().Add(-10 * time.Hour).UTC().Truncate(time.Second)
	var items []inventory.Item
	for i := 0; i < 5; i++ {
		items = append(items, inventory.Item{SourceID: d.ID, SourceItemID: fmt.Sprintf("g%d", i), MediaType: domain.MediaGame, Title: fmt.Sprintf("bfx Quest %d", i), AddedAt: base.Add(time.Duration(i) * time.Hour), Detail: "Windows"})
	}
	items = append(items,
		// The same game on two platforms in one Source is one entry.
		inventory.Item{SourceID: d.ID, SourceItemID: "dup1", MediaType: domain.MediaGame, Title: "bfx Twin", Year: 2020, AddedAt: base},
		inventory.Item{SourceID: d.ID, SourceItemID: "dup2", MediaType: domain.MediaGame, Title: "bfx Twin", Year: 2020, AddedAt: base.Add(30 * time.Minute)},
		inventory.Item{SourceID: d.ID, SourceItemID: "m1", MediaType: domain.MediaMovie, Title: "bfx Not a game", AddedAt: base},
		inventory.Item{SourceID: d.ID, SourceItemID: "100%", MediaType: domain.MediaGame, Title: "bfx 100% Orange Juice", AddedAt: base},
	)
	if err := s.PersistSnapshot(ctx, d, "http://romm.example.test", inventory.Snapshot{SourceID: d.ID, Complete: true, ObservedAt: time.Now().UTC(), Items: items}); err != nil {
		t.Fatal(err)
	}
	q := domain.LibraryQuery{Type: domain.MediaGame, Search: "bfx", Limit: 3}
	first, err := s.BrowseLibrary(ctx, q)
	if err != nil || len(first.Items) != 3 || first.NextCursor == nil {
		t.Fatalf("page 1: %+v err %v", first, err)
	}
	if first.Items[0].Title != "bfx Quest 4" || first.Items[0].Detail != "Windows" || first.Items[0].SourceKind != "romm" {
		t.Fatalf("newest first: %+v", first.Items[0])
	}
	// The total counts every matching entry, on every page, not just this page.
	all, err := s.BrowseLibrary(ctx, domain.LibraryQuery{Type: domain.MediaGame, Search: "bfx", Limit: 100})
	if err != nil || all.Total != len(all.Items) || all.Total <= 3 || first.Total != all.Total {
		t.Fatalf("total = first %d, all %d with %d items, err %v", first.Total, all.Total, len(all.Items), err)
	}
	// A search across every type finds the games, and anything else with the same words.
	every, err := s.BrowseLibrary(ctx, domain.LibraryQuery{Type: domain.LibraryAllTypes, Search: "bfx", Limit: 100})
	if err != nil || every.Total < all.Total {
		t.Fatalf("an all-types search must find at least the games: %d against %d, err %v", every.Total, all.Total, err)
	}
	var issueTarget string
	for _, item := range all.Items {
		if item.Title == "bfx Quest 4" {
			issueTarget = item.ID
			break
		}
	}
	if issueTarget == "" {
		t.Fatal("fixture issue target was not listed")
	}
	userID := integrationUser(t, ctx, s)
	if _, err := s.pool.Exec(ctx, `INSERT INTO issues(id,inventory_item_id,kind,part,part_key,status,created_by,created_at,updated_at) VALUES($1,$2,'missing','{}','', 'open',$3,now(),now())`, newUUID(), issueTarget, userID); err != nil {
		t.Fatal(err)
	}
	withIssues, err := s.BrowseLibrary(ctx, domain.LibraryQuery{Type: domain.MediaGame, Search: "bfx", IssuesOnly: true, Limit: 100})
	if err != nil || withIssues.Total != 1 || len(withIssues.Items) != 1 || withIssues.Items[0].ID != issueTarget || withIssues.Items[0].OpenIssues != 1 {
		t.Fatalf("issues-only filter = %+v err %v", withIssues, err)
	}
	var titles []string
	seen := map[string]bool{}
	for page, cursor := first, first.NextCursor; ; {
		for _, it := range page.Items {
			if seen[it.ID] {
				t.Fatalf("an item repeated across pages: %s", it.Title)
			}
			seen[it.ID] = true
			titles = append(titles, it.Title)
		}
		if cursor == nil {
			break
		}
		q.After = *cursor
		if page, err = s.BrowseLibrary(ctx, q); err != nil {
			t.Fatal(err)
		}
		cursor = page.NextCursor
	}
	count := map[string]int{}
	for _, title := range titles {
		count[title]++
	}
	if count["bfx Twin"] != 1 || count["bfx Not a game"] != 0 || len(titles) != 7 {
		t.Fatalf("titles = %v", titles)
	}
	// Search is a literal, case-insensitive substring, so % and _ are not wildcards.
	if got, _ := s.BrowseLibrary(ctx, domain.LibraryQuery{Type: domain.MediaGame, Search: "% orange"}); len(got.Items) != 1 || got.Items[0].Title != "bfx 100% Orange Juice" {
		t.Fatalf("search = %+v", got.Items)
	}
	if got, _ := s.BrowseLibrary(ctx, domain.LibraryQuery{Type: domain.MediaGame, Search: "bfx _uest"}); len(got.Items) != 0 {
		t.Fatalf("an underscore must match only a literal underscore: %d", len(got.Items))
	}
	if _, err := s.BrowseLibrary(ctx, domain.LibraryQuery{Type: domain.MediaGame, After: "garbage"}); !errors.Is(err, ErrBadLibraryCursor) {
		t.Fatalf("bad cursor err = %v", err)
	}
	// An item the Source no longer reports disappears from the list but can still be opened.
	var goneID string
	if err := s.pool.QueryRow(ctx, `SELECT id::text FROM inventory_items WHERE source_id=$1 AND source_item_id='g0'`, d.ID).Scan(&goneID); err != nil {
		t.Fatal(err)
	}
	if err := s.PersistSnapshot(ctx, d, "http://romm.example.test", inventory.Snapshot{SourceID: d.ID, Complete: true, ObservedAt: time.Now().Add(time.Second).UTC(), Items: items[1:5]}); err != nil {
		t.Fatal(err)
	}
	after, _ := s.BrowseLibrary(ctx, domain.LibraryQuery{Type: domain.MediaGame, Search: "bfx Quest 0"})
	if len(after.Items) != 0 {
		t.Fatalf("a removed item is still listed: %+v", after.Items)
	}
	if it, err := s.LibraryItemByID(ctx, goneID); err != nil || it.Title != "bfx Quest 0" {
		t.Fatalf("detail of a removed item: %+v %v", it, err)
	}
	if _, err := s.LibraryItemByID(ctx, "nope"); !errors.Is(err, ErrLibraryItemNotFound) {
		t.Fatalf("unknown id: %v", err)
	}
}

func TestAnAlbumListsItsTracksInOrderIntegration(t *testing.T) {
	ctx, s, _ := integrationStore(t)
	d := inventory.Descriptor{ID: newUUID(), Kind: "navidrome", Name: "Track fixture", MediaTypes: []domain.MediaType{domain.MediaAlbum, domain.MediaSong}}
	tag := newUUID()[:8]
	album := "album:" + tag
	snap := inventory.Snapshot{SourceID: d.ID, Complete: true, ObservedAt: time.Now().UTC(), Items: []inventory.Item{
		{SourceID: d.ID, SourceItemID: album, MediaType: domain.MediaAlbum, Title: "bfx Album " + tag},
		{SourceID: d.ID, SourceItemID: "song:b" + tag, MediaType: domain.MediaSong, Title: "Second", ParentSourceItemID: album, Disc: 1, Position: 2},
		{SourceID: d.ID, SourceItemID: "song:a" + tag, MediaType: domain.MediaSong, Title: "First", ParentSourceItemID: album, Disc: 1, Position: 1},
		{SourceID: d.ID, SourceItemID: "song:c" + tag, MediaType: domain.MediaSong, Title: "Bonus disc", ParentSourceItemID: album, Disc: 2, Position: 1},
		{SourceID: d.ID, SourceItemID: "song:x" + tag, MediaType: domain.MediaSong, Title: "Someone else's", ParentSourceItemID: "album:other"},
	}}
	if err := s.PersistSnapshot(ctx, d, "http://music.example.test", snap); err != nil {
		t.Fatal(err)
	}
	page, err := s.BrowseLibrary(ctx, domain.LibraryQuery{Type: domain.MediaAlbum, Search: "bfx album " + tag})
	if err != nil || len(page.Items) != 1 {
		t.Fatalf("browse: %+v %v", page.Items, err)
	}
	if len(page.Items[0].Tracks) != 0 {
		t.Fatal("the list stays light: tracks come with a single item")
	}
	item, err := s.LibraryItemByID(ctx, page.Items[0].ID)
	if err != nil {
		t.Fatal(err)
	}
	var got []string
	for _, tr := range item.Tracks {
		got = append(got, tr.Title)
	}
	if fmt.Sprint(got) != "[First Second Bonus disc]" {
		t.Fatalf("tracks = %v", got)
	}
}

// Every field an adapter sets on an inventory.Item must survive PersistSnapshot and reach the
// single-item read; the list leaves the heavy ones out.
func TestLibraryItemDetailsRoundTripIntegration(t *testing.T) {
	ctx, s, _ := integrationStore(t)
	d := inventory.Descriptor{ID: newUUID(), Kind: "plex", Name: "Details fixture", MediaTypes: []domain.MediaType{domain.MediaMovie}}
	want := domain.LibraryDetails{Synopsis: "A story.", Rating: 7.6, ContentRating: "PG-13", Genres: []string{"Drama", "Sci-Fi"}, RuntimeMinutes: 116}
	items := []inventory.Item{
		{SourceID: d.ID, SourceItemID: "m1", MediaType: domain.MediaMovie, Title: "dtl With", AddedAt: time.Now().UTC(), Details: want},
		{SourceID: d.ID, SourceItemID: "m2", MediaType: domain.MediaMovie, Title: "dtl Without", AddedAt: time.Now().UTC().Add(-time.Hour)},
	}
	if err := s.PersistSnapshot(ctx, d, "http://plex.example.test", inventory.Snapshot{SourceID: d.ID, Complete: true, ObservedAt: time.Now().UTC(), Items: items}); err != nil {
		t.Fatal(err)
	}
	page, err := s.BrowseLibrary(ctx, domain.LibraryQuery{Type: domain.MediaMovie, Search: "dtl"})
	if err != nil || len(page.Items) != 2 {
		t.Fatalf("browse: %+v err %v", page.Items, err)
	}
	for _, it := range page.Items {
		if it.Details != nil {
			t.Fatalf("the list must not carry details: %+v", it)
		}
	}
	with, err := s.LibraryItemByID(ctx, page.Items[0].ID)
	if err != nil || with.Details == nil || with.Details.Synopsis != want.Synopsis || with.Details.Rating != want.Rating || with.Details.ContentRating != want.ContentRating || with.Details.RuntimeMinutes != want.RuntimeMinutes || len(with.Details.Genres) != 2 {
		t.Fatalf("details = %+v err %v", with.Details, err)
	}
	without, err := s.LibraryItemByID(ctx, page.Items[1].ID)
	if err != nil || without.Details != nil {
		t.Fatalf("an item the library said nothing about has no details: %+v err %v", without.Details, err)
	}
}

// Each sort pages through the same entries as one unpaged listing, with no gap or repeat, and a
// cursor from one sort is refused by another.
func TestBrowseLibrarySortsPageConsistentlyIntegration(t *testing.T) {
	ctx, s, _ := integrationStore(t)
	d := inventory.Descriptor{ID: newUUID(), Kind: "romm", Name: "Sort fixture", MediaTypes: []domain.MediaType{domain.MediaGame}}
	base := time.Now().Add(-10 * time.Hour).UTC().Truncate(time.Second)
	tag := newUUID()[:8]
	fixtures := []struct {
		title string
		year  int
	}{{"srt a", 2001}, {"srt b", 2010}, {"srt c", 2010}, {"srt d", 0}, {"srt |pipe", 1999},
		// Library titles are unbounded; a cursor must still fit the API's limit after them.
		{"srt e " + strings.Repeat("long ", 120), 2005}, {"srt f " + strings.Repeat("é", 1500), 2006}}
	var items []inventory.Item
	for i, f := range fixtures {
		items = append(items, inventory.Item{SourceID: d.ID, SourceItemID: fmt.Sprintf("s%d", i), MediaType: domain.MediaGame, Title: f.title + " " + tag, Year: f.year, AddedAt: base.Add(time.Duration(i) * time.Hour)})
	}
	if err := s.PersistSnapshot(ctx, d, "http://romm.example.test", inventory.Snapshot{SourceID: d.ID, Complete: true, ObservedAt: time.Now().UTC(), Items: items}); err != nil {
		t.Fatal(err)
	}
	for _, sort := range []domain.LibrarySort{domain.LibrarySortAdded, domain.LibrarySortTitle, domain.LibrarySortYear} {
		whole, err := s.BrowseLibrary(ctx, domain.LibraryQuery{Type: domain.MediaGame, Search: "srt", Sort: sort, Limit: 100})
		if err != nil || len(whole.Items) != len(fixtures) {
			t.Fatalf("%s: unpaged listing = %d items, err %v", sort, len(whole.Items), err)
		}
		var paged []string
		q := domain.LibraryQuery{Type: domain.MediaGame, Search: "srt", Sort: sort, Limit: 2}
		for {
			page, err := s.BrowseLibrary(ctx, q)
			if err != nil {
				t.Fatalf("%s: page: %v", sort, err)
			}
			for _, it := range page.Items {
				paged = append(paged, it.ID)
			}
			if page.NextCursor == nil {
				break
			}
			if len(*page.NextCursor) > domain.MaxCursorLength {
				t.Fatalf("%s: cursor is %d characters, the API accepts %d", sort, len(*page.NextCursor), domain.MaxCursorLength)
			}
			q.After = *page.NextCursor
		}
		if len(paged) != len(whole.Items) {
			t.Fatalf("%s: paged %d entries, unpaged %d", sort, len(paged), len(whole.Items))
		}
		for i, it := range whole.Items {
			if paged[i] != it.ID {
				t.Fatalf("%s: entry %d is %s when paged, %s unpaged", sort, i, paged[i], it.ID)
			}
		}
		if sort == domain.LibrarySortYear && whole.Items[0].Year != 2010 {
			t.Fatalf("year order must put the newest release first: %+v", whole.Items[0])
		}
		if sort == domain.LibrarySortTitle && whole.Items[0].Title != "srt a "+tag {
			t.Fatalf("title order must start at A: %+v", whole.Items[0])
		}
	}
	first, err := s.BrowseLibrary(ctx, domain.LibraryQuery{Type: domain.MediaGame, Search: "srt", Sort: domain.LibrarySortTitle, Limit: 2})
	if err != nil || first.NextCursor == nil {
		t.Fatalf("title first page: %v", err)
	}
	if _, err := s.BrowseLibrary(ctx, domain.LibraryQuery{Type: domain.MediaGame, Search: "srt", Sort: domain.LibrarySortYear, After: *first.NextCursor}); !errors.Is(err, ErrBadLibraryCursor) {
		t.Fatalf("a title cursor under the year sort err = %v, want ErrBadLibraryCursor", err)
	}
	// A title cursor whose item has gone since the page was listed is refused, not read as the end of the list.
	if _, err := s.pool.Exec(ctx, `DELETE FROM inventory_items WHERE id=$1::uuid`, first.Items[len(first.Items)-1].ID); err != nil {
		t.Fatal(err)
	}
	if _, err := s.BrowseLibrary(ctx, domain.LibraryQuery{Type: domain.MediaGame, Search: "srt", Sort: domain.LibrarySortTitle, After: *first.NextCursor}); !errors.Is(err, ErrBadLibraryCursor) {
		t.Fatalf("a cursor for a removed item err = %v, want ErrBadLibraryCursor", err)
	}
	if _, err := s.BrowseLibrary(ctx, domain.LibraryQuery{Type: domain.MediaGame, Sort: "popularity"}); err == nil {
		t.Fatal("an unknown sort must be refused")
	}
}
