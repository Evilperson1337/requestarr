package domain

import (
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"net/url"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode"
)

// ErrStrongIDConflict is returned when a suggestion's stable identifiers disagree
// and the administrator has not acknowledged that (ticket 13). Accepting it would
// link two different titles.
var ErrStrongIDConflict = errors.New("the stable identifiers of this match disagree; acknowledge the conflict to accept it")

// Comparison statuses for one compared field. Missing is never reported as a conflict.
const (
	EvidenceMatch          = "match"
	EvidenceConflict       = "conflict"
	EvidenceMissingCatalog = "missing_catalog"
	EvidenceMissingLibrary = "missing_library"
)

// EvidenceField is one compared value from the catalog record and the library record.
type EvidenceField struct {
	Field        string
	CatalogValue string
	LibraryValue string
	Status       string
}

// SafeWebURL keeps a stored link only when it is an absolute https address with a host.
// Anything else (a generic homepage stored by mistake, a plain http address, junk) is dropped.
func SafeWebURL(raw string) string {
	u, err := url.Parse(strings.TrimSpace(raw))
	if err != nil || u.Scheme != "https" || u.Host == "" {
		return ""
	}
	return u.String()
}

// NormalizeTitle makes two titles comparable: case, punctuation and spacing do not count.
func NormalizeTitle(s string) string {
	var b strings.Builder
	for _, r := range strings.ToLower(s) {
		if unicode.IsLetter(r) || unicode.IsDigit(r) {
			b.WriteRune(r)
		}
	}
	return b.String()
}

// canonicalIDKind names an identifier kind the way the catalog does. Plex stores a MusicBrainz ID
// under "mbid"; the catalog calls the same identifier "musicbrainz".
func canonicalIDKind(kind string) string {
	if kind == "mbid" {
		return "musicbrainz"
	}
	return kind
}

// canonicalIDs copies an identifier map with canonical kind names; blank values are dropped.
func canonicalIDs(in map[string]string) map[string]string {
	out := map[string]string{}
	for k, v := range in {
		if v = strings.TrimSpace(v); v != "" {
			out[canonicalIDKind(k)] = v
		}
	}
	return out
}

// CompareMatchEvidence compares the catalog and library records of one suggestion. Only stored
// values are compared. Each identifier kind is compared when either side holds it; the catalog side
// holds its provider's identifier and its aliases, so a library item named by an alias matches.
func CompareMatchEvidence(catalogTitle string, catalogYear int, catalogIDs map[string]string,
	libraryTitle string, libraryYear int, libraryPlatform string, libraryIDs map[string]string) []EvidenceField {
	var out []EvidenceField
	if NormalizeTitle(catalogTitle) != "" || NormalizeTitle(libraryTitle) != "" {
		status := EvidenceMatch
		if NormalizeTitle(catalogTitle) != NormalizeTitle(libraryTitle) {
			status = EvidenceConflict
		}
		out = append(out, EvidenceField{Field: "title", CatalogValue: catalogTitle, LibraryValue: libraryTitle, Status: status})
	}
	if catalogYear != 0 || libraryYear != 0 {
		out = append(out, EvidenceField{Field: "year", CatalogValue: yearText(catalogYear), LibraryValue: yearText(libraryYear), Status: compareStatus(yearText(catalogYear), yearText(libraryYear))})
	}
	if libraryPlatform != "" {
		out = append(out, EvidenceField{Field: "platform", LibraryValue: libraryPlatform, Status: EvidenceMissingCatalog})
	}
	cat, lib := canonicalIDs(catalogIDs), canonicalIDs(libraryIDs)
	keys := map[string]bool{}
	for k := range cat {
		keys[k] = true
	}
	for k := range lib {
		keys[k] = true
	}
	var ids []string
	for k := range keys {
		ids = append(ids, k)
	}
	sort.Strings(ids)
	for _, k := range ids {
		out = append(out, EvidenceField{Field: "externalId:" + k, CatalogValue: cat[k], LibraryValue: lib[k], Status: compareStatus(cat[k], lib[k])})
	}
	return out
}

// StrongIDConflict reports whether any stable identifier is in conflict.
// Title or year differences alone are not strong conflicts.
func StrongIDConflict(fields []EvidenceField) bool {
	for _, f := range fields {
		if strings.HasPrefix(f.Field, "externalId:") && f.Status == EvidenceConflict {
			return true
		}
	}
	return false
}

// ConflictFingerprint identifies the stable-identifier conflicts the administrator saw. An
// acknowledgement carries it, so an acknowledgement given for one set of values cannot accept
// different values later. It is empty when there is no strong conflict.
func ConflictFingerprint(fields []EvidenceField) string {
	var parts []string
	for _, f := range fields {
		if strings.HasPrefix(f.Field, "externalId:") && f.Status == EvidenceConflict {
			parts = append(parts, f.Field+"\x1f"+f.CatalogValue+"\x1f"+f.LibraryValue)
		}
	}
	if len(parts) == 0 {
		return ""
	}
	sort.Strings(parts)
	sum := sha256.Sum256([]byte(strings.Join(parts, "\x1e")))
	return hex.EncodeToString(sum[:])
}

func compareStatus(catalog, library string) string {
	switch {
	case catalog == "" && library != "":
		return EvidenceMissingCatalog
	case library == "" && catalog != "":
		return EvidenceMissingLibrary
	case catalog == library:
		return EvidenceMatch
	default:
		return EvidenceConflict
	}
}

func yearText(y int) string {
	if y == 0 {
		return ""
	}
	return strconv.Itoa(y)
}

// AffectedRequest is a request whose catalog item is the suggestion's catalog item. Its
// current status is shown; no outcome of an accept is predicted.
type AffectedRequest struct {
	ID          string    `json:"id"`
	Status      string    `json:"status"`
	RequestedAt time.Time `json:"requestedAt"`
}

// MatchEvidence is what the administrator needs to judge one suggestion (ticket 13):
// both records as stored, the comparison inputs, and the requests the catalog item has.
type MatchEvidence struct {
	ID, Status, Confidence, Reason           string
	ObservedAt                               time.Time
	CatalogID, CatalogTitle, CatalogProvider string
	// CatalogIDs are the catalog item's identifiers: its provider's and each alias, by kind.
	CatalogIDs                            map[string]string
	CatalogMediaType                      MediaType
	CatalogProviderID, CatalogExternalURL string
	CatalogArtworkURL, CatalogArtworkKind string
	// CatalogSynopsis and LibrarySynopsis are the stored descriptions; empty when none is stored.
	CatalogSynopsis, LibrarySynopsis       string
	CatalogYear                            int
	LibraryID, LibraryTitle, LibrarySource string
	LibrarySourceKind, LibrarySourceItemID string
	LibraryExternalURL, LibraryPlatform    string
	LibraryYear                            int
	LibraryHasArt                          bool
	LibraryIDs                             map[string]string
	LibraryFirstSeen, LibraryLastSeen      time.Time
	Requests                               []AffectedRequest
}

// Fields compares the record's stored values (the same rules the review enforces).
func (r MatchEvidence) Fields() []EvidenceField {
	return CompareMatchEvidence(r.CatalogTitle, r.CatalogYear, r.CatalogIDs,
		r.LibraryTitle, r.LibraryYear, r.LibraryPlatform, r.LibraryIDs)
}
