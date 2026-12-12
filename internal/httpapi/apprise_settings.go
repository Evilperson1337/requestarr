package httpapi

import (
	"context"
	"errors"
	"net/http"

	"github.com/evilperson1337/requestarr/internal/apierror"
	"github.com/evilperson1337/requestarr/internal/auth"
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
}

type AppriseSettingsInput struct {
	URL      *string `json:"url"`
	Username *string `json:"username"`
	Key      *string `json:"key"`
	Password *string `json:"password"`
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
	// SendAppriseTest sends one message through the saved route, outside the
	// notification outbox, and never retries it.
	SendAppriseTest(context.Context) (AppriseTestResult, error)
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
		if input.URL == nil && input.Username == nil && input.Key == nil && input.Password == nil {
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
}
