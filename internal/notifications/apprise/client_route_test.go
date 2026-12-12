package apprise

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
)

// fakeAppriseAPI imitates the stored-configuration endpoints of Apprise API.
type fakeAppriseAPI struct {
	mu          sync.Mutex
	config      *string
	format      string
	user, pass  string
	getStatus   int
	addStatus   int
	refuseEmpty bool
	dropOnSave  func(string) string
	adds        []string
	gets        int
}

func (f *fakeAppriseAPI) handler() http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		f.mu.Lock()
		defer f.mu.Unlock()
		if f.user != "" {
			if u, p, ok := r.BasicAuth(); !ok || u != f.user || p != f.pass {
				w.WriteHeader(http.StatusUnauthorized)
				return
			}
		}
		switch {
		case strings.HasPrefix(r.URL.Path, "/get/test-key"):
			f.gets++
			if f.getStatus != 0 {
				w.WriteHeader(f.getStatus)
				return
			}
			if f.config == nil {
				w.WriteHeader(http.StatusNoContent)
				return
			}
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(map[string]string{"format": f.format, "config": *f.config})
		case strings.HasPrefix(r.URL.Path, "/add/test-key"):
			var in struct{ Config, Format string }
			body, _ := io.ReadAll(r.Body)
			_ = json.Unmarshal(body, &in)
			f.adds = append(f.adds, in.Config)
			if f.addStatus != 0 {
				w.WriteHeader(f.addStatus)
				return
			}
			if f.refuseEmpty && strings.TrimSpace(in.Config) == "" {
				w.WriteHeader(http.StatusBadRequest)
				return
			}
			stored := in.Config
			if f.dropOnSave != nil {
				stored = f.dropOnSave(stored)
			}
			f.config, f.format = &stored, in.Format
			w.WriteHeader(http.StatusOK)
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	})
}

func newRouteClient(t *testing.T, f *fakeAppriseAPI) *Client {
	t.Helper()
	srv := httptest.NewServer(f.handler())
	t.Cleanup(srv.Close)
	c := New(srv.URL, "test-key")
	c.HTTP = srv.Client()
	return c
}

func text(s string) *string { return &s }

func TestRouteRoundTripKeepsEverythingElse(t *testing.T) {
	original := "# household\r\nfamily=discord://id/token\r\n"
	f := &fakeAppriseAPI{config: text(original), format: "text"}
	c := newRouteClient(t, f)
	before, err := c.GetRoute(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	after, err := before.WithDestination("json://notify.example.test/hook")
	if err != nil {
		t.Fatal(err)
	}
	if err := c.PutRoute(context.Background(), before, after); err != nil {
		t.Fatal(err)
	}
	if *f.config != original+"json://notify.example.test/hook\r\n" {
		t.Fatalf("stored %q", *f.config)
	}
}

func TestAnUnsavedKeyIsAnEmptyTextRoute(t *testing.T) {
	route, err := newRouteClient(t, &fakeAppriseAPI{}).GetRoute(context.Background())
	if err != nil || route.Config != "" || route.Format != "text" || !route.Editable() {
		t.Fatalf("got %+v, %v", route, err)
	}
}

func TestAYAMLRouteIsReadButNeverEditable(t *testing.T) {
	route, err := newRouteClient(t, &fakeAppriseAPI{config: text("urls:\n  - json://x.example.test\n"), format: "yaml"}).GetRoute(context.Background())
	if err != nil || route.Format != "yaml" || route.Editable() {
		t.Fatalf("got %+v, %v", route, err)
	}
}

func TestRouteRequestsSendTheAPILoginAndAuthFailuresAreNotSuccess(t *testing.T) {
	f := &fakeAppriseAPI{config: text("json://a.example.test\n"), format: "text", user: "operator", pass: "pw"}
	c := newRouteClient(t, f)
	if _, err := c.GetRoute(context.Background()); !errors.Is(err, ErrRouteAuth) {
		t.Fatalf("without a login: %v", err)
	}
	c.Username, c.Password = "operator", "pw"
	if _, err := c.GetRoute(context.Background()); err != nil {
		t.Fatalf("with the login: %v", err)
	}
	c.Password = "wrong"
	route := Route{Format: "text", Config: "json://a.example.test\n"}
	if err := c.PutRoute(context.Background(), route, route); !errors.Is(err, ErrRouteAuth) || len(f.adds) != 0 {
		t.Fatalf("a rejected login must not save: %v, %d saves", err, len(f.adds))
	}
}

func TestReadFailuresAreNamed(t *testing.T) {
	for name, tc := range map[string]struct {
		status int
		want   error
	}{"outage": {http.StatusBadGateway, ErrRouteUnavailable}, "no stored configuration": {http.StatusMethodNotAllowed, ErrRouteNotStored}} {
		t.Run(name, func(t *testing.T) {
			_, err := newRouteClient(t, &fakeAppriseAPI{getStatus: tc.status}).GetRoute(context.Background())
			if !errors.Is(err, tc.want) {
				t.Fatalf("got %v", err)
			}
		})
	}
}

func TestASaveThatMayHaveAppliedIsNeverReportedAsDone(t *testing.T) {
	f := &fakeAppriseAPI{config: text("json://a.example.test\n"), format: "text", addStatus: http.StatusInternalServerError}
	c := newRouteClient(t, f)
	before := Route{Format: "text", Config: "json://a.example.test\n"}
	after, _ := before.WithDestination("json://b.example.test")
	if err := c.PutRoute(context.Background(), before, after); !errors.Is(err, ErrSaveUncertain) {
		t.Fatalf("got %v", err)
	}
}

func TestARefusedSaveChangesNothing(t *testing.T) {
	f := &fakeAppriseAPI{config: text("json://a.example.test\n"), format: "text", refuseEmpty: true}
	c := newRouteClient(t, f)
	before := Route{Format: "text", Config: "json://a.example.test\n"}
	empty, _ := before.WithoutDestination(mustID(t, before))
	if err := c.PutRoute(context.Background(), before, empty); !errors.Is(err, ErrRouteRefused) {
		t.Fatalf("got %v", err)
	}
	if *f.config != before.Config {
		t.Fatalf("a refused save changed the route to %q", *f.config)
	}
}

func TestAnApriseThatSilentlyKeepsSomethingElseIsCaughtAndRestored(t *testing.T) {
	before := Route{Format: "text", Config: "json://a.example.test\n"}
	f := &fakeAppriseAPI{config: text(before.Config), format: "text"}
	saves := 0
	// Apprise 1.5 can drop a URL it cannot load and still answer success. The
	// first save loses the new line; the restore is stored as sent.
	f.dropOnSave = func(sent string) string {
		saves++
		if saves == 1 {
			return before.Config
		}
		return sent
	}
	c := newRouteClient(t, f)
	after, _ := before.WithDestination("bad://dropped.example.test")
	if err := c.PutRoute(context.Background(), before, after); !errors.Is(err, ErrSaveNotVerified) {
		t.Fatalf("got %v", err)
	}
	if *f.config != before.Config || saves != 2 {
		t.Fatalf("the original route was not restored: %q after %d saves", *f.config, saves)
	}
}

func mustID(t *testing.T, r Route) string {
	t.Helper()
	d, err := r.Destinations()
	if err != nil || len(d) == 0 {
		t.Fatal("no destination", err)
	}
	return d[0].ID
}
