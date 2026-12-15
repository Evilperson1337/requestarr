package apprise

import (
	"encoding/json"
	"os"
	"path/filepath"
	"reflect"
	"regexp"
	"sort"
	"strings"
	"testing"

	"github.com/evilperson1337/requestarr/internal/notifications"
)

const packagedTemplates = "../../../deploy/apprise-templates"

var placeholder = regexp.MustCompile(`\{\{(\w+)\}\}`)

// renderTemplate fills a packaged template the way Apprise does for Discord:
// each value is JSON-escaped where it sits inside a string.
func renderTemplate(t *testing.T, name string, tokens map[string]string) map[string]any {
	t.Helper()
	raw, err := os.ReadFile(filepath.Join(packagedTemplates, name))
	if err != nil {
		t.Fatalf("read template %s: %v", name, err)
	}
	out := placeholder.ReplaceAllStringFunc(string(raw), func(m string) string {
		key := placeholder.FindStringSubmatch(m)[1]
		value, ok := tokens[key]
		if !ok {
			t.Fatalf("template %s uses %q, which the message does not provide", name, key)
		}
		quoted, _ := json.Marshal(value)
		return string(quoted[1 : len(quoted)-1])
	})
	var doc map[string]any
	if err := json.Unmarshal([]byte(out), &doc); err != nil {
		t.Fatalf("template %s renders invalid JSON: %v", name, err)
	}
	return doc
}

// The approved fixtures are the contract: packaged template plus tokens must
// produce exactly the expected Discord payload.
func TestPackagedTemplatesRenderEveryFixture(t *testing.T) {
	files, err := filepath.Glob("testdata/fixtures/*.json")
	if err != nil || len(files) != 14 {
		t.Fatalf("want 14 fixtures, got %d (%v)", len(files), err)
	}
	for _, file := range files {
		raw, err := os.ReadFile(file)
		if err != nil {
			t.Fatal(err)
		}
		var fixture struct {
			Template string            `json:"template"`
			Tokens   map[string]string `json:"tokens"`
			Expected map[string]any    `json:"expected"`
		}
		if err := json.Unmarshal(raw, &fixture); err != nil {
			t.Fatalf("%s: %v", file, err)
		}
		got := renderTemplate(t, fixture.Template, fixture.Tokens)
		if !reflect.DeepEqual(got, fixture.Expected) {
			t.Errorf("%s: rendered payload differs from expected", filepath.Base(file))
		}
		embed := got["embeds"].([]any)[0].(map[string]any)
		if n := len([]rune(embed["title"].(string))); n > 256 {
			t.Errorf("%s: title is %d runes, limit 256", filepath.Base(file), n)
		}
	}
}

// Every packaged template must be a single embed that cannot ping anyone and
// may only reference placeholders the message supplies.
func TestEveryPackagedTemplateIsSafeAndKnown(t *testing.T) {
	allowed := map[string]bool{"app_title": true, "app_body": true, "poster_url": true, "action_links": true}
	for i := 1; i <= 3; i++ {
		allowed[fmtStep(i, "label")] = true
		allowed[fmtStep(i, "value")] = true
	}
	files, _ := filepath.Glob(filepath.Join(packagedTemplates, "*.json"))
	if len(files) != 210 {
		t.Fatalf("want 210 packaged templates, got %d", len(files))
	}
	for _, file := range files {
		raw, _ := os.ReadFile(file)
		var doc struct {
			AllowedMentions map[string][]string `json:"allowed_mentions"`
			Embeds          []json.RawMessage   `json:"embeds"`
		}
		if err := json.Unmarshal(raw, &doc); err != nil {
			t.Fatalf("%s: %v", filepath.Base(file), err)
		}
		if len(doc.Embeds) != 1 || len(doc.AllowedMentions["parse"]) != 0 {
			t.Errorf("%s: must be one embed with no mention parsing", filepath.Base(file))
		}
		for _, m := range placeholder.FindAllStringSubmatch(string(raw), -1) {
			if !allowed[m[1]] {
				t.Errorf("%s: unknown placeholder %q", filepath.Base(file), m[1])
			}
		}
	}
}

// Every variant the formatter can select must exist in the package.
func TestEveryFormatterVariantExists(t *testing.T) {
	for kind, entry := range catalog {
		n := len(entry.ExampleSteps)
		if strings.HasPrefix(string(kind), "issue_") || kind == notifications.RichTest {
			n = 0
		}
		maxPoster := 1
		if kind == notifications.RichTest {
			maxPoster = 0
		}
		for p := 0; p <= maxPoster; p++ {
			for l := 0; l <= 1; l++ {
				name := filepathFor(string(kind), n, p, l)
				if _, err := os.Stat(filepath.Join(packagedTemplates, name)); err != nil {
					t.Errorf("missing packaged template %s", name)
				}
			}
		}
	}
}

func filepathFor(kind string, n, p, l int) string {
	return kind + ".s" + string(rune('0'+n)) + ".p" + string(rune('0'+p)) + ".l" + string(rune('0'+l)) + ".json"
}

func fmtStep(i int, field string) string {
	return "step" + string(rune('0'+i)) + "_" + field
}

func approvedMovie() notifications.RichEvent {
	return notifications.RichEvent{
		Kind: notifications.RichRequestApproved, Title: "Dune: Part Two", Year: 2024, MediaType: "movie",
		Synopsis:  "Paul joins the Fremen while confronting a choice that could determine the fate of the universe.",
		PosterURL: "https://image.example.com/poster.jpg", ExternalURL: "https://www.themoviedb.org/movie/693134",
		RequestID: "req-1", Requester: "Josh", Actor: "Administrator", Approver: "Administrator",
	}
}

func TestBuildTimelineSelectsVariantAndTokensForApprovedMovie(t *testing.T) {
	tl, err := BuildTimeline(approvedMovie(), "https://requestarr.example.com")
	if err != nil {
		t.Fatal(err)
	}
	if tl.Template != "request_approved.s3.p1.l1.json" {
		t.Fatalf("template = %s", tl.Template)
	}
	if tl.Title != "Dune: Part Two (2024)" {
		t.Fatalf("title = %q", tl.Title)
	}
	if !strings.HasPrefix(tl.Body, "*Paul joins the Fremen") || !strings.Contains(tl.Body, "**🎬 Movie**") {
		t.Fatalf("body = %q", tl.Body)
	}
	if !strings.Contains(tl.Body, "One step closer to movie night") {
		t.Fatalf("movie wording lost: %q", tl.Body)
	}
	if tl.Tokens["poster_url"] != "https://image.example.com/poster.jpg" {
		t.Fatalf("poster = %q", tl.Tokens["poster_url"])
	}
	want := "[View request](https://requestarr.example.com/requests) · [TMDB](https://www.themoviedb.org/movie/693134)"
	if tl.Tokens["action_links"] != want {
		t.Fatalf("links = %q", tl.Tokens["action_links"])
	}
	if tl.Tokens["step2_value"] != "Administrator" || tl.Tokens["step1_value"] != "Josh" {
		t.Fatalf("steps = %v", tl.Tokens)
	}
}

func TestBuildTimelineOmitsAbsentDataInsteadOfInventingIt(t *testing.T) {
	ev := approvedMovie()
	ev.Synopsis, ev.PosterURL, ev.ExternalURL, ev.RequestID, ev.Requester, ev.Approver, ev.Year = "", "", "", "", "", "", 0
	tl, err := BuildTimeline(ev, "")
	if err != nil {
		t.Fatal(err)
	}
	if tl.Template != "request_approved.s3.p0.l0.json" {
		t.Fatalf("template = %s", tl.Template)
	}
	if _, ok := tl.Tokens["poster_url"]; ok {
		t.Fatal("an absent poster must not be a token")
	}
	if _, ok := tl.Tokens["action_links"]; ok {
		t.Fatal("absent links must not be a token")
	}
	if tl.Title != "Dune: Part Two" {
		t.Fatalf("title = %q", tl.Title)
	}
	if tl.Tokens["step1_value"] != "Not recorded" || tl.Tokens["step2_value"] != "Not recorded" {
		t.Fatalf("missing attribution must say so: %v", tl.Tokens)
	}
	if !strings.HasPrefix(tl.Body, "**🎬 Movie**") {
		t.Fatalf("with no synopsis the body must start at the type line: %q", tl.Body)
	}
}

func TestBuildTimelineAdaptsTVWordingAndSeasons(t *testing.T) {
	ev := approvedMovie()
	ev.Kind, ev.MediaType, ev.Seasons = notifications.RichRequestApproved, "tv", []int{3, 1}
	tl, err := BuildTimeline(ev, "")
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(tl.Body, "watch night") || strings.Contains(tl.Body, "movie night") {
		t.Fatalf("TV wording not adapted: %q", tl.Body)
	}
	if !strings.Contains(tl.Body, "📺 TV · Seasons 1, 3") {
		t.Fatalf("seasons missing or unsorted: %q", tl.Body)
	}
}

func TestBuildTimelineEscapesMarkdownAndMentions(t *testing.T) {
	ev := approvedMovie()
	ev.Requester = "@everyone *bold* [x](y)"
	ev.Synopsis = "Ping @here and `code` with ||spoiler||"
	tl, err := BuildTimeline(ev, "")
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(tl.Tokens["step1_value"], "@everyone") {
		t.Fatalf("mention not broken: %q", tl.Tokens["step1_value"])
	}
	if !strings.Contains(tl.Tokens["step1_value"], `\*bold\*`) {
		t.Fatalf("markdown not escaped: %q", tl.Tokens["step1_value"])
	}
	if strings.Contains(tl.Body, "`code`") || strings.Contains(tl.Body, "||spoiler||") {
		t.Fatalf("synopsis markdown not escaped: %q", tl.Body)
	}
}

func TestSynopsisIsTrimmedAtAWordBoundary(t *testing.T) {
	long := strings.Repeat("word ", 80)
	got := synopsisText(long)
	plain := strings.TrimSuffix(got, "…")
	if n := len([]rune(plain)); n > maxSynopsisRunes {
		t.Fatalf("synopsis %d runes, limit %d", n, maxSynopsisRunes)
	}
	if !strings.HasSuffix(got, "word…") {
		t.Fatalf("synopsis not cut at a word boundary: %q", got)
	}
}

func TestIssueEventsRenderWithoutATimelineOrLibraryName(t *testing.T) {
	ev := notifications.RichEvent{Kind: notifications.RichIssueResolved, Title: "Dune", Actor: "Admin"}
	tl, err := BuildTimeline(ev, "https://requestarr.example.com")
	if err != nil {
		t.Fatal(err)
	}
	if tl.Template != "issue_resolved.s0.p0.l0.json" || len(tl.Tokens) != 0 {
		t.Fatalf("issue timeline = %s %v", tl.Template, tl.Tokens)
	}
	if strings.Contains(tl.Body, "Library") || strings.Contains(tl.Body, "Jellyfin") {
		t.Fatalf("issue body leaks a library name: %q", tl.Body)
	}
}

func TestBuildTimelineRejectsUnknownKind(t *testing.T) {
	if _, err := BuildTimeline(notifications.RichEvent{Kind: "bogus"}, ""); err == nil {
		t.Fatal("an unknown kind must be refused")
	}
}

func TestHTTPSURLRejectsUnsafeLinks(t *testing.T) {
	for _, bad := range []string{"http://insecure.example.com", "javascript:alert(1)", "https://x.example.com/a)b", "https://x.example.com/a b", ""} {
		if got := httpsURL(bad); got != "" {
			t.Errorf("httpsURL(%q) = %q, want rejected", bad, got)
		}
	}
	if got := httpsURL("https://image.example.com/p.jpg"); got == "" {
		t.Fatal("a plain https URL must be accepted")
	}
}

func TestEscapedTruncationNeverLeavesALoneBackslash(t *testing.T) {
	got := escapeTruncate(strings.Repeat("*", 300), 256)
	if strings.HasSuffix(got, `\`) {
		t.Fatal("truncation left a lone backslash")
	}
	if n := len([]rune(got)); n > 256 {
		t.Fatalf("%d runes after truncation", n)
	}
}

func TestEveryCatalogEventHasAFormatterPath(t *testing.T) {
	var kinds []string
	for kind := range catalog {
		kinds = append(kinds, string(kind))
	}
	sort.Strings(kinds)
	if len(kinds) != 14 {
		t.Fatalf("catalog has %d events, want 14: %v", len(kinds), kinds)
	}
	for _, kind := range kinds {
		if _, err := BuildTimeline(notifications.RichEvent{Kind: notifications.RichKind(kind), Title: "T"}, ""); err != nil {
			t.Errorf("%s: %v", kind, err)
		}
	}
}
