package apprise

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync"
	"testing"

	"github.com/evilperson1337/requestarr/internal/notifications"
)

// fakeApprise plays the Apprise API: it serves a saved route and records every
// notify call, so tests check the real outgoing requests.
type fakeApprise struct {
	mu         sync.Mutex
	route      string
	routeCode  int
	calls      []recordedCall
	notifyCode int
}

type recordedCall struct {
	path    string
	header  string
	payload map[string]any
}

func (f *fakeApprise) handler(t *testing.T) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		f.mu.Lock()
		defer f.mu.Unlock()
		if r.Method == http.MethodGet || strings.HasPrefix(r.URL.Path, "/get/") {
			if f.routeCode != 0 && f.routeCode != http.StatusOK {
				w.WriteHeader(f.routeCode)
				return
			}
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(map[string]string{"format": "text", "config": f.route})
			return
		}
		body, _ := io.ReadAll(r.Body)
		var payload map[string]any
		if err := json.Unmarshal(body, &payload); err != nil {
			t.Errorf("notify body is not JSON: %v", err)
		}
		f.calls = append(f.calls, recordedCall{path: r.URL.Path, header: r.Header.Get(configKeyHeader), payload: payload})
		if f.notifyCode != 0 {
			w.WriteHeader(f.notifyCode)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	}
}

func newRichClient(t *testing.T, fake *fakeApprise) *Client {
	t.Helper()
	srv := httptest.NewServer(fake.handler(t))
	t.Cleanup(srv.Close)
	c := New(srv.URL, "key")
	c.HTTP = srv.Client()
	c.RichTemplateDir = "/templates/requestarr"
	c.PublicURL = "https://requestarr.example.com"
	c.Rich = notifications.RichSettings{Enabled: true}
	return c
}

// discordParams reads the template and tokens a Discord URL carries.
func discordParams(t *testing.T, raw string) (base string, params map[string]string) {
	t.Helper()
	_, rest, ok := strings.Cut(raw, "discord://")
	if !ok {
		t.Fatalf("not a discord URL: %q", raw)
	}
	base, query, _ := strings.Cut(rest, "?")
	params = map[string]string{}
	for _, part := range strings.Split(query, "&") {
		if part == "" {
			continue
		}
		k, v, _ := strings.Cut(part, "=")
		dv, err := url.QueryUnescape(v)
		if err != nil {
			t.Fatalf("parameter %q does not decode: %v", part, err)
		}
		params[k] = dv
	}
	return "discord://" + base, params
}

func approvedRich() *notifications.RichEvent {
	ev := approvedMovie()
	return &ev
}

func TestRichSendPostsDiscordTemplateStatelesslyAndKeepsOtherDestinations(t *testing.T) {
	fake := &fakeApprise{route: "discord://111/tok/?thread=77\nops=json://127.0.0.1:9/hook\n"}
	c := newRichClient(t, fake)
	msg := notifications.Message{Title: "Dune", Body: "plain body", Rich: approvedRich()}
	if err := c.Send(context.Background(), msg); err != nil {
		t.Fatal(err)
	}
	if len(fake.calls) != 2 {
		t.Fatalf("want two stateless notify calls, got %d", len(fake.calls))
	}
	for _, call := range fake.calls {
		if call.path != "/notify" {
			t.Fatalf("rich send used %q, want the stateless /notify", call.path)
		}
		if call.header != "key" {
			t.Fatalf("scope header = %q", call.header)
		}
	}

	// Non-Discord destinations get the plain title and body.
	other := fake.calls[0].payload
	if urls := other["urls"].([]any); len(urls) != 1 || urls[0] != "ops=json://127.0.0.1:9/hook" {
		t.Fatalf("plain urls = %v", urls)
	}
	if other["title"] != "Dune" || other["body"] != "plain body" {
		t.Fatalf("plain payload = %v", other)
	}

	// The Discord destination carries the approved title, body and template.
	discord := fake.calls[1].payload
	tl, err := BuildTimeline(*approvedRich(), c.PublicURL)
	if err != nil {
		t.Fatal(err)
	}
	if discord["title"] != tl.Title || discord["body"] != tl.Body {
		t.Fatalf("rich title/body = %v / %v", discord["title"], discord["body"])
	}
	urls := discord["urls"].([]any)
	if len(urls) != 1 {
		t.Fatalf("discord urls = %v", urls)
	}
	base, params := discordParams(t, urls[0].(string))
	if base != "discord://111/tok/" || params["thread"] != "77" {
		t.Fatalf("base=%q params=%v: routing and thread must survive", base, params)
	}
	wantTemplate := "/templates/requestarr/request_approved.s3.p1.l1.json"
	if params["template"] != wantTemplate {
		t.Fatalf("template = %q, want %q", params["template"], wantTemplate)
	}
	if params[":step2_value"] != "Administrator" || params[":poster_url"] != "https://image.example.com/poster.jpg" {
		t.Fatalf("tokens = %v", params)
	}
	if _, ok := params[":app_title"]; ok {
		t.Fatal("app_title comes from the title, it must not be sent as a token")
	}
}

func TestRichSendKeepsTaggedDiscordDestinationPrefix(t *testing.T) {
	fake := &fakeApprise{route: "alerts=discord://222/tok2/\n"}
	c := newRichClient(t, fake)
	if err := c.Send(context.Background(), notifications.Message{Title: "t", Body: "b", Rich: approvedRich()}); err != nil {
		t.Fatal(err)
	}
	urls := fake.calls[0].payload["urls"].([]any)
	if !strings.HasPrefix(urls[0].(string), "alerts=discord://222/tok2/?") {
		t.Fatalf("tag prefix lost: %v", urls[0])
	}
}

func TestRichDiscordURLReplacesOnlyOwnedParameters(t *testing.T) {
	tl := Timeline{Template: "request_approved.s3.p0.l0.json", Tokens: map[string]string{"step1_value": "New"}}
	got, ok := richDiscordURL("", "discord://a/b/?template=/old&:step1_value=old&thread=1", "/templates/r", tl)
	if !ok {
		t.Fatal("expected a rewritten URL")
	}
	_, params := discordParams(t, got)
	if params["thread"] != "1" || params[":step1_value"] != "New" || params["template"] != "/templates/r/request_approved.s3.p0.l0.json" {
		t.Fatalf("parameters = %v", params)
	}
	if strings.Count(got, "template=") != 1 {
		t.Fatalf("template parameter duplicated: %s", got)
	}
}

func TestRichSendFallsBackToPlainWhenTheRouteCannotBeRead(t *testing.T) {
	fake := &fakeApprise{route: "discord://111/tok/\n", routeCode: http.StatusInternalServerError}
	c := newRichClient(t, fake)
	if err := c.Send(context.Background(), notifications.Message{Title: "Plain", Body: "body", Rich: approvedRich()}); err != nil {
		t.Fatal(err)
	}
	if len(fake.calls) != 1 || fake.calls[0].path != "/notify/key" {
		t.Fatalf("expected one plain send through the stored route, got %+v", fake.calls)
	}
	if fake.calls[0].payload["title"] != "Plain" {
		t.Fatalf("plain send must use the plain title, got %v", fake.calls[0].payload)
	}
}

func TestRichSendWithoutADiscordDestinationUsesThePlainRoute(t *testing.T) {
	fake := &fakeApprise{route: "json://127.0.0.1:9/hook\n"}
	c := newRichClient(t, fake)
	if err := c.Send(context.Background(), notifications.Message{Title: "Plain", Body: "body", Rich: approvedRich()}); err != nil {
		t.Fatal(err)
	}
	if len(fake.calls) != 1 || fake.calls[0].path != "/notify/key" {
		t.Fatalf("expected the stored route, got %+v", fake.calls)
	}
}

func TestRichSendRejectedDiscordIsReportedAsRejected(t *testing.T) {
	fake := &fakeApprise{route: "discord://111/tok/\n", notifyCode: http.StatusBadRequest}
	c := newRichClient(t, fake)
	err := c.Send(context.Background(), notifications.Message{Title: "t", Body: "b", Rich: approvedRich()})
	if !errors.Is(err, ErrDeliveryRejected) {
		t.Fatalf("err = %v, want a rejected delivery", err)
	}
}

func TestRichSendServerErrorIsUncertainAndNotRetriedHere(t *testing.T) {
	fake := &fakeApprise{route: "discord://111/tok/\n", notifyCode: http.StatusInternalServerError}
	c := newRichClient(t, fake)
	err := c.Send(context.Background(), notifications.Message{Title: "t", Body: "b", Rich: approvedRich()})
	if !errors.Is(err, ErrDeliveryUncertain) {
		t.Fatalf("err = %v, want an uncertain delivery", err)
	}
	if len(fake.calls) != 1 {
		t.Fatalf("a failed send must not be re-sent here: %d calls", len(fake.calls))
	}
}

func TestRichSendIsOffWithoutATemplateDirectory(t *testing.T) {
	fake := &fakeApprise{route: "discord://111/tok/\n"}
	c := newRichClient(t, fake)
	c.RichTemplateDir = ""
	if err := c.Send(context.Background(), notifications.Message{Title: "Plain", Body: "body", Rich: approvedRich()}); err != nil {
		t.Fatal(err)
	}
	if len(fake.calls) != 1 || fake.calls[0].path != "/notify/key" {
		t.Fatalf("rich mode must be off without a template directory: %+v", fake.calls)
	}
}

func TestDisabledEventIsNotSentAndReportedDone(t *testing.T) {
	fake := &fakeApprise{route: "discord://111/tok/\nops=json://127.0.0.1:9/hook\n"}
	c := newRichClient(t, fake)
	c.Rich = notifications.RichSettings{Enabled: true, DisabledEvents: []notifications.RichKind{notifications.RichRequestApproved}}
	if err := c.Send(context.Background(), notifications.Message{Title: "t", Body: "b", Rich: approvedRich()}); err != nil {
		t.Fatalf("a switched-off event must report done, got %v", err)
	}
	if len(fake.calls) != 0 {
		t.Fatalf("a switched-off event reached a destination: %+v", fake.calls)
	}
}

func TestRichOffUsesThePlainRouteEvenWithTemplates(t *testing.T) {
	fake := &fakeApprise{route: "discord://111/tok/\n"}
	c := newRichClient(t, fake)
	c.Rich = notifications.RichSettings{Enabled: false}
	if err := c.Send(context.Background(), notifications.Message{Title: "Plain", Body: "body", Rich: approvedRich()}); err != nil {
		t.Fatal(err)
	}
	if len(fake.calls) != 1 || fake.calls[0].path != "/notify/key" {
		t.Fatalf("rich off must use the stored route: %+v", fake.calls)
	}
}
