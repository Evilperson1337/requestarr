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
	LoadAppriseRichSettings(context.Context) (notifications.RichSettings, error)
	SaveAppriseRichSettings(ctx context.Context, actorID string, rs notifications.RichSettings) error
	SaveAppriseSettings(context.Context, string, map[string]string, map[secrets.Name]secrets.Sealed, []secrets.Name) error
	RecordAppriseDestinationChange(ctx context.Context, actorID, action string) error
}

type appriseSettingsService struct {
	store     appriseSettingsStore
	env       config.Config
	secrets   *secrets.Service
	providers providerReloader
	routes    interface{ appriseClient() *apprise.Client }
	sender    interface {
		Send(context.Context, notifications.Message) error
	}
}

func (s appriseSettingsService) GetAppriseSettings(ctx context.Context) (httpapi.AppriseSettings, error) {
	address, username, err := s.store.LoadAppriseSettings(ctx)
	if err != nil {
		return httpapi.AppriseSettings{}, err
	}
	rich, err := s.store.LoadAppriseRichSettings(ctx)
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
	result.RichAvailable = s.env.AppriseRichTemplateDir != ""
	result.RichEnabled = rich.Enabled
	result.DisabledEvents = eventNames(rich.DisabledEvents)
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
	if input.RichEnabled != nil || input.DisabledEvents != nil {
		if err := s.saveRich(ctx, actor, input); err != nil {
			return httpapi.AppriseSettings{}, err
		}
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

// appriseRouteTimeout bounds one read or save of the route, including the read
// that confirms a save.
const appriseRouteTimeout = 20 * time.Second

func (s appriseSettingsService) routeClient() (*apprise.Client, error) {
	c := s.routes.appriseClient()
	if c == nil {
		return nil, httpapi.ErrAppriseNotConfigured
	}
	return c, nil
}

func appriseDestinationsOf(route apprise.Route) (httpapi.AppriseDestinations, error) {
	result := httpapi.AppriseDestinations{Revision: route.Revision(), Destinations: []apprise.Destination{}}
	if !route.Editable() {
		return result, nil
	}
	list, err := route.Destinations()
	if err != nil {
		return httpapi.AppriseDestinations{}, err
	}
	result.Editable, result.Destinations = true, list
	return result, nil
}

// AppriseDestinations reads the route. A route Requestarr cannot edit safely is
// reported as not editable, with no destinations listed.
func (s appriseSettingsService) AppriseDestinations(ctx context.Context) (httpapi.AppriseDestinations, error) {
	c, err := s.routeClient()
	if err != nil {
		return httpapi.AppriseDestinations{}, err
	}
	ctx, cancel := context.WithTimeout(ctx, appriseRouteTimeout)
	defer cancel()
	route, err := c.GetRoute(ctx)
	if err != nil {
		return httpapi.AppriseDestinations{}, err
	}
	return appriseDestinationsOf(route)
}

// changeRoute is the one path every destination change takes: read the route,
// refuse if it is not the one the person loaded or cannot be edited safely,
// audit the attempt, then save it and read it back. The read and the save are
// two requests, so another client can still change the route between them.
func (s appriseSettingsService) changeRoute(ctx context.Context, actor, action, revision string, edit func(apprise.Route) (apprise.Route, error)) (httpapi.AppriseDestinations, error) {
	c, err := s.routeClient()
	if err != nil {
		return httpapi.AppriseDestinations{}, err
	}
	ctx, cancel := context.WithTimeout(ctx, appriseRouteTimeout)
	defer cancel()
	before, err := c.GetRoute(ctx)
	if err != nil {
		return httpapi.AppriseDestinations{}, err
	}
	if !before.Editable() {
		return httpapi.AppriseDestinations{}, apprise.ErrRouteUnsupported
	}
	if before.Revision() != revision {
		return httpapi.AppriseDestinations{}, apprise.ErrRouteChanged
	}
	after, err := edit(before)
	if err != nil {
		return httpapi.AppriseDestinations{}, err
	}
	// The attempt is recorded first, so a save that turns out uncertain is
	// still on the record. The row holds the actor and action, never a URL.
	if err := s.store.RecordAppriseDestinationChange(ctx, actor, action); err != nil {
		return httpapi.AppriseDestinations{}, err
	}
	if err := c.PutRoute(ctx, before, after); err != nil {
		return httpapi.AppriseDestinations{}, err
	}
	return appriseDestinationsOf(after)
}

func (s appriseSettingsService) AddAppriseDestination(ctx context.Context, actor, revision, serviceURL string) (httpapi.AppriseDestinations, error) {
	return s.changeRoute(ctx, actor, "add", revision, func(r apprise.Route) (apprise.Route, error) { return r.WithDestination(serviceURL) })
}

func (s appriseSettingsService) RemoveAppriseDestination(ctx context.Context, actor, revision, id string) (httpapi.AppriseDestinations, error) {
	return s.changeRoute(ctx, actor, "remove", revision, func(r apprise.Route) (apprise.Route, error) { return r.WithoutDestination(id) })
}

// saveRich applies the Discord timeline choices. Turning rich messages on needs
// the templates mounted in the Apprise server, so it is refused without them.
func (s appriseSettingsService) saveRich(ctx context.Context, actor string, input httpapi.AppriseSettingsInput) error {
	current, err := s.store.LoadAppriseRichSettings(ctx)
	if err != nil {
		return err
	}
	if input.RichEnabled != nil {
		if *input.RichEnabled && s.env.AppriseRichTemplateDir == "" {
			return httpapi.ErrInvalidAppriseSettings
		}
		current.Enabled = *input.RichEnabled
	}
	if input.DisabledEvents != nil {
		current.DisabledEvents = make([]notifications.RichKind, 0, len(*input.DisabledEvents))
		for _, name := range *input.DisabledEvents {
			current.DisabledEvents = append(current.DisabledEvents, notifications.RichKind(name))
		}
	}
	if err := current.Validate(); err != nil {
		return httpapi.ErrInvalidAppriseSettings
	}
	return s.store.SaveAppriseRichSettings(ctx, actor, current)
}

func eventNames(kinds []notifications.RichKind) []string {
	out := make([]string, 0, len(kinds))
	for _, k := range kinds {
		out = append(out, string(k))
	}
	return out
}
