package apprise

import (
	_ "embed"
	"encoding/json"
	"fmt"
	"net/url"
	"sort"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/evilperson1337/requestarr/internal/notifications"
)

// The approved copy and step layout come from the handoff's event-catalog.json,
// copied here so the binary carries the same text the design was approved with.
//
//go:embed event-catalog.json
var eventCatalogJSON []byte

type catalogEntry struct {
	Event        string      `json:"event"`
	Headline     string      `json:"headline"`
	Body         string      `json:"body"`
	ExampleSteps [][2]string `json:"example_steps"`
}

var catalog = mustLoadCatalog()

func mustLoadCatalog() map[notifications.RichKind]catalogEntry {
	var entries []catalogEntry
	if err := json.Unmarshal(eventCatalogJSON, &entries); err != nil {
		panic("apprise timeline catalog is invalid: " + err.Error())
	}
	out := make(map[notifications.RichKind]catalogEntry, len(entries))
	for _, e := range entries {
		out[notifications.RichKind(e.Event)] = e
	}
	return out
}

// Discord and Apprise limits the message must respect.
const (
	maxSynopsisRunes = 250
	maxTitleRunes    = 256
	maxFieldRunes    = 1024
	maxTokenRunes    = 1024
)

// Timeline is one rendered Discord message: the packaged template to use and the
// values to pass to it. Title and Body are Apprise's app_title and app_body.
type Timeline struct {
	Template string
	Title    string
	Body     string
	// Tokens are the custom ":name" values, already plain (Apprise escapes them).
	Tokens map[string]string
}

// BuildTimeline renders the approved Discord message for one snapshot. publicURL
// is the Requestarr base address used for the request link.
func BuildTimeline(ev notifications.RichEvent, publicURL string) (Timeline, error) {
	entry, ok := catalog[ev.Kind]
	if !ok {
		return Timeline{}, fmt.Errorf("no approved Discord form for %q", ev.Kind)
	}
	tv := ev.MediaType == "tv"
	steps := stepsFor(ev, entry)
	poster := httpsURL(ev.PosterURL)
	if ev.Kind == notifications.RichTest {
		// The connection test has no artwork variant.
		poster = ""
	}
	links := linksFor(ev, publicURL)

	// Template names: <event>.s<N>.p<0|1>.l<0|1>.json. Only the values that are
	// really present select a variant, so a missing field is never shown empty.
	posterFlag, linkFlag := 0, 0
	if poster != "" {
		posterFlag = 1
	}
	if links != "" {
		linkFlag = 1
	}
	tl := Timeline{
		Template: fmt.Sprintf("%s.s%d.p%d.l%d.json", ev.Kind, len(steps), posterFlag, linkFlag),
		Title:    titleFor(ev),
		Body:     bodyFor(ev, entry, tv),
		Tokens:   map[string]string{},
	}
	if poster != "" {
		tl.Tokens["poster_url"] = truncate(poster, maxTokenRunes)
	}
	if links != "" {
		tl.Tokens["action_links"] = truncate(links, maxTokenRunes)
	}
	for i, s := range steps {
		n := strconv.Itoa(i + 1)
		tl.Tokens["step"+n+"_label"] = escapeTruncate(s.label, maxFieldRunes)
		tl.Tokens["step"+n+"_value"] = escapeTruncate(s.value, maxFieldRunes)
	}
	return tl, nil
}

type step struct{ label, value string }

// stepsFor returns the milestones the event has truthful data for. Issues do not
// have attributed milestones yet, so they render without a timeline.
func stepsFor(ev notifications.RichEvent, entry catalogEntry) []step {
	if strings.HasPrefix(string(ev.Kind), "issue_") || ev.Kind == notifications.RichTest {
		return nil
	}
	out := make([]step, 0, len(entry.ExampleSteps))
	for _, ex := range entry.ExampleSteps {
		out = append(out, step{label: ex[0], value: resolveStepValue(ex[1], ev)})
	}
	return out
}

// resolveStepValue turns the catalog's placeholder into a real attribution. A
// name that is not recorded is shown as such rather than invented.
func resolveStepValue(placeholder string, ev notifications.RichEvent) string {
	notRecorded := "Not recorded"
	switch placeholder {
	// "subject" is the requester's placeholder in the embedded catalog copy,
	// renamed so role names are spelled only in internal/domain.
	case "subject":
		return orDefault(ev.Requester, notRecorded)
	case "approver":
		if ev.Kind == notifications.RichRequestAutoApproved {
			return "Automatic"
		}
		return orDefault(ev.Approver, notRecorded)
	case "actor":
		return orDefault(ev.Actor, notRecorded)
	case "availability":
		return "Partially ready"
	}
	return placeholder
}

func orDefault(v, fallback string) string {
	if v == "" {
		return fallback
	}
	return v
}

func titleFor(ev notifications.RichEvent) string {
	title := ev.Title
	if ev.Year > 0 {
		title = fmt.Sprintf("%s (%d)", ev.Title, ev.Year)
	}
	return escapeTruncate(title, maxTitleRunes)
}

// bodyFor builds app_body: the italic synopsis, a compact type line, then the
// bold headline and message. Movie wording is adapted for TV.
func bodyFor(ev notifications.RichEvent, entry catalogEntry, tv bool) string {
	var parts []string
	if syn := synopsisText(ev.Synopsis); syn != "" {
		parts = append(parts, "*"+syn+"*")
	}
	if label := mediaLabel(ev); label != "" {
		parts = append(parts, "**"+label+"**")
	}
	headline, message := entry.Headline, entry.Body
	if tv {
		headline = strings.ReplaceAll(headline, "movie night", "watch night")
		message = strings.ReplaceAll(message, "movie night", "watch night")
	}
	parts = append(parts, "**"+escapeMarkdown(headline)+"**\n"+escapeMarkdown(message))
	return strings.Join(parts, "\n\n")
}

func mediaLabel(ev notifications.RichEvent) string {
	label := map[string]string{
		"movie": "🎬 Movie", "tv": "📺 TV", "album": "💿 Album",
		"song": "🎵 Song", "game": "🎮 Game", "audiobook": "🎧 Audiobook",
	}[ev.MediaType]
	if label == "" {
		return ""
	}
	if ev.MediaType == "tv" && len(ev.Seasons) > 0 {
		seasons := append([]int(nil), ev.Seasons...)
		sort.Ints(seasons)
		names := make([]string, 0, len(seasons))
		for _, s := range seasons {
			names = append(names, strconv.Itoa(s))
		}
		label += " · Seasons " + strings.Join(names, ", ")
	}
	return label
}

// synopsisText trims the synopsis to the approved limit at a word boundary and
// escapes it, so provider text cannot change the layout or ping anyone.
func synopsisText(s string) string {
	s = strings.Join(strings.Fields(s), " ")
	if s == "" {
		return ""
	}
	if utf8.RuneCountInString(s) > maxSynopsisRunes {
		runes := []rune(s)[:maxSynopsisRunes]
		cut := string(runes)
		if i := strings.LastIndex(cut, " "); i > 0 {
			cut = cut[:i]
		}
		s = cut + "…"
	}
	return escapeMarkdown(s)
}

// linksFor renders the bottom action row: the Requestarr link and the provider
// page. Absent links are left out; a plain text link is never invented.
func linksFor(ev notifications.RichEvent, publicURL string) string {
	var links []string
	if base := httpsURL(publicURL); base != "" && ev.RequestID != "" {
		links = append(links, "["+"View request"+"]("+base+"/requests)")
	}
	if ext := httpsURL(ev.ExternalURL); ext != "" {
		links = append(links, "["+providerName(ext)+"]("+ext+")")
	}
	return strings.Join(links, " · ")
}

func providerName(rawURL string) string {
	u, err := url.Parse(rawURL)
	if err != nil {
		return "Details"
	}
	switch {
	case strings.HasSuffix(u.Hostname(), "themoviedb.org"):
		return "TMDB"
	case strings.HasSuffix(u.Hostname(), "igdb.com"):
		return "IGDB"
	}
	return "Details"
}

// httpsURL returns the address only when it is an absolute https URL without
// spaces, parentheses or control characters that would break Markdown.
func httpsURL(raw string) string {
	raw = strings.TrimSpace(raw)
	u, err := url.Parse(raw)
	if err != nil || u.Scheme != "https" || u.Host == "" || strings.ContainsAny(raw, " ()<>\"") {
		return ""
	}
	for _, r := range raw {
		if r < 0x20 || r == 0x7f {
			return ""
		}
	}
	return raw
}

// escapeMarkdown escapes Markdown control characters and breaks mentions with a
// zero-width space. Discord also receives allowed_mentions with no parse types.
func escapeMarkdown(s string) string {
	var b strings.Builder
	for _, r := range s {
		switch r {
		case '\\', '*', '_', '~', '`', '|', '[', ']', '>', '#':
			b.WriteByte('\\')
			b.WriteRune(r)
		case '@':
			b.WriteString("@​")
		default:
			b.WriteRune(r)
		}
	}
	return b.String()
}

// escapeTruncate escapes s and cuts the escaped text to max runes. A cut never
// leaves a lone backslash, which would escape the next character in Markdown.
func escapeTruncate(s string, max int) string {
	runes := []rune(escapeMarkdown(s))
	if len(runes) <= max {
		return string(runes)
	}
	runes = runes[:max]
	if runes[len(runes)-1] == '\\' {
		runes = runes[:len(runes)-1]
	}
	return string(runes)
}

func truncate(s string, max int) string {
	if utf8.RuneCountInString(s) <= max {
		return s
	}
	return string([]rune(s)[:max])
}
