package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"slices"
	"strings"
	"unicode/utf8"

	"github.com/evilperson1337/requestarr/internal/apierror"
	"github.com/evilperson1337/requestarr/internal/auth"
	"github.com/evilperson1337/requestarr/internal/domain"
)

// PeoplePolicy holds the instance-wide rules for people (D035). Only viewer and
// requester are valid first-sign-in roles; the implementation rejects anything
// else with ErrInvalidDefaultRole.
type PeoplePolicy interface {
	DefaultFirstSignInRole(context.Context) (domain.Role, error)
	SetDefaultFirstSignInRole(context.Context, domain.Role) error
}

// ApprovalPolicy holds the media types whose new Requests are approved
// automatically (D036). The implementation rejects anything that is not a
// media type with ErrInvalidMediaType.
type ApprovalPolicy interface {
	AutoApproveTypes(context.Context) ([]domain.MediaType, error)
	SetAutoApproveTypes(ctx context.Context, types []domain.MediaType) error
	// ApprovalGrants and SetApprovalGrants are the additive grants of D046. A
	// save quotes the revision it read; a stale one returns ErrGrantRevisionConflict.
	ApprovalGrants(context.Context) (domain.ApprovalGrantSet, error)
	SetApprovalGrants(ctx context.Context, actorID string, expectedRevision int64, reason string, grants []domain.ApprovalGrant) (domain.ApprovalGrantSet, error)
}

// IGDBSettings is the non-secret IGDB client ID. An environment value wins and
// cannot be changed here.
type IGDBSettings interface {
	IGDBClientID(context.Context) (id string, fromEnvironment bool, err error)
	SetIGDBClientID(ctx context.Context, id string) error
}

// Errors the settings implementations return; the app layer maps its store's
// errors onto these so this file never names an adapter.
var (
	ErrInvalidDefaultRole          = errors.New("default role must be viewer or requester")
	ErrInvalidMediaType            = errors.New("unknown media type")
	ErrInvalidGrantSubject         = errors.New("grant subject cannot receive an approval grant")
	ErrGrantRevisionConflict       = errors.New("approval grants changed since they were read")
	ErrInvalidIGDBClientID         = errors.New("invalid IGDB client ID")
	ErrIGDBClientIDFromEnvironment = errors.New("IGDB client ID is set by the environment")
	// ErrNotApplied means a credential was saved but the running providers could
	// not be rebuilt from it; the previous configuration is still in use (D039).
	ErrNotApplied = errors.New("saved but not applied")
)

// grantInput is one subject with the media types it is granted, as the API takes it.
type grantInput struct {
	SubjectKind string   `json:"subjectKind"`
	Subject     string   `json:"subject"`
	MediaTypes  []string `json:"mediaTypes"`
}

// grantsFromInput flattens subjects into one grant per media type. It reports
// false when a media type is not one of the six Requestarr has.
func grantsFromInput(in []grantInput) ([]domain.ApprovalGrant, bool) {
	var out []domain.ApprovalGrant
	for _, g := range in {
		for _, m := range g.MediaTypes {
			media := domain.MediaType(m)
			if !slices.Contains(domain.AllMediaTypes, media) {
				return nil, false
			}
			out = append(out, domain.ApprovalGrant{SubjectKind: domain.GrantSubjectKind(g.SubjectKind), Subject: g.Subject, Media: media})
		}
	}
	return out, true
}

// grantSetBody groups stored grants by subject, in the order the store lists them.
func grantSetBody(set domain.ApprovalGrantSet) map[string]any {
	type subjectOut struct {
		SubjectKind string   `json:"subjectKind"`
		Subject     string   `json:"subject"`
		MediaTypes  []string `json:"mediaTypes"`
	}
	subjects := []subjectOut{}
	index := map[string]int{}
	for _, g := range set.Grants {
		key := string(g.SubjectKind) + "|" + g.Subject
		i, ok := index[key]
		if !ok {
			i = len(subjects)
			index[key] = i
			subjects = append(subjects, subjectOut{SubjectKind: string(g.SubjectKind), Subject: g.Subject, MediaTypes: []string{}})
		}
		subjects[i].MediaTypes = append(subjects[i].MediaTypes, string(g.Media))
	}
	roles := make([]string, 0, len(domain.GrantableRoles))
	for _, r := range domain.GrantableRoles {
		roles = append(roles, string(r))
	}
	return map[string]any{"revision": set.Revision, "grants": subjects, "grantableRoles": roles}
}

type igdbSettingsBody struct {
	ClientID        string `json:"clientId"`
	FromEnvironment bool   `json:"fromEnvironment"`
}

// Request body limits for the admin settings handlers. Authentication carries
// a client secret and a provider URL, so it is allowed a little more.
const (
	settingsBodyLimit = 4 << 10
	// grantsBodyLimit fits a grant set naming dozens of people with a long reason.
	grantsBodyLimit         = 64 << 10
	authenticationBodyLimit = 8 << 10
)

// decodeSettingsBody reads exactly one small JSON object of at most maxBytes
// with no unknown fields into dst. On failure it writes 400 invalid_json and
// returns false.
func decodeSettingsBody(w http.ResponseWriter, r *http.Request, dst any, maxBytes int64) bool {
	r.Body = http.MaxBytesReader(w, r.Body, maxBytes)
	decoder := json.NewDecoder(r.Body)
	decoder.DisallowUnknownFields()
	if decoder.Decode(dst) != nil || requireJSONEOF(decoder) != nil {
		apierror.Write(w, r, 400, "invalid_json", "provide one JSON object with only the documented fields")
		return false
	}
	return true
}

// nonNilTypes makes an empty policy encode as [] rather than null.
func nonNilTypes(types []domain.MediaType) []domain.MediaType {
	if types == nil {
		return []domain.MediaType{}
	}
	return types
}

// registerSettingsRoutes serves the administrator's people, approval and IGDB
// client ID settings. Every PUT answers with the value as stored.
func registerSettingsRoutes(rt *routeTable, people PeoplePolicy, approvals ApprovalPolicy, igdb IGDBSettings) {
	rt.handle("GET /admin/settings/people", accessAdmin, func(w http.ResponseWriter, r *http.Request, _ auth.User) {
		w.Header().Set("Cache-Control", "no-store")
		role, err := people.DefaultFirstSignInRole(r.Context())
		if err != nil {
			apierror.Write(w, r, 500, "people_settings_failed", "could not load the people settings")
			return
		}
		writeJSON(w, 200, map[string]domain.Role{"defaultRole": role})
	})
	rt.handle("PUT /admin/settings/people", accessAdmin, func(w http.ResponseWriter, r *http.Request, _ auth.User) {
		var input struct {
			DefaultRole *domain.Role `json:"defaultRole"`
		}
		if !decodeSettingsBody(w, r, &input, settingsBodyLimit) {
			return
		}
		if input.DefaultRole == nil {
			apierror.Write(w, r, 400, "invalid_default_role", "defaultRole must be viewer or requester")
			return
		}
		switch err := people.SetDefaultFirstSignInRole(r.Context(), *input.DefaultRole); {
		case errors.Is(err, ErrInvalidDefaultRole):
			apierror.Write(w, r, 400, "invalid_default_role", "defaultRole must be viewer or requester")
		case err != nil:
			apierror.Write(w, r, 500, "people_settings_failed", "could not save the people settings")
		default:
			saved, err := people.DefaultFirstSignInRole(r.Context())
			if err != nil {
				apierror.Write(w, r, 500, "people_settings_failed", "could not load the people settings")
				return
			}
			writeJSON(w, 200, map[string]domain.Role{"defaultRole": saved})
		}
	})
	rt.handle("GET /admin/settings/approvals", accessAdmin, func(w http.ResponseWriter, r *http.Request, _ auth.User) {
		w.Header().Set("Cache-Control", "no-store")
		types, err := approvals.AutoApproveTypes(r.Context())
		if err != nil {
			apierror.Write(w, r, 500, "approval_settings_failed", "could not load the approval settings")
			return
		}
		writeJSON(w, 200, map[string][]domain.MediaType{"autoApproveTypes": nonNilTypes(types)})
	})
	rt.handle("PUT /admin/settings/approvals", accessAdmin, func(w http.ResponseWriter, r *http.Request, _ auth.User) {
		var input struct {
			AutoApproveTypes *[]domain.MediaType `json:"autoApproveTypes"`
		}
		if !decodeSettingsBody(w, r, &input, settingsBodyLimit) {
			return
		}
		if input.AutoApproveTypes == nil {
			apierror.Write(w, r, 400, "invalid_media_type", "autoApproveTypes must be a list of media types")
			return
		}
		switch err := approvals.SetAutoApproveTypes(r.Context(), *input.AutoApproveTypes); {
		case errors.Is(err, ErrInvalidMediaType):
			apierror.Write(w, r, 400, "invalid_media_type", "autoApproveTypes must be a list of media types")
		case err != nil:
			apierror.Write(w, r, 500, "approval_settings_failed", "could not save the approval settings")
		default:
			saved, err := approvals.AutoApproveTypes(r.Context())
			if err != nil {
				apierror.Write(w, r, 500, "approval_settings_failed", "could not load the approval settings")
				return
			}
			writeJSON(w, 200, map[string][]domain.MediaType{"autoApproveTypes": nonNilTypes(saved)})
		}
	})
	rt.handle("GET /admin/settings/approval-grants", accessAdmin, func(w http.ResponseWriter, r *http.Request, _ auth.User) {
		w.Header().Set("Cache-Control", "no-store")
		set, err := approvals.ApprovalGrants(r.Context())
		if err != nil {
			apierror.Write(w, r, 500, "approval_grants_failed", "could not load the approval grants")
			return
		}
		writeJSON(w, 200, grantSetBody(set))
	})
	rt.handle("PUT /admin/settings/approval-grants", accessSuperuser, func(w http.ResponseWriter, r *http.Request, user auth.User) {
		var input struct {
			ExpectedRevision *int64       `json:"expectedRevision"`
			Reason           string       `json:"reason"`
			Grants           []grantInput `json:"grants"`
		}
		if !decodeSettingsBody(w, r, &input, grantsBodyLimit) {
			return
		}
		reason := strings.TrimSpace(input.Reason)
		if input.ExpectedRevision == nil || input.Grants == nil || reason == "" || utf8.RuneCountInString(reason) > 500 {
			apierror.Write(w, r, 400, "invalid_grant", "expectedRevision, a reason of at most 500 characters and grants are required")
			return
		}
		grants, ok := grantsFromInput(input.Grants)
		if !ok {
			apierror.Write(w, r, 400, "invalid_media_type", "each grant needs a media type from movie, tv, album, song, game or audiobook")
			return
		}
		saved, err := approvals.SetApprovalGrants(r.Context(), user.ID, *input.ExpectedRevision, reason, grants)
		switch {
		case errors.Is(err, ErrGrantRevisionConflict):
			apierror.Write(w, r, 409, "revision_conflict", "the approval grants changed since you read them; reload and try again")
		case errors.Is(err, ErrInvalidGrantSubject):
			apierror.Write(w, r, 400, "invalid_grant_subject", "a grant names a role that cannot make requests, an unknown person, or a viewer")
		case errors.Is(err, ErrInvalidMediaType):
			apierror.Write(w, r, 400, "invalid_media_type", "each grant needs a media type from movie, tv, album, song, game or audiobook")
		case err != nil:
			apierror.Write(w, r, 500, "approval_grants_failed", "could not save the approval grants")
		default:
			writeJSON(w, 200, grantSetBody(saved))
		}
	})
	rt.handle("GET /admin/settings/igdb", accessSuperuser, func(w http.ResponseWriter, r *http.Request, _ auth.User) {
		w.Header().Set("Cache-Control", "no-store")
		id, fromEnv, err := igdb.IGDBClientID(r.Context())
		if err != nil {
			apierror.Write(w, r, 500, "igdb_settings_failed", "could not load the IGDB client ID")
			return
		}
		writeJSON(w, 200, igdbSettingsBody{ClientID: id, FromEnvironment: fromEnv})
	})
	rt.handle("PUT /admin/settings/igdb", accessSuperuser, func(w http.ResponseWriter, r *http.Request, _ auth.User) {
		var input struct {
			ClientID *string `json:"clientId"`
		}
		if !decodeSettingsBody(w, r, &input, settingsBodyLimit) {
			return
		}
		if input.ClientID == nil {
			apierror.Write(w, r, 400, "invalid_client_id", "provide one JSON object with clientId")
			return
		}
		switch err := igdb.SetIGDBClientID(r.Context(), *input.ClientID); {
		case errors.Is(err, ErrInvalidIGDBClientID):
			apierror.Write(w, r, 400, "invalid_client_id", "the client ID must be plain text of at most 256 characters")
		case errors.Is(err, ErrIGDBClientIDFromEnvironment):
			apierror.Write(w, r, 409, "managed_by_environment", "the client ID is set by REQUESTARR_IGDB_CLIENT_ID; change it there")
		case errors.Is(err, ErrNotApplied):
			apierror.Write(w, r, 500, "settings_not_applied", "the client ID was saved but could not be applied; the previous configuration is still in use")
		case err != nil:
			apierror.Write(w, r, 500, "igdb_settings_failed", "could not save the IGDB client ID")
		default:
			id, fromEnv, err := igdb.IGDBClientID(r.Context())
			if err != nil {
				apierror.Write(w, r, 500, "igdb_settings_failed", "could not load the IGDB client ID")
				return
			}
			writeJSON(w, 200, igdbSettingsBody{ClientID: id, FromEnvironment: fromEnv})
		}
	})
}
