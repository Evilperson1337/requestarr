package apprise

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"sync/atomic"
	"testing"

	"github.com/evilperson1337/requestarr/internal/config"
	"github.com/evilperson1337/requestarr/internal/notifications"
)

func TestSendClassifiesTestDeliveryOutcomes(t *testing.T) {
	for _, tc := range []struct {
		name   string
		status int
		want   error
	}{
		{"accepted", http.StatusOK, nil},
		{"authentication rejected", http.StatusUnauthorized, ErrDeliveryRejected},
		{"partial delivery", http.StatusFailedDependency, ErrDeliveryUncertain},
		{"upstream failure", http.StatusInternalServerError, ErrDeliveryUncertain},
	} {
		t.Run(tc.name, func(t *testing.T) {
			var calls atomic.Int32
			srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { calls.Add(1); w.WriteHeader(tc.status) }))
			defer srv.Close()
			client := New(srv.URL, "test-key")
			client.HTTP = srv.Client()
			err := client.Send(context.Background(), notifications.Message{Title: "Test", Body: "Test"})
			if tc.want == nil && err != nil || tc.want != nil && !errors.Is(err, tc.want) {
				t.Fatalf("unexpected outcome: %v", err)
			}
			if calls.Load() != 1 {
				t.Fatalf("sent %d requests, want one", calls.Load())
			}
		})
	}
}

func TestSendPostsJSONToConfiguredGlobalKey(t *testing.T) {
	var path, userAgent string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		path = r.URL.Path
		userAgent = r.UserAgent()
		w.WriteHeader(http.StatusNoContent)
	}))
	defer srv.Close()
	c := New(srv.URL, "key")
	c.HTTP = srv.Client()
	if err := c.Send(context.Background(), notifications.Message{Title: "Available", Body: "Ready"}); err != nil {
		t.Fatal(err)
	}
	if path != "/notify/key" || userAgent == "" {
		t.Fatalf("path=%q user-agent=%q", path, userAgent)
	}
}

func TestSendAuthenticatesWhenCredentialsAreConfigured(t *testing.T) {
	var received bool
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		username, password, ok := r.BasicAuth()
		received = ok && username == "operator" && password == "password"
		w.WriteHeader(http.StatusNoContent)
	}))
	defer srv.Close()
	c := New(srv.URL, "key")
	c.Username, c.Password = "operator", "password"
	if err := c.Send(context.Background(), notifications.Message{Title: "Available"}); err != nil {
		t.Fatal(err)
	}
	if !received {
		t.Fatal("expected the configured HTTP Basic credentials")
	}
}

func TestSendRejectsUnsafeServiceURL(t *testing.T) {
	c := New("http://example.org", "key")
	c.HTTP = http.DefaultClient
	if err := c.Send(context.Background(), notifications.Message{Title: "Available"}); err == nil {
		t.Fatal("expected unsafe URL rejection")
	}
}

func TestSendDoesNotFollowRedirectContainingConfigKey(t *testing.T) {
	var destinationHits atomic.Int32
	destination := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		destinationHits.Add(1)
	}))
	defer destination.Close()

	source := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, destination.URL+"/leaked", http.StatusFound)
	}))
	defer source.Close()

	client := New(source.URL, "secret-config-key")
	err := client.Send(context.Background(), notifications.Message{Title: "t", Body: "b"})
	if err == nil {
		t.Fatal("expected redirect response to be rejected")
	}
	if got := destinationHits.Load(); got != 0 {
		t.Fatalf("redirect destination received %d requests", got)
	}
}

func TestSendRejectsMetadataAndLinkLocalAddresses(t *testing.T) {
	for _, address := range []string{"http://169.254.169.254", "http://[fe80::1]"} {
		t.Run(address, func(t *testing.T) {
			c := New(address, "key")
			if err := c.Send(context.Background(), notifications.Message{Title: "test"}); err == nil {
				t.Fatal("link-local destination must be rejected at the dial boundary")
			}
		})
	}
}

func TestHTTPClientRejectsUnsafeDNSAnswers(t *testing.T) {
	for _, tc := range []struct{ base, answer string }{
		{"http://apprise.lan:8000", "8.8.8.8"},
		{"http://apprise.lan:8000", "169.254.169.254"},
		{"https://public.example:8000", "127.0.0.1"},
	} {
		t.Run(tc.base+"/"+tc.answer, func(t *testing.T) {
			calls := 0
			client := newHTTPClient(tc.base, config.PrivateHosts{}, func(context.Context, string, string) ([]netip.Addr, error) {
				calls++
				return []netip.Addr{netip.MustParseAddr(tc.answer)}, nil
			})
			req, _ := http.NewRequestWithContext(context.Background(), http.MethodGet, tc.base+"/status", nil)
			if _, err := client.Do(req); err == nil || calls != 1 {
				t.Fatalf("unsafe DNS result must be rejected: calls=%d err=%v", calls, err)
			}
		})
	}
}

func TestSendTreatsADroppedConnectionAsUncertain(t *testing.T) {
	var calls atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		calls.Add(1)
		conn, _, err := w.(http.Hijacker).Hijack()
		if err != nil {
			t.Error(err)
			return
		}
		conn.Close()
	}))
	defer srv.Close()
	client := New(srv.URL, "test-key")
	client.HTTP = srv.Client()
	err := client.Send(context.Background(), notifications.Message{Title: "Test", Body: "Test"})
	if !errors.Is(err, ErrDeliveryUncertain) || errors.Is(err, ErrDeliveryRejected) {
		t.Fatalf("a dropped connection must be uncertain, got %v", err)
	}
	if calls.Load() != 1 {
		t.Fatalf("sent %d requests, want one with no retry", calls.Load())
	}
}
