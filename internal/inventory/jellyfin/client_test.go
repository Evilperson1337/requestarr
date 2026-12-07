package jellyfin

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/evilperson1337/requestarr/internal/inventory"
	"github.com/evilperson1337/requestarr/internal/inventory/inventorytest"
)

const testAPIKey = "jellyfin-test-key"

func TestJellyfinPassesTheInventorySourceContract(t *testing.T) {
	inventorytest.Run(t, func(t *testing.T, scenario inventorytest.Scenario) inventory.Source {
		t.Helper()
		ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.Header.Get("Authorization") != `MediaBrowser Token="`+testAPIKey+`"` || r.Header.Get("X-Emby-Token") != "" {
				http.Error(w, "unauthorized "+testAPIKey, http.StatusUnauthorized)
				return
			}
			w.Header().Set("Content-Type", "application/json")
			switch scenario {
			case inventorytest.ServerError, inventorytest.MidwayFailure:
				http.Error(w, "failure", http.StatusInternalServerError)
			case inventorytest.Unauthorized:
				http.Error(w, "unauthorized "+testAPIKey, http.StatusUnauthorized)
			case inventorytest.Malformed:
				_, _ = w.Write([]byte("{"))
			case inventorytest.Truncated:
				_, _ = w.Write([]byte(`{"StartIndex":0,"TotalRecordCount":2,"Items":[{"Id":"movie-1","Type":"Movie","Name":"Film"}]}`))
			case inventorytest.Empty:
				writeFixture(t, w, "empty.json")
			default:
				writeFixture(t, w, "library.json")
			}
		}))
		t.Cleanup(ts.Close)
		client, err := NewWithHTTPClient(ts.URL, testAPIKey, "configured-jellyfin-source", ts.Client())
		if err != nil {
			t.Fatal(err)
		}
		return client
	}, inventorytest.Expectations{LibraryItems: 2, Secret: testAPIKey})
}

func writeFixture(t *testing.T, w http.ResponseWriter, name string) {
	t.Helper()
	body, err := os.ReadFile(filepath.Join("testdata", name))
	if err != nil {
		t.Fatal(err)
	}
	_, _ = w.Write(body)
}

func TestSnapshotPaginationAndAuth(t *testing.T) {
	requests := 0
	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		requests++
		if r.Header.Get("Authorization") != `MediaBrowser Token="secret"` || r.Header.Get("X-Emby-Token") != "" {
			t.Errorf("missing auth header")
		}
		if r.URL.Query().Get("StartIndex") != fmt.Sprint((requests-1)*pageSize) {
			t.Errorf("unexpected offset %s", r.URL.Query().Get("StartIndex"))
		}
		start := (requests - 1) * pageSize
		if requests == 1 {
			_, _ = fmt.Fprintf(w, `{"StartIndex":%d,"TotalRecordCount":501,"Items":[`, start)
			for i := 0; i < pageSize; i++ {
				if i > 0 {
					_, _ = w.Write([]byte(","))
				}
				_, _ = fmt.Fprintf(w, `{"Id":"%d","Type":"Movie","Name":"Film","ProviderIds":{"Tmdb":"42"}}`, i)
			}
			_, _ = w.Write([]byte("]}"))
			return
		}
		_, _ = fmt.Fprintf(w, `{"StartIndex":%d,"TotalRecordCount":501,"Items":[{"Id":"last","Type":"Series","Name":"Show"}]}`, start)
	}))
	defer ts.Close()
	c, err := NewWithHTTPClient(ts.URL, "secret", "source", ts.Client())
	if err != nil {
		t.Fatal(err)
	}
	snap, err := c.Snapshot(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if !snap.Complete || snap.SourceID != "source" || len(snap.Items) != 501 || requests != 2 {
		t.Fatalf("snapshot=%+v over %d requests", snap, requests)
	}
	if want := ts.URL + "/web/index.html#!/details?id=0"; snap.Items[0].ExternalURL != want {
		t.Fatalf("link = %q, want %q", snap.Items[0].ExternalURL, want)
	}
}

func TestSnapshotFailuresNeverReturnPartial(t *testing.T) {
	tests := []struct {
		name, body  string
		status      int
		contentType string
	}{
		{"empty complete", `{"StartIndex":0,"TotalRecordCount":0,"Items":[]}`, 200, ""},
		{"empty object", `{}`, 200, ""},
		{"missing items", `{"StartIndex":0,"TotalRecordCount":0}`, 200, ""},
		{"null items", `{"StartIndex":0,"TotalRecordCount":0,"Items":null}`, 200, ""},
		{"missing start", `{"TotalRecordCount":0,"Items":[]}`, 200, ""},
		{"null start", `{"StartIndex":null,"TotalRecordCount":0,"Items":[]}`, 200, ""},
		{"missing total", `{"StartIndex":0,"Items":[]}`, 200, ""},
		{"null total", `{"StartIndex":0,"TotalRecordCount":null,"Items":[]}`, 200, ""},
		{"malformed shape", `{"StartIndex":[],"TotalRecordCount":0,"Items":[]}`, 200, ""},
		{"wrong content type", `{"StartIndex":0,"TotalRecordCount":0,"Items":[]}`, 200, "text/html"},
		{"inconsistent total", `{"StartIndex":500,"TotalRecordCount":501,"Items":[{"Id":"x","Type":"Movie"}]}`, 200, ""},
		{"oversized page", `{"StartIndex":0,"TotalRecordCount":1,"Items":[{"Id":"x","Type":"Movie"},{"Id":"y","Type":"Movie"}]}`, 200, ""},
		{"server error no secret", ``, 500, ""},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			call := 0
			ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				call++
				if tt.status != 200 {
					w.WriteHeader(tt.status)
					_, _ = w.Write([]byte("secret"))
					return
				}
				contentType := tt.contentType
				if contentType == "" {
					contentType = "application/json; charset=utf-8"
				}
				w.Header().Set("Content-Type", contentType)
				_, _ = w.Write([]byte(tt.body))
			}))
			defer ts.Close()
			c, err := NewWithHTTPClient(ts.URL, "secret", "source", ts.Client())
			if err != nil {
				t.Fatal(err)
			}
			snap, err := c.Snapshot(context.Background())
			if tt.name == "empty complete" {
				if err != nil || !snap.Complete || len(snap.Items) != 0 {
					t.Fatalf("snapshot=%+v err=%v", snap, err)
				}
				return
			}
			if err == nil || snap.Complete || len(snap.Items) != 0 {
				t.Fatalf("partial snapshot returned: %+v, %v", snap, err)
			}
			if strings.Contains(err.Error(), "secret") {
				t.Fatal("error leaked key")
			}
		})
	}
}

func TestNewRejectsUnsafeBaseURL(t *testing.T) {
	for _, raw := range []string{"http://user:pass@example.test", "http://example.test/path", "http://example.test/?q=x", "http://example.test/#x"} {
		if _, err := New(raw, "key", "id"); err == nil {
			t.Errorf("accepted %q", raw)
		}
	}
}

func TestDescriptorDeclaresMovieAndTVWithTMDBIdentifiers(t *testing.T) {
	c, err := NewWithHTTPClient("http://jellyfin.local:8096", "secret", "source-id", http.DefaultClient)
	if err != nil {
		t.Fatal(err)
	}
	d := c.Descriptor()
	if d.ID != "source-id" || d.Kind != "jellyfin" || len(d.MediaTypes) != 2 || len(d.IdentifierKinds) != 1 || d.IdentifierKinds[0] != "tmdb" {
		t.Fatalf("descriptor=%+v", d)
	}
}

func TestItemsCarryWhatJellyfinSaysAboutThem(t *testing.T) {
	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		if f := r.URL.Query().Get("Fields"); !strings.Contains(f, "Overview") || !strings.Contains(f, "Genres") {
			t.Errorf("Fields = %q", f)
		}
		_, _ = w.Write([]byte(`{"StartIndex":0,"TotalRecordCount":1,"Items":[{"Id":"1","Type":"Movie","Name":"Film","Overview":"A story.","Genres":["Drama"],"CommunityRating":8.25,"OfficialRating":"PG","RunTimeTicks":72000000000}]}`))
	}))
	defer ts.Close()
	c, err := New(ts.URL, "secret", "jellyfin-1")
	if err != nil {
		t.Fatal(err)
	}
	snap, err := c.Snapshot(context.Background())
	if err != nil || len(snap.Items) != 1 {
		t.Fatalf("snapshot %v", err)
	}
	d := snap.Items[0].Details
	if d.Synopsis != "A story." || d.Rating != 8.3 || d.ContentRating != "PG" || d.RuntimeMinutes != 120 || len(d.Genres) != 1 {
		t.Fatalf("details = %+v", d)
	}
}

func TestSnapshotRecordsPrimaryArtworkOnlyWhenJellyfinHasIt(t *testing.T) {
	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		q := r.URL.Query()
		if !strings.Contains(q.Get("Fields"), "ProviderIds") || q.Get("EnableImages") != "true" || q.Get("EnableImageTypes") != "Primary" || q.Get("ImageTypeLimit") != "1" {
			t.Errorf("image and field query = %v", q)
		}
		_, _ = w.Write([]byte(`{"StartIndex":0,"TotalRecordCount":3,"Items":[{"Id":"3fa85f64-5717-4562-b3fc-2c963f66afa6","Type":"Series","Name":"Parks and Recreation","ImageTags":{"Primary":"aabbccddeeff00112233445566778899"}},{"Id":"3fa85f64-5717-4562-b3fc-2c963f66afa7","Type":"Movie","Name":"No poster","ImageTags":{}},{"Id":"3fa85f64-5717-4562-b3fc-2c963f66afa8","Type":"Movie","Name":"Bad tag","ImageTags":{"Primary":"../../bad"}}]}`))
	}))
	defer ts.Close()
	c, err := New(ts.URL, "secret", "jellyfin-1")
	if err != nil {
		t.Fatal(err)
	}
	snap, err := c.Snapshot(context.Background())
	if err != nil || len(snap.Items) != 3 {
		t.Fatalf("snapshot=%+v err=%v", snap, err)
	}
	if got, want := snap.Items[0].ArtworkRef, "3fa85f64-5717-4562-b3fc-2c963f66afa6:aabbccddeeff00112233445566778899"; got != want {
		t.Fatalf("primary artwork ref = %q, want %q", got, want)
	}
	if got := snap.Items[1].ArtworkRef; got != "" {
		t.Fatalf("item without primary image has artwork ref %q", got)
	}
	if got := snap.Items[2].ArtworkRef; got != "" {
		t.Fatalf("item with invalid primary tag has artwork ref %q", got)
	}
}

func TestArtworkFetchesOnlyValidatedPrimaryImage(t *testing.T) {
	const itemID = "3fa85f64-5717-4562-b3fc-2c963f66afa6"
	const imageTag = "aabbccddeeff00112233445566778899"
	var requests int
	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		requests++
		if r.URL.Path != "/Items/"+itemID+"/Images/Primary" {
			t.Errorf("artwork path = %q", r.URL.Path)
		}
		if r.URL.Query().Get("tag") != imageTag || r.URL.Query().Get("maxWidth") != "360" || r.URL.Query().Get("maxHeight") != "540" {
			t.Errorf("artwork query = %v", r.URL.Query())
		}
		if r.Header.Get("Authorization") != `MediaBrowser Token="secret"` || r.Header.Get("User-Agent") != userAgent {
			t.Errorf("missing expected authorization or user agent")
		}
		w.Header().Set("Content-Type", "image/jpeg")
		_, _ = w.Write([]byte("jpeg data"))
	}))
	defer ts.Close()
	c, err := New(ts.URL, "secret", "jellyfin-1")
	if err != nil {
		t.Fatal(err)
	}
	art, err := c.Artwork(context.Background(), itemID+":"+imageTag)
	if err != nil || art.ContentType != "image/jpeg" || string(art.Data) != "jpeg data" || requests != 1 {
		t.Fatalf("artwork=%+v requests=%d err=%v", art, requests, err)
	}
	for _, ref := range []string{"", "../other:" + imageTag, itemID + ":not a tag", itemID + ":" + imageTag + "?x=1"} {
		if _, err := c.Artwork(context.Background(), ref); err == nil {
			t.Errorf("accepted unsafe artwork ref %q", ref)
		}
	}
	if requests != 1 {
		t.Fatalf("invalid references reached Jellyfin: %d requests", requests)
	}
}

func TestArtworkRejectsBadResponsesWithoutLeakingBody(t *testing.T) {
	tests := []struct {
		name        string
		status      int
		contentType string
	}{
		{name: "upstream failure", status: http.StatusBadGateway, contentType: "text/plain"},
		{name: "non-image", status: http.StatusOK, contentType: "text/html"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				w.Header().Set("Content-Type", tt.contentType)
				w.WriteHeader(tt.status)
				_, _ = w.Write([]byte("private server response"))
			}))
			defer ts.Close()
			c, err := New(ts.URL, "secret", "jellyfin-1")
			if err != nil {
				t.Fatal(err)
			}
			_, err = c.Artwork(context.Background(), "3fa85f64-5717-4562-b3fc-2c963f66afa6:aabbccddeeff00112233445566778899")
			if err == nil || strings.Contains(err.Error(), "private") || strings.Contains(err.Error(), "secret") {
				t.Fatalf("expected safe artwork error, got %v", err)
			}
		})
	}
}

func TestArtworkDoesNotFollowRedirects(t *testing.T) {
	var destinationRequests int
	destination := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		destinationRequests++
		w.Header().Set("Content-Type", "image/jpeg")
		_, _ = w.Write([]byte("image"))
	}))
	defer destination.Close()
	origin := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, destination.URL+"/image", http.StatusFound)
	}))
	defer origin.Close()
	c, err := New(origin.URL, "secret", "jellyfin-1")
	if err != nil {
		t.Fatal(err)
	}
	_, err = c.Artwork(context.Background(), "3fa85f64-5717-4562-b3fc-2c963f66afa6:aabbccddeeff00112233445566778899")
	if err == nil || destinationRequests != 0 {
		t.Fatalf("redirect result err=%v destination requests=%d", err, destinationRequests)
	}
}

func TestArtworkRejectsOversizedResponse(t *testing.T) {
	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "image/jpeg")
		_, _ = w.Write(make([]byte, maxArtwork+1))
	}))
	defer ts.Close()
	c, err := New(ts.URL, "secret", "jellyfin-1")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := c.Artwork(context.Background(), "3fa85f64-5717-4562-b3fc-2c963f66afa6:aabbccddeeff00112233445566778899"); err == nil {
		t.Fatal("accepted an oversized image response")
	}
}
