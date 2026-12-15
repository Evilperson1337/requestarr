package httpapi

import (
	"context"
	"errors"
	"net/http"

	"github.com/evilperson1337/requestarr/internal/apierror"
	"github.com/evilperson1337/requestarr/internal/auth"
	"github.com/evilperson1337/requestarr/internal/notifications/apprise"
	"github.com/evilperson1337/requestarr/internal/secrets"
)

type AppriseSettings struct {
	URL                     string `json:"url"`
	Username                string `json:"username"`
	URLFromEnvironment      bool   `json:"urlFromEnvironment"`
	UsernameFromEnvironment bool   `json:"usernameFromEnvironment"`
	KeyFromEnvironment      bool   `json:"keyFromEnvironment"`
	PasswordFromEnvironment bool   `json:"passwordFromEnvironment"`
	KeyConfigured           bool   `json:"keyConfigured"`
	PasswordConfigured      bool   `json:"passwordConfigured"`
	KeyUnreadable           bool   `json:"keyUnreadable"`
	PasswordUnreadable      bool   `json:"passwordUnreadable"`
	SecretsEnabled          bool   `json:"secretsEnabled"`
	Configured              bool   `json:"configured"`
	// RichAvailable is true when the Apprise server has the Discord templates
	// mounted; rich messages cannot be turned on without them.
	RichAvailable bool `json:"richAvailable"`
	RichEnabled   bool `json:"richEnabled"`
	// DisabledEvents are the event kinds switched off for the Apprise route.
	DisabledEvents []string `json:"disabledEvents"`
}

type AppriseSettingsInput struct {
	URL            *string   `json:"url"`
	Username       *string   `json:"username"`
	Key            *string   `json:"key"`
	Password       *string   `json:"password"`
	RichEnabled    *bool     `json:"richEnabled"`
	DisabledEvents *[]string `json:"disabledEvents"`
}

// AppriseTestResult is what one test notification came to. Uncertain means the
// request may have been accepted, so the caller must not read it as a failure.
type AppriseTestResult struct {
	Outcome string `json:"outcome"`
}

const (
	AppriseTestDelivered = "delivered"
	AppriseTestRejected  = "rejected"
	AppriseTestUncertain = "uncertain"
)

type AppriseSettingsService interface {
	GetAppriseSettings(context.Context) (AppriseSettings, error)
	SaveAppriseSettings(context.Context, string, AppriseSettingsInput) (AppriseSettings, error)
	// Destinations reads the route's destinations as a person may see them: the
	// scheme and tags, never the URL.
	AppriseDestinations(context.Context) (AppriseDestinations, error)
	// AddAppriseDestination and RemoveAppriseDestination change the route only if
	// it still has the given revision. The check and the save are not atomic.
	AddAppriseDestination(ctx context.Context, actor, revision, serviceURL string) (AppriseDestinations, error)
	RemoveAppriseDestination(ctx context.Context, actor, revision, id string) (AppriseDestinations, error)
	// SendAppriseTest sends one message through the saved route, outside the
	// notification outbox, and never retries it.
	SendAppriseTest(context.Context) (AppriseTestResult, error)
}

// AppriseDestinations is the route as the browser may see it. Editable is false
// when the route is in a form that cannot be changed without losing information.
type AppriseDestinations struct {
	Editable     bool                  `json:"editable"`
	Revision     string                `json:"revision"`
	Destinations []apprise.Destination `json:"destinations"`
}

var ErrAppriseNotConfigured = errors.New("Apprise is not configured")

var ErrInvalidAppriseSettings = errors.New("invalid Apprise settings")
var ErrAppriseAppliedStatus = errors.New("Apprise applied status could not be recorded")

func registerAppriseSettingsRoutes(rt *routeTable, service AppriseSettingsService) {
	rt.handle("GET /admin/settings/apprise", accessSuperuser, func(w http.ResponseWriter, r *http.Request, _ auth.User) {
		w.Header().Set("Cache-Control", "no-store")
		result, err := service.GetAppriseSettings(r.Context())
		if err != nil {
			apierror.Write(w, r, 500, "apprise_settings_failed", "could not load Apprise settings")
			return
		}
		writeJSON(w, 200, result)
	})
	rt.handle("PUT /admin/settings/apprise", accessSuperuser, func(w http.ResponseWriter, r *http.Request, user auth.User) {
		w.Header().Set("Cache-Control", "no-store")
		var input AppriseSettingsInput
		if !decodeSettingsBody(w, r, &input, 16<<10) {
			return
		}
		if input.URL == nil && input.Username == nil && input.Key == nil && input.Password == nil && input.RichEnabled == nil && input.DisabledEvents == nil {
			apierror.Write(w, r, 400, "invalid_apprise_settings", "provide at least one setting")
			return
		}
		result, err := service.SaveAppriseSettings(r.Context(), user.ID, input)
		switch {
		case errors.Is(err, ErrInvalidAppriseSettings), errors.Is(err, secrets.ErrInvalidValue):
			apierror.Write(w, r, 422, "invalid_apprise_settings", "check the address and credential values; nothing was saved")
		case errors.Is(err, ErrSetByEnvironment):
			apierror.Write(w, r, 409, "set_by_environment", "a changed setting is controlled by the server environment")
		case errors.Is(err, secrets.ErrNoMasterKey):
			apierror.Write(w, r, 409, "secrets_disabled", "configure the master key before saving credentials")
		case errors.Is(err, ErrNotApplied):
			apierror.Write(w, r, 500, "settings_not_applied", "settings were saved but could not be applied; the previous configuration remains in use")
		case errors.Is(err, ErrAppriseAppliedStatus):
			apierror.Write(w, r, 500, "settings_status_failed", "settings were saved and applied, but their status could not be updated")
		case err != nil:
			apierror.Write(w, r, 500, "apprise_settings_failed", "could not save Apprise settings")
		default:
			writeJSON(w, 200, result)
		}
	})
	rt.handle("POST /admin/settings/apprise/test", accessSuperuser, func(w http.ResponseWriter, r *http.Request, _ auth.User) {
		w.Header().Set("Cache-Control", "no-store")
		result, err := service.SendAppriseTest(r.Context())
		switch {
		case errors.Is(err, ErrAppriseNotConfigured):
			apierror.Write(w, r, 409, "apprise_not_configured", "save the Apprise address and configuration key first")
		case err != nil:
			apierror.Write(w, r, 500, "apprise_test_failed", "could not send the test notification")
		default:
			writeJSON(w, 200, result)
		}
	})
	rt.handle("GET /admin/settings/apprise/destinations", accessSuperuser, func(w http.ResponseWriter, r *http.Request, _ auth.User) {
		w.Header().Set("Cache-Control", "no-store")
		result, err := service.AppriseDestinations(r.Context())
		writeAppriseDestinations(w, r, result, err)
	})
	rt.handle("POST /admin/settings/apprise/destinations", accessSuperuser, func(w http.ResponseWriter, r *http.Request, user auth.User) {
		w.Header().Set("Cache-Control", "no-store")
		var input struct {
			Revision string `json:"revision"`
			URL      string `json:"url"`
		}
		if !decodeSettingsBody(w, r, &input, 8<<10) {
			return
		}
		if input.Revision == "" || input.URL == "" {
			apierror.Write(w, r, 400, "invalid_request", "revision and url are required")
			return
		}
		result, err := service.AddAppriseDestination(r.Context(), user.ID, input.Revision, input.URL)
		writeAppriseDestinations(w, r, result, err)
	})
	rt.handle("DELETE /admin/settings/apprise/destinations/{id}", accessSuperuser, func(w http.ResponseWriter, r *http.Request, user auth.User) {
		w.Header().Set("Cache-Control", "no-store")
		revision := r.URL.Query().Get("revision")
		if revision == "" {
			apierror.Write(w, r, 400, "invalid_request", "revision is required")
			return
		}
		result, err := service.RemoveAppriseDestination(r.Context(), user.ID, revision, r.PathValue("id"))
		writeAppriseDestinations(w, r, result, err)
	})
}

// appriseRouteErrors says what each way a route change can fail means to the
// person. Every message is fixed text: none can quote a destination.
var appriseRouteErrors = []struct {
	err     error
	status  int
	code    string
	message string
}{
	{ErrAppriseNotConfigured, 409, "apprise_not_configured", "save the Apprise address and configuration key first"},
	{apprise.ErrRouteUnsupported, 409, "apprise_route_unsupported", "this route is not in a form Requestarr can edit without losing information; change it in Apprise"},
	{apprise.ErrRouteChanged, 409, "apprise_route_changed", "the route changed since it was loaded; reload it and try again"},
	{apprise.ErrInvalidDestination, 422, "invalid_destination", "enter one Apprise service URL, such as discord://id/token, with no spaces"},
	{apprise.ErrDestinationExists, 409, "destination_exists", "that destination is already on the route"},
	{apprise.ErrDestinationNotFound, 404, "destination_not_found", "that destination is no longer on the route; reload it"},
	{apprise.ErrRouteAuth, 502, "apprise_authentication_failed", "Apprise rejected the saved API username and password; nothing was changed"},
	{apprise.ErrRouteUnavailable, 502, "apprise_unavailable", "Apprise could not be reached or answered with an error; nothing was changed"},
	{apprise.ErrRouteNotStored, 502, "apprise_stored_configuration_unavailable", "this Apprise server does not offer stored configuration, which Requestarr needs to edit destinations"},
	{apprise.ErrRouteRefused, 409, "apprise_route_refused", "Apprise refused the change and kept the route as it was; some versions cannot keep a route with no destinations"},
	{apprise.ErrSaveUncertain, 502, "apprise_save_uncertain", "the save may or may not have applied; reload the route to see what Apprise kept"},
	{apprise.ErrSaveNotVerified, 502, "apprise_save_not_verified", "Apprise reported success but kept a different route; the previous route was written back"},
}

func writeAppriseDestinations(w http.ResponseWriter, r *http.Request, result AppriseDestinations, err error) {
	if err == nil {
		writeJSON(w, 200, result)
		return
	}
	for _, known := range appriseRouteErrors {
		if errors.Is(err, known.err) {
			apierror.Write(w, r, known.status, known.code, known.message)
			return
		}
	}
	apierror.Write(w, r, 500, "apprise_destinations_failed", "could not read or change the Apprise route")
}
