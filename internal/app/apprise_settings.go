package app

import (
	"context"
	"errors"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/evilperson1337/requestarr/internal/config"
	"github.com/evilperson1337/requestarr/internal/httpapi"
	"github.com/evilperson1337/requestarr/internal/notifications"
	"github.com/evilperson1337/requestarr/internal/notifications/apprise"
	"github.com/evilperson1337/requestarr/internal/secrets"
)

type appriseSettingsStore interface {
	LoadAppriseSettings(context.Context) (string, string, error)
	SaveAppriseSettings(context.Context, string, map[string]string, map[secrets.Name]secrets.Sealed, []secrets.Name) error
}

type appriseSettingsService struct {
	store     appriseSettingsStore
	env       config.Config
	secrets   *secrets.Service
	providers providerReloader
	sender    interface {
		Send(context.Context, notifications.Message) error
	}
}

func (s appriseSettingsService) GetAppriseSettings(ctx context.Context) (httpapi.AppriseSettings, error) {
	address, username, err := s.store.LoadAppriseSettings(ctx)
	if err != nil {
		return httpapi.AppriseSettings{}, err
	}
	if s.env.AppriseURL != "" {
		address = s.env.AppriseURL
	}
	if s.env.AppriseUsername != "" {
		username = s.env.AppriseUsername
	}
	statuses, enabled, err := s.secrets.Status(ctx)
	if err != nil {
		return httpapi.AppriseSettings{}, err
	}
	result := httpapi.AppriseSettings{URL: address, Username: username, URLFromEnvironment: s.env.AppriseURL != "", UsernameFromEnvironment: s.env.AppriseUsername != "", KeyFromEnvironment: s.env.AppriseConfigKey != "", PasswordFromEnvironment: s.env.ApprisePassword != "", SecretsEnabled: enabled}
	for _, status := range statuses {
		switch status.Name {
		case secrets.AppriseConfigKey:
			result.KeyConfigured, result.KeyUnreadable = status.Configured, status.Unreadable
		case secrets.ApprisePassword:
			result.PasswordConfigured, result.PasswordUnreadable = status.Configured, status.Unreadable
		}
	}
	result.Configured = address != "" && result.KeyConfigured && !result.KeyUnreadable && !result.PasswordUnreadable && (username == "") == !result.PasswordConfigured
	return result, nil
}

func validAppriseUsername(value string) bool {
	if len(value) > 256 || !utf8.ValidString(value) || strings.TrimSpace(value) != value || strings.Contains(value, ":") {
		return false
	}
	for _, r := range value {
		if unicode.IsControl(r) {
			return false
		}
	}
	return true
}

func (s appriseSettingsService) SaveAppriseSettings(ctx context.Context, actor string, input httpapi.AppriseSettingsInput) (httpapi.AppriseSettings, error) {
	fields := map[string]string{}
	sealed := map[secrets.Name]secrets.Sealed{}
	var clear []secrets.Name
	if input.URL != nil {
		if s.env.AppriseURL != "" {
			return httpapi.AppriseSettings{}, httpapi.ErrSetByEnvironment
		}
		if *input.URL != "" && !apprise.ValidAddress(*input.URL, s.env.PrivateHosts()) {
			return httpapi.AppriseSettings{}, httpapi.ErrInvalidAppriseSettings
		}
		fields["apprise.url"] = *input.URL
	}
	if input.Username != nil {
		if s.env.AppriseUsername != "" {
			return httpapi.AppriseSettings{}, httpapi.ErrSetByEnvironment
		}
		if !validAppriseUsername(*input.Username) {
			return httpapi.AppriseSettings{}, httpapi.ErrInvalidAppriseSettings
		}
		fields["apprise.username"] = *input.Username
	}
	for _, item := range []struct {
		name  secrets.Name
		value *string
		env   string
	}{{secrets.AppriseConfigKey, input.Key, s.env.AppriseConfigKey}, {secrets.ApprisePassword, input.Password, s.env.ApprisePassword}} {
		if item.value == nil {
			continue
		}
		if item.env != "" {
			return httpapi.AppriseSettings{}, httpapi.ErrSetByEnvironment
		}
		if *item.value == "" {
			clear = append(clear, item.name)
			continue
		}
		if item.name == secrets.AppriseConfigKey && len(*item.value) > 256 {
			return httpapi.AppriseSettings{}, httpapi.ErrInvalidAppriseSettings
		}
		box, err := s.secrets.Seal(item.name, *item.value)
		if err != nil {
			return httpapi.AppriseSettings{}, err
		}
		sealed[item.name] = box
	}
	if err := s.store.SaveAppriseSettings(ctx, actor, fields, sealed, clear); err != nil {
		return httpapi.AppriseSettings{}, err
	}
	if err := s.providers.Reload(ctx); err != nil {
		return httpapi.AppriseSettings{}, httpapi.ErrNotApplied
	}
	if err := s.secrets.Applied(ctx, secrets.AppriseConfigKey, secrets.ApprisePassword); err != nil {
		return httpapi.AppriseSettings{}, httpapi.ErrAppriseAppliedStatus
	}
	return s.GetAppriseSettings(ctx)
}

// appriseTestTimeout bounds one test send. A send that runs out of time is
// reported as uncertain, because Apprise may still deliver it.
const appriseTestTimeout = 15 * time.Second

// SendAppriseTest sends one message through the saved route. It calls the
// sender directly, so it creates no notification event and no inbox entry, and
// it is never retried.
func (s appriseSettingsService) SendAppriseTest(ctx context.Context) (httpapi.AppriseTestResult, error) {
	ctx, cancel := context.WithTimeout(ctx, appriseTestTimeout)
	defer cancel()
	err := s.sender.Send(ctx, notifications.Message{Title: "Requestarr test notification", Body: "This message confirms that Requestarr can reach your notification service."})
	switch {
	case err == nil:
		return httpapi.AppriseTestResult{Outcome: httpapi.AppriseTestDelivered}, nil
	case errors.Is(err, notifications.ErrNotConfigured):
		return httpapi.AppriseTestResult{}, httpapi.ErrAppriseNotConfigured
	case errors.Is(err, apprise.ErrDeliveryRejected):
		return httpapi.AppriseTestResult{Outcome: httpapi.AppriseTestRejected}, nil
	default:
		return httpapi.AppriseTestResult{Outcome: httpapi.AppriseTestUncertain}, nil
	}
}
