package httpapi

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"time"

	"github.com/evilperson1337/requestarr/internal/apierror"
	"github.com/evilperson1337/requestarr/internal/auth"
	"github.com/evilperson1337/requestarr/internal/domain"
)

// MatchReviewStore lists, explains and reviews suggested library matches.
type MatchReviewStore interface {
	ListMatchSuggestions(context.Context) ([]domain.MatchSuggestion, error)
	MatchEvidence(context.Context, string) (domain.MatchEvidence, error)
	ReviewMatchSuggestionWith(context.Context, string, string, string, string) error
}

// acceptBodyLimit bounds the optional accept body, which carries one flag.
const acceptBodyLimit = 1 << 10

// readConflictAcknowledgement reads the optional accept body and returns the conflict fingerprint
// the administrator acknowledged, or "" when there is no acknowledgement. An empty body means no
// acknowledgement, which keeps existing clients working. Unknown fields, trailing data and an
// oversized body are refused.
func readConflictAcknowledgement(r *http.Request) (string, error) {
	raw, err := io.ReadAll(io.LimitReader(r.Body, acceptBodyLimit+1))
	if err != nil {
		return "", err
	}
	if len(raw) > acceptBodyLimit {
		return "", errors.New("accept body too large")
	}
	if len(raw) == 0 {
		return "", nil
	}
	var input struct {
		AcknowledgeConflict bool   `json:"acknowledgeConflict"`
		ConflictFingerprint string `json:"conflictFingerprint"`
	}
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&input); err != nil {
		return "", err
	}
	if _, err := dec.Token(); !errors.Is(err, io.EOF) {
		return "", errors.New("trailing data after the accept body")
	}
	if !input.AcknowledgeConflict {
		return "", nil
	}
	// An acknowledgement without a fingerprint matches no conflict, so the store refuses it wherever
	// the suggestion has one.
	return input.ConflictFingerprint, nil
}

// readAllCutoff reads the optional read-all body: the listing time the caller displayed. An empty
// body means every unread entry, as before.
func readAllCutoff(r *http.Request) (time.Time, error) {
	raw, err := io.ReadAll(io.LimitReader(r.Body, acceptBodyLimit+1))
	if err != nil {
		return time.Time{}, err
	}
	if len(raw) > acceptBodyLimit {
		return time.Time{}, errors.New("body too large")
	}
	if len(raw) == 0 {
		return time.Time{}, nil
	}
	var input struct {
		AsOf time.Time `json:"asOf"`
	}
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&input); err != nil {
		return time.Time{}, err
	}
	if _, err := dec.Token(); !errors.Is(err, io.EOF) {
		return time.Time{}, errors.New("trailing data")
	}
	return input.AsOf, nil
}

func registerMatchReviewRoutes(rt *routeTable, store MatchReviewStore) {
	admin := func(pattern string, next func(http.ResponseWriter, *http.Request, auth.User)) {
		rt.handle(pattern, accessAdmin, func(w http.ResponseWriter, r *http.Request, user auth.User) {
			next(w, r, user)
		})
	}
	admin("GET /admin/match-suggestions", func(w http.ResponseWriter, r *http.Request, _ auth.User) {
		items, err := store.ListMatchSuggestions(r.Context())
		if err != nil {
			apierror.Write(w, r, http.StatusInternalServerError, "match_suggestions_failed", "could not load match suggestions")
			return
		}
		if items == nil {
			items = []domain.MatchSuggestion{}
		}
		writeJSON(w, http.StatusOK, map[string]any{"items": items})
	})
	admin("GET /admin/match-suggestions/{suggestionID}", func(w http.ResponseWriter, r *http.Request, _ auth.User) {
		id := r.PathValue("suggestionID")
		if !validUUID(id) {
			apierror.Write(w, r, http.StatusBadRequest, "invalid_suggestion_id", "invalid suggestion ID")
			return
		}
		evidence, err := store.MatchEvidence(r.Context(), id)
		switch {
		case errors.Is(err, domain.ErrMatchNotFound):
			apierror.Write(w, r, http.StatusNotFound, "match_not_found", "this match is no longer current; refresh the list")
		case err != nil:
			apierror.Write(w, r, http.StatusInternalServerError, "match_evidence_failed", "could not load the match evidence")
		default:
			writeJSON(w, http.StatusOK, toEvidenceBody(evidence))
		}
	})
	admin("POST /admin/match-suggestions/{suggestionID}/accept", func(w http.ResponseWriter, r *http.Request, user auth.User) {
		id := r.PathValue("suggestionID")
		if !validUUID(id) {
			apierror.Write(w, r, http.StatusBadRequest, "invalid_suggestion_id", "invalid suggestion ID")
			return
		}
		fingerprint, err := readConflictAcknowledgement(r)
		if err != nil {
			apierror.Write(w, r, http.StatusBadRequest, "invalid_json", "invalid JSON body")
			return
		}
		writeMatchReview(w, r, store.ReviewMatchSuggestionWith(r.Context(), id, user.ID, "accept", fingerprint))
	})
	admin("POST /admin/match-suggestions/{suggestionID}/dismiss", func(w http.ResponseWriter, r *http.Request, user auth.User) {
		id := r.PathValue("suggestionID")
		if !validUUID(id) {
			apierror.Write(w, r, http.StatusBadRequest, "invalid_suggestion_id", "invalid suggestion ID")
			return
		}
		writeMatchReview(w, r, store.ReviewMatchSuggestionWith(r.Context(), id, user.ID, "dismiss", ""))
	})
}

func writeMatchReview(w http.ResponseWriter, r *http.Request, err error) {
	switch {
	case errors.Is(err, domain.ErrMatchNotFound):
		apierror.Write(w, r, http.StatusNotFound, "suggestion_not_found", "match suggestion not found")
	case errors.Is(err, domain.ErrStrongIDConflict):
		apierror.Write(w, r, http.StatusConflict, "strong_id_conflict", "the stable identifiers of this match disagree; acknowledge the conflict to accept it")
	case errors.Is(err, domain.ErrMatchAlreadyReviewed):
		apierror.Write(w, r, http.StatusConflict, "suggestion_already_reviewed", "this suggestion has already been reviewed; refresh the list")
	case errors.Is(err, domain.ErrMatchStale):
		apierror.Write(w, r, http.StatusConflict, "suggestion_stale", "this suggestion is no longer current; refresh the list after a successful source sync")
	case err != nil:
		apierror.Write(w, r, http.StatusInternalServerError, "match_review_failed", "could not review match suggestion")
	default:
		w.WriteHeader(http.StatusNoContent)
	}
}

// evidenceBody is the wire form of MatchEvidence (api/openapi.yaml, MatchEvidence). Links and
// artwork appear only when stored and safe; a missing value is null, never invented.
type evidenceBody struct {
	Suggestion struct {
		ID         string    `json:"id"`
		Status     string    `json:"status"`
		Confidence string    `json:"confidence"`
		Reason     string    `json:"reason"`
		ObservedAt time.Time `json:"observedAt"`
	} `json:"suggestion"`
	Catalog struct {
		ID          string       `json:"id"`
		MediaType   string       `json:"mediaType"`
		Title       string       `json:"title"`
		Year        int          `json:"year"`
		Provider    string       `json:"provider"`
		ProviderID  string       `json:"providerId"`
		ExternalURL *string      `json:"externalUrl"`
		Artwork     *artworkBody `json:"artwork"`
		Synopsis    *string      `json:"synopsis"`
	} `json:"catalog"`
	Library struct {
		ID           string            `json:"id"`
		Title        string            `json:"title"`
		Year         int               `json:"year"`
		PlatformKey  string            `json:"platformKey"`
		SourceName   string            `json:"sourceName"`
		SourceKind   string            `json:"sourceKind"`
		SourceItemID string            `json:"sourceItemId"`
		ExternalURL  *string           `json:"externalUrl"`
		ExternalIDs  map[string]string `json:"externalIds"`
		Artwork      *artworkBody      `json:"artwork"`
		Synopsis     *string           `json:"synopsis"`
		Provenance   struct {
			FirstSeenAt time.Time `json:"firstSeenAt"`
			LastSeenAt  time.Time `json:"lastSeenAt"`
		} `json:"provenance"`
	} `json:"library"`
	Comparisons      []comparisonBody `json:"comparisons"`
	StrongIDConflict bool             `json:"strongIdConflict"`
	// ConflictFingerprint names the conflicting identifiers; an accept acknowledgement must echo it. Null when there is no conflict.
	ConflictFingerprint *string                  `json:"conflictFingerprint"`
	AffectedRequests    []domain.AffectedRequest `json:"affectedRequests"`
}

type artworkBody struct {
	URL  string `json:"url"`
	Kind string `json:"kind,omitempty"`
}

type comparisonBody struct {
	Field        string `json:"field"`
	CatalogValue string `json:"catalogValue"`
	LibraryValue string `json:"libraryValue"`
	Status       string `json:"status"`
}

func toEvidenceBody(e domain.MatchEvidence) evidenceBody {
	var b evidenceBody
	b.Suggestion.ID, b.Suggestion.Status, b.Suggestion.Confidence, b.Suggestion.Reason, b.Suggestion.ObservedAt = e.ID, e.Status, e.Confidence, e.Reason, e.ObservedAt
	b.Catalog.ID, b.Catalog.MediaType, b.Catalog.Title, b.Catalog.Year = e.CatalogID, string(e.CatalogMediaType), e.CatalogTitle, e.CatalogYear
	b.Catalog.Provider, b.Catalog.ProviderID = e.CatalogProvider, e.CatalogProviderID
	b.Catalog.ExternalURL = optionalURL(e.CatalogExternalURL)
	if url := domain.SafeWebURL(e.CatalogArtworkURL); url != "" {
		b.Catalog.Artwork = &artworkBody{URL: url, Kind: e.CatalogArtworkKind}
	}
	b.Catalog.Synopsis = optionalText(e.CatalogSynopsis)
	b.Library.ID, b.Library.Title, b.Library.Year, b.Library.PlatformKey = e.LibraryID, e.LibraryTitle, e.LibraryYear, e.LibraryPlatform
	b.Library.SourceName, b.Library.SourceKind, b.Library.SourceItemID = e.LibrarySource, e.LibrarySourceKind, e.LibrarySourceItemID
	b.Library.ExternalURL = optionalURL(e.LibraryExternalURL)
	b.Library.ExternalIDs = e.LibraryIDs
	if e.LibraryHasArt {
		b.Library.Artwork = &artworkBody{URL: "/api/v1/library/items/" + e.LibraryID + "/artwork"}
	}
	b.Library.Synopsis = optionalText(e.LibrarySynopsis)
	b.Library.Provenance.FirstSeenAt, b.Library.Provenance.LastSeenAt = e.LibraryFirstSeen, e.LibraryLastSeen
	fields := e.Fields()
	b.Comparisons = make([]comparisonBody, 0, len(fields))
	for _, f := range fields {
		b.Comparisons = append(b.Comparisons, comparisonBody{Field: f.Field, CatalogValue: f.CatalogValue, LibraryValue: f.LibraryValue, Status: f.Status})
	}
	b.StrongIDConflict = domain.StrongIDConflict(fields)
	if fp := domain.ConflictFingerprint(fields); fp != "" {
		b.ConflictFingerprint = &fp
	}
	b.AffectedRequests = e.Requests
	return b
}

// optionalText is the stored text, or null when none is stored.
func optionalText(raw string) *string {
	if raw == "" {
		return nil
	}
	return &raw
}

// optionalURL is the stored link when it is safe, and null otherwise (never a generic homepage).
func optionalURL(raw string) *string {
	if url := domain.SafeWebURL(raw); url != "" {
		return &url
	}
	return nil
}
