package apprise

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/url"
	"strings"

	"github.com/evilperson1337/requestarr/internal/config"
	"github.com/evilperson1337/requestarr/internal/notifications"
)

// ErrDeliveryRejected means Apprise refused the request, so nothing was sent.
// ErrDeliveryUncertain means the outcome is unknown: the request may have been
// accepted, or only some destinations received it. Neither is retried here.
var (
	ErrDeliveryRejected  = errors.New("Apprise rejected the notification")
	ErrDeliveryUncertain = errors.New("Apprise delivery outcome is uncertain")
)

// deliveryError keeps the fixed message a caller logs and lets errors.Is find
// which of the two outcomes it was.
type deliveryError struct {
	message string
	outcome error
}

func (e deliveryError) Error() string        { return e.message }
func (e deliveryError) Is(target error) bool { return target == e.outcome }

type Client struct {
	BaseURL, ConfigKey string
	Username, Password string
	HTTP               *http.Client
	privateHosts       config.PrivateHosts
	// RichTemplateDir is where the packaged Discord templates are mounted inside
	// the Apprise server. Empty turns rich delivery off. PublicURL is the
	// Requestarr address used for links in rich messages.
	RichTemplateDir string
	PublicURL       string
	// Rich holds the saved choices: whether rich delivery is on, and which events
	// are switched off.
	Rich notifications.RichSettings
}

func (*Client) String() string         { return "apprise.Client{[redacted]}" }
func (c *Client) GoString() string     { return c.String() }
func (c *Client) LogValue() slog.Value { return slog.StringValue(c.String()) }

func New(baseURL, configKey string) *Client {
	return NewWithPolicy(baseURL, configKey, config.PrivateHosts{})
}

func NewWithPolicy(baseURL, configKey string, hosts config.PrivateHosts) *Client {
	return &Client{BaseURL: baseURL, ConfigKey: configKey, privateHosts: hosts, HTTP: NewHTTPClient(baseURL, hosts)}
}
func (c *Client) Name() string { return "apprise" }

// request builds one POST to {address}/{action}/{key}, with the Basic login when
// one is saved. Callers check the connection settings first.
func (c *Client) request(ctx context.Context, action string, payload []byte) (*http.Request, error) {
	base, err := url.Parse(strings.TrimRight(c.BaseURL, "/"))
	if err != nil || !ValidAddress(c.BaseURL, c.privateHosts) {
		return nil, errors.New("invalid Apprise service URL")
	}
	if c.ConfigKey == "" {
		return nil, errors.New("Apprise configuration key is required")
	}
	if c.HTTP == nil {
		return nil, errors.New("Apprise HTTP client is required")
	}
	endpoint := *base
	endpoint.Path = strings.TrimRight(base.Path, "/") + "/" + action + "/" + c.ConfigKey
	endpoint.RawPath = strings.TrimRight(base.EscapedPath(), "/") + "/" + action + "/" + url.PathEscape(c.ConfigKey)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint.String(), bytes.NewReader(payload))
	if err != nil {
		return nil, errors.New("could not create Apprise request")
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json")
	req.Header.Set("User-Agent", "Requestarr/1.0")
	if c.Username != "" || c.Password != "" {
		req.SetBasicAuth(c.Username, c.Password)
	}
	return req, nil
}

func (c *Client) Send(ctx context.Context, msg notifications.Message) error {
	if msg.Title == "" || len(msg.Title) > 512 || len(msg.Body) > 2048 {
		return errors.New("invalid Apprise message")
	}
	if msg.Rich != nil {
		// A switched-off event is not sent. It is reported as done, so the outbox
		// does not retry it, and no destination receives it.
		if c.Rich.Disabled(msg.Rich.Kind) {
			return nil
		}
		if c.Rich.Enabled && c.RichTemplateDir != "" {
			if handled, err := c.sendRich(ctx, msg); handled {
				return err
			}
		}
	}
	payload, err := json.Marshal(map[string]string{"title": msg.Title, "body": msg.Body, "type": "info"})
	if err != nil {
		return err
	}
	req, err := c.request(ctx, "notify", payload)
	if err != nil {
		return err
	}
	resp, err := c.HTTP.Do(req)
	if err != nil {
		return deliveryError{"Apprise delivery request failed", ErrDeliveryUncertain}
	}
	defer resp.Body.Close()
	if _, err = io.Copy(io.Discard, io.LimitReader(resp.Body, 64<<10)); err != nil {
		return deliveryError{"Apprise response read failed", ErrDeliveryUncertain}
	}
	switch {
	case resp.StatusCode >= 200 && resp.StatusCode < 300:
		return nil
	case resp.StatusCode == http.StatusFailedDependency || resp.StatusCode >= 500:
		// Apprise answers 424 when some or all destinations failed, and a 5xx
		// does not say whether any were reached.
		return deliveryError{fmt.Sprintf("Apprise returned HTTP %d", resp.StatusCode), ErrDeliveryUncertain}
	}
	return deliveryError{fmt.Sprintf("Apprise returned HTTP %d", resp.StatusCode), ErrDeliveryRejected}
}
