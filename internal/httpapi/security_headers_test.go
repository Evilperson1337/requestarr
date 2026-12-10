package httpapi

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/evilperson1337/requestarr/internal/buildinfo"
)

// Every response carries the content security policy, and the policy keeps
// scripts, connections and framing to this origin.
func TestResponsesCarryTheContentSecurityPolicy(t *testing.T) {
	h, _ := newRouter(testLogger(), buildinfo.Info{}, fakeReadiness{}, nil, nil, nil)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/healthz", nil))
	policy := rec.Header().Get("Content-Security-Policy")
	for _, want := range []string{"default-src 'self'", "script-src 'self';", "connect-src 'self'", "object-src 'none'", "frame-ancestors 'none'", "https://image.tmdb.org", "https://coverartarchive.org"} {
		if !strings.Contains(policy, want) {
			t.Errorf("policy %q lacks %q", policy, want)
		}
	}
	if strings.Contains(policy, "unsafe-eval") || strings.Contains(policy, "script-src 'self' 'unsafe-inline'") {
		t.Errorf("policy allows inline or evaluated script: %q", policy)
	}
}
