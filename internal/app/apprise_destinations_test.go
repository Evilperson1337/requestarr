package app

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/evilperson1337/requestarr/internal/notifications/apprise"
)

// storedApprise is an Apprise API that keeps one route in memory.
type storedApprise struct {
	config, format string
	empty          bool
	adds           int
	failAdd        int
}

func (a *storedApprise) serve(t *testing.T) *apprise.Client {
	t.Helper()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case strings.HasPrefix(r.URL.Path, "/get/"):
			if a.empty {
				w.WriteHeader(http.StatusNoContent)
				return
			}
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(map[string]string{"format": a.format, "config": a.config})
		case strings.HasPrefix(r.URL.Path, "/add/"):
			a.adds++
			if a.failAdd != 0 {
				w.WriteHeader(a.failAdd)
				return
			}
			var in struct{ Config, Format string }
			body, _ := io.ReadAll(r.Body)
			_ = json.Unmarshal(body, &in)
			a.config, a.format, a.empty = in.Config, in.Format, false
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	t.Cleanup(srv.Close)
	c := apprise.New(srv.URL, "test-key")
	c.HTTP = srv.Client()
	return c
}

type routeSource struct{ client *apprise.Client }

func (r routeSource) appriseClient() *apprise.Client { return r.client }

func destinationService(client *apprise.Client) (appriseSettingsService, *fakeAppriseSettingsStore) {
	store := &fakeAppriseSettingsStore{}
	return appriseSettingsService{store: store, routes: routeSource{client}}, store
}

const canary = "discord://webhook-id-canary/webhook-token-canary"

func TestAddingADestinationKeepsTheRestAndAuditsWithoutTheURL(t *testing.T) {
	up := &storedApprise{config: "# household\nfamily=" + canary + "\n", format: "text"}
	service, store := destinationService(up.serve(t))
	listed, err := service.AppriseDestinations(context.Background())
	if err != nil || !listed.Editable || len(listed.Destinations) != 1 {
		t.Fatalf("%+v, %v", listed, err)
	}
	added, err := service.AddAppriseDestination(context.Background(), "actor-1", listed.Revision, "json://notify.example.test/hook-canary")
	if err != nil {
		t.Fatal(err)
	}
	if up.config != "# household\nfamily="+canary+"\njson://notify.example.test/hook-canary\n" {
		t.Fatalf("stored route: %q", up.config)
	}
	if len(added.Destinations) != 2 || added.Revision == listed.Revision {
		t.Fatalf("%+v", added)
	}
	for _, view := range []any{listed, added, store.audits} {
		if raw, _ := json.Marshal(view); strings.Contains(string(raw), "canary") {
			t.Fatalf("a credential reached browser-visible or audit data: %s", raw)
		}
	}
	if len(store.audits) != 1 || store.audits[0] != "destination:add:actor-1" {
		t.Fatalf("audits: %v", store.audits)
	}
}

func TestRemovingADestinationRemovesOnlyThatLine(t *testing.T) {
	up := &storedApprise{config: "json://a.example.test\n# keep\njson://b.example.test\n", format: "text"}
	service, _ := destinationService(up.serve(t))
	listed, _ := service.AppriseDestinations(context.Background())
	if _, err := service.RemoveAppriseDestination(context.Background(), "actor-1", listed.Revision, listed.Destinations[0].ID); err != nil {
		t.Fatal(err)
	}
	if up.config != "# keep\njson://b.example.test\n" {
		t.Fatalf("stored route: %q", up.config)
	}
}

func TestAStaleRevisionIsAConflictAndSavesNothing(t *testing.T) {
	up := &storedApprise{config: "json://a.example.test\n", format: "text"}
	service, store := destinationService(up.serve(t))
	listed, _ := service.AppriseDestinations(context.Background())
	up.config += "json://added-elsewhere.example.test\n"
	_, err := service.AddAppriseDestination(context.Background(), "actor-1", listed.Revision, "json://mine.example.test")
	if !errors.Is(err, apprise.ErrRouteChanged) || up.adds != 0 || len(store.audits) != 0 {
		t.Fatalf("err=%v saves=%d audits=%v", err, up.adds, store.audits)
	}
}

func TestAnUneditableRouteIsExplainedAndNeverWritten(t *testing.T) {
	up := &storedApprise{config: "urls:\n  - " + canary + "\n", format: "yaml"}
	service, store := destinationService(up.serve(t))
	listed, err := service.AppriseDestinations(context.Background())
	if err != nil || listed.Editable || len(listed.Destinations) != 0 {
		t.Fatalf("%+v, %v", listed, err)
	}
	if _, err := service.AddAppriseDestination(context.Background(), "actor-1", listed.Revision, "json://a.example.test"); !errors.Is(err, apprise.ErrRouteUnsupported) {
		t.Fatalf("add: %v", err)
	}
	if up.adds != 0 || len(store.audits) != 0 {
		t.Fatalf("an unsupported route was written: saves=%d audits=%v", up.adds, store.audits)
	}
}

func TestAnUpstreamFailureOnSaveIsNeverSuccess(t *testing.T) {
	for name, tc := range map[string]struct {
		status int
		want   error
	}{"login rejected": {http.StatusUnauthorized, apprise.ErrRouteAuth}, "server error": {http.StatusInternalServerError, apprise.ErrSaveUncertain}, "refused": {http.StatusBadRequest, apprise.ErrRouteRefused}} {
		t.Run(name, func(t *testing.T) {
			up := &storedApprise{config: "json://a.example.test\n", format: "text", failAdd: tc.status}
			service, _ := destinationService(up.serve(t))
			listed, _ := service.AppriseDestinations(context.Background())
			if _, err := service.AddAppriseDestination(context.Background(), "actor-1", listed.Revision, "json://b.example.test"); !errors.Is(err, tc.want) {
				t.Fatalf("got %v", err)
			}
		})
	}
}

func TestAnEmptyRouteTakesItsFirstDestinationAndANoRouteServiceIsRefused(t *testing.T) {
	up := &storedApprise{empty: true}
	service, _ := destinationService(up.serve(t))
	listed, err := service.AppriseDestinations(context.Background())
	if err != nil || !listed.Editable || len(listed.Destinations) != 0 {
		t.Fatalf("%+v, %v", listed, err)
	}
	if _, err := service.AddAppriseDestination(context.Background(), "actor-1", listed.Revision, "json://first.example.test"); err != nil || up.config != "json://first.example.test\n" {
		t.Fatalf("%v %q", err, up.config)
	}
	off, _ := destinationService(nil)
	if _, err := off.AppriseDestinations(context.Background()); err == nil || !strings.Contains(err.Error(), "not configured") {
		t.Fatalf("got %v", err)
	}
}
