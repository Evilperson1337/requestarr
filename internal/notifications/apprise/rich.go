package apprise

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"sort"
	"strings"

	"github.com/evilperson1337/requestarr/internal/notifications"
)

// discordLine is one saved destination of the Discord kind. Group 1 holds an
// optional "tag=" prefix that must be kept; group 2 is the service URL.
var discordLine = regexp.MustCompile(`^((?:[A-Za-z0-9_\-., ]+=)?)(discord://\S+)$`)

// sendRich delivers a rich event by reading the saved route and posting it
// statelessly. The Discord destinations get the approved template and tokens;
// every other destination gets the plain title and body in a second request.
//
// It reports handled=false, before anything is sent, when the route cannot be
// read or has no Discord destination. The caller then sends plain text through
// the stored route as before. Once a request is posted, its outcome is final.
func (c *Client) sendRich(ctx context.Context, msg notifications.Message) (handled bool, err error) {
	tl, err := BuildTimeline(*msg.Rich, c.PublicURL)
	if err != nil {
		return false, nil
	}
	route, err := c.GetRoute(ctx)
	if err != nil || route.Config == "" || !route.Editable() {
		return false, nil
	}
	lines, ok := parseRoute(route.Config)
	if !ok {
		return false, nil
	}
	var discord, others []string
	for _, line := range lines {
		if !line.destination {
			continue
		}
		raw := strings.TrimSpace(line.raw)
		m := discordLine.FindStringSubmatch(raw)
		if m == nil {
			others = append(others, raw)
			continue
		}
		rewritten, ok := richDiscordURL(m[1], m[2], c.RichTemplateDir, tl)
		if !ok {
			return false, nil
		}
		discord = append(discord, rewritten)
	}
	if len(discord) == 0 {
		return false, nil
	}
	// Other destinations first: if they fail, nothing has reached Discord yet.
	if len(others) > 0 {
		if err := c.postStateless(ctx, others, msg.Title, msg.Body); err != nil {
			return true, err
		}
	}
	return true, c.postStateless(ctx, discord, tl.Title, tl.Body)
}

// richDiscordURL returns one Discord destination with the owned parameters set:
// the packaged template and its ":name" tokens. Any template or ":" parameter
// already on the line is replaced; everything else is kept as written. Values
// are encoded for the URL, and Apprise applies its own JSON escaping later.
func richDiscordURL(prefix, serviceURL, templateDir string, tl Timeline) (string, bool) {
	if templateDir == "" || !strings.HasPrefix(templateDir, "/") {
		return "", false
	}
	base, query, _ := strings.Cut(serviceURL, "?")
	if strings.Contains(base, "#") {
		return "", false
	}
	var kept []string
	for _, part := range strings.Split(query, "&") {
		if part == "" {
			continue
		}
		key, _, _ := strings.Cut(part, "=")
		if key == "template" || strings.HasPrefix(key, ":") {
			continue
		}
		kept = append(kept, part)
	}
	kept = append(kept, "template="+queryValue(templateDir+"/"+tl.Template))
	names := make([]string, 0, len(tl.Tokens))
	for name := range tl.Tokens {
		names = append(names, name)
	}
	sort.Strings(names)
	for _, name := range names {
		kept = append(kept, ":"+name+"="+queryValue(tl.Tokens[name]))
	}
	return prefix + base + "?" + strings.Join(kept, "&"), true
}

// queryValue percent-encodes a value. Spaces become %20 rather than "+", which
// every query parser reads the same way.
func queryValue(s string) string {
	return strings.ReplaceAll(url.QueryEscape(s), "+", "%20")
}

// postStateless sends one message to explicit destinations. The saved
// configuration key travels only as the scope header, as Apprise API expects
// for stateless sends.
func (c *Client) postStateless(ctx context.Context, urls []string, title, body string) error {
	if c.ConfigKey == "" {
		return errors.New("Apprise configuration key is required")
	}
	payload, err := json.Marshal(map[string]any{"urls": urls, "title": title, "body": body, "type": "info"})
	if err != nil {
		return err
	}
	req, err := c.requestAt(ctx, "notify", payload)
	if err != nil {
		return err
	}
	req.Header.Set(configKeyHeader, c.ConfigKey)
	resp, err := c.HTTP.Do(req)
	if err != nil {
		return deliveryError{"Apprise delivery request failed", ErrDeliveryUncertain}
	}
	defer resp.Body.Close()
	if _, err := io.Copy(io.Discard, io.LimitReader(resp.Body, 64<<10)); err != nil {
		return deliveryError{"Apprise response read failed", ErrDeliveryUncertain}
	}
	return deliveryStatus(resp.StatusCode)
}

const configKeyHeader = "X-Apprise-Config-Key"

// deliveryStatus maps an Apprise API status to the delivery outcome, the same
// way for plain and rich sends.
func deliveryStatus(code int) error {
	switch {
	case code >= 200 && code < 300:
		return nil
	case code == http.StatusFailedDependency || code >= 500:
		return deliveryError{fmt.Sprintf("Apprise returned HTTP %d", code), ErrDeliveryUncertain}
	}
	return deliveryError{fmt.Sprintf("Apprise returned HTTP %d", code), ErrDeliveryRejected}
}

// requestAt is request for an action with no key in the path, such as stateless
// notify. The login is the same as for every other Apprise call.
func (c *Client) requestAt(ctx context.Context, action string, payload []byte) (*http.Request, error) {
	base, err := url.Parse(strings.TrimRight(c.BaseURL, "/"))
	if err != nil || !ValidAddress(c.BaseURL, c.privateHosts) {
		return nil, errors.New("invalid Apprise service URL")
	}
	if c.HTTP == nil {
		return nil, errors.New("Apprise HTTP client is required")
	}
	endpoint := *base
	endpoint.Path = strings.TrimRight(base.Path, "/") + "/" + action
	endpoint.RawPath = strings.TrimRight(base.EscapedPath(), "/") + "/" + action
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
