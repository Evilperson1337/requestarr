package apprise

import (
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"regexp"
	"strconv"
	"strings"
	"unicode"
)

// A route is the configuration Apprise API stores under one key. Requestarr
// edits only routes in Apprise's plain-text format, one destination per line,
// and writes every other line back exactly as it found it. A route in any other
// shape is left alone and explained.

const maxDestinationLength = 2048

var (
	// ErrRouteUnsupported means the stored route is not in a shape that can be
	// edited without losing information.
	ErrRouteUnsupported = errors.New("Apprise route cannot be edited safely")
	// ErrRouteChanged means the route is not the one the caller loaded.
	ErrRouteChanged = errors.New("Apprise route changed since it was loaded")
	// ErrInvalidDestination means the text is not one Apprise service URL.
	ErrInvalidDestination = errors.New("invalid Apprise destination")
	// ErrDestinationExists means the route already has this destination.
	ErrDestinationExists = errors.New("Apprise destination already exists")
	// ErrDestinationNotFound means no destination has the given ID.
	ErrDestinationNotFound = errors.New("Apprise destination not found")
)

var (
	// A destination line is an optional "tag, tag=" prefix and a service URL.
	destinationLine = regexp.MustCompile(`^(?:([A-Za-z0-9_\-., ]+)=)?([A-Za-z][A-Za-z0-9+.\-]*)://\S+$`)
	serviceURL      = regexp.MustCompile(`^[A-Za-z][A-Za-z0-9+.\-]*://\S+$`)
)

// Destination is what a person may see of one destination. A service URL can
// hold a token, a password or a webhook secret anywhere after the scheme, so
// only the scheme and the tags are shown.
type Destination struct {
	ID       string   `json:"id"`
	Scheme   string   `json:"scheme"`
	Tags     []string `json:"tags"`
	Position int      `json:"position"`
}

// Route is the stored configuration text and the format Apprise holds it in.
type Route struct {
	Format string
	Config string
}

type routeLine struct {
	raw         string
	destination bool
	scheme      string
	tags        []string
	id          string
}

// Revision identifies the exact stored text, so a change made elsewhere is seen
// as a different revision. It is a hash, never the text.
func (r Route) Revision() string {
	sum := sha256.Sum256([]byte(r.Format + "\n" + r.Config))
	return hex.EncodeToString(sum[:])[:32]
}

// Editable reports whether the route can be changed without losing anything.
func (r Route) Editable() bool {
	if r.Config == "" {
		return strings.EqualFold(r.Format, "text") || r.Format == ""
	}
	if !strings.EqualFold(r.Format, "text") {
		return false
	}
	_, ok := parseRoute(r.Config)
	return ok
}

// Destinations lists the destinations of an editable route in file order.
func (r Route) Destinations() ([]Destination, error) {
	if !r.Editable() {
		return nil, ErrRouteUnsupported
	}
	lines, _ := parseRoute(r.Config)
	out := []Destination{}
	for _, line := range lines {
		if line.destination {
			out = append(out, Destination{ID: line.id, Scheme: line.scheme, Tags: line.tags, Position: len(out) + 1})
		}
	}
	return out, nil
}

// WithDestination returns the route text with one destination added at the end.
func (r Route) WithDestination(raw string) (Route, error) {
	if !r.Editable() {
		return Route{}, ErrRouteUnsupported
	}
	raw = strings.TrimSpace(raw)
	if raw == "" || len(raw) > maxDestinationLength || !serviceURL.MatchString(raw) || hasControl(raw) {
		return Route{}, ErrInvalidDestination
	}
	lines, _ := parseRoute(r.Config)
	for _, line := range lines {
		if line.destination && strings.TrimSpace(line.raw) == raw {
			return Route{}, ErrDestinationExists
		}
	}
	eol := lineEnding(r.Config)
	config := r.Config
	if config != "" && !strings.HasSuffix(config, "\n") {
		config += eol
	}
	return Route{Format: "text", Config: config + raw + eol}, nil
}

// WithoutDestination returns the route text with the destination of that ID removed.
func (r Route) WithoutDestination(id string) (Route, error) {
	if !r.Editable() {
		return Route{}, ErrRouteUnsupported
	}
	lines, _ := parseRoute(r.Config)
	var kept strings.Builder
	found := false
	for _, line := range lines {
		if line.destination && line.id == id && !found {
			found = true
			continue
		}
		kept.WriteString(line.raw)
	}
	if !found {
		return Route{}, ErrDestinationNotFound
	}
	return Route{Format: "text", Config: kept.String()}, nil
}

// parseRoute splits the text into lines that keep their own line endings, and
// reports false when any line is neither blank, a comment nor a destination.
func parseRoute(config string) ([]routeLine, bool) {
	var lines []routeLine
	seen := map[string]int{}
	for _, raw := range strings.SplitAfter(config, "\n") {
		if raw == "" {
			continue
		}
		text := strings.TrimSpace(raw)
		line := routeLine{raw: raw}
		switch {
		case text == "" || strings.HasPrefix(text, "#"):
		default:
			match := destinationLine.FindStringSubmatch(text)
			if match == nil {
				return nil, false
			}
			sum := sha256.Sum256([]byte(text))
			key := hex.EncodeToString(sum[:])[:12]
			line.destination, line.scheme, line.tags = true, strings.ToLower(match[2]), splitTags(match[1])
			line.id = key + "." + strconv.Itoa(seen[key])
			seen[key]++
		}
		lines = append(lines, line)
	}
	return lines, true
}

func splitTags(prefix string) []string {
	tags := []string{}
	for _, tag := range strings.FieldsFunc(prefix, func(r rune) bool { return r == ',' || r == ' ' }) {
		tags = append(tags, tag)
	}
	return tags
}

func lineEnding(config string) string {
	if strings.Contains(config, "\r\n") {
		return "\r\n"
	}
	return "\n"
}

func hasControl(s string) bool {
	for _, r := range s {
		if unicode.IsControl(r) {
			return true
		}
	}
	return false
}
