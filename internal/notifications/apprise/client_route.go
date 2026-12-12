package apprise

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net/http"
	"strings"
)

// A route is read with POST /get/{key} and replaced whole with POST /add/{key};
// Apprise API has no way to change one destination or to save only if the route
// is unchanged. See D051.
var (
	// ErrRouteAuth means Apprise refused the API login. Nothing changed.
	ErrRouteAuth = errors.New("Apprise rejected the API credentials")
	// ErrRouteUnavailable means the route could not be read.
	ErrRouteUnavailable = errors.New("Apprise could not be reached")
	// ErrRouteNotStored means this Apprise server keeps no stored configuration.
	ErrRouteNotStored = errors.New("this Apprise server does not offer stored configuration")
	// ErrRouteRefused means Apprise refused the new configuration. Nothing changed.
	ErrRouteRefused = errors.New("Apprise refused the configuration")
	// ErrSaveUncertain means the save may or may not have been applied.
	ErrSaveUncertain = errors.New("the Apprise save may or may not have applied")
	// ErrSaveNotVerified means Apprise reported success but the route read back
	// is not the one that was written.
	ErrSaveNotVerified = errors.New("Apprise did not keep the configuration that was saved")
)

const maxRouteBody = 256 << 10

// GetRoute reads the stored route. A key with nothing saved is an empty text route.
func (c *Client) GetRoute(ctx context.Context) (Route, error) {
	req, err := c.request(ctx, "get", nil)
	if err != nil {
		return Route{}, err
	}
	resp, err := c.HTTP.Do(req)
	if err != nil {
		return Route{}, ErrRouteUnavailable
	}
	defer resp.Body.Close()
	switch {
	case resp.StatusCode == http.StatusNoContent:
		return Route{Format: "text"}, nil
	case resp.StatusCode == http.StatusUnauthorized || resp.StatusCode == http.StatusForbidden:
		return Route{}, ErrRouteAuth
	case resp.StatusCode >= 500:
		return Route{}, ErrRouteUnavailable
	case resp.StatusCode != http.StatusOK:
		return Route{}, ErrRouteNotStored
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, maxRouteBody+1))
	if err != nil || len(body) > maxRouteBody {
		return Route{}, ErrRouteUnavailable
	}
	media, _, _ := mime.ParseMediaType(resp.Header.Get("Content-Type"))
	if strings.HasSuffix(media, "json") {
		var in struct {
			Format string `json:"format"`
			Config string `json:"config"`
		}
		if json.Unmarshal(body, &in) != nil {
			return Route{}, ErrRouteUnavailable
		}
		return Route{Format: strings.ToLower(in.Format), Config: in.Config}, nil
	}
	// An older Apprise API answers with the raw text and names the format in the type.
	format := "text"
	if strings.Contains(media, "yaml") {
		format = "yaml"
	}
	return Route{Format: format, Config: string(body)}, nil
}

// PutRoute replaces the stored route with the given plain-text one, then reads
// it back. An Apprise that reports success but keeps something else is caught
// here, and the route that was there is written back.
func (c *Client) PutRoute(ctx context.Context, before, after Route) error {
	if err := c.putRoute(ctx, after); err != nil {
		return err
	}
	saved, err := c.GetRoute(ctx)
	if err != nil {
		return ErrSaveUncertain
	}
	if saved.Format != "text" || saved.Config != after.Config {
		if c.putRoute(ctx, before) != nil {
			return ErrSaveUncertain
		}
		return ErrSaveNotVerified
	}
	return nil
}

func (c *Client) putRoute(ctx context.Context, route Route) error {
	payload, err := json.Marshal(map[string]string{"config": route.Config, "format": "text"})
	if err != nil {
		return err
	}
	req, err := c.request(ctx, "add", payload)
	if err != nil {
		return err
	}
	resp, err := c.HTTP.Do(req)
	if err != nil {
		return ErrSaveUncertain
	}
	defer resp.Body.Close()
	if _, err := io.Copy(io.Discard, io.LimitReader(resp.Body, 64<<10)); err != nil {
		return ErrSaveUncertain
	}
	switch {
	case resp.StatusCode >= 200 && resp.StatusCode < 300:
		return nil
	case resp.StatusCode == http.StatusUnauthorized || resp.StatusCode == http.StatusForbidden:
		return ErrRouteAuth
	case resp.StatusCode >= 500:
		return ErrSaveUncertain
	}
	return ErrRouteRefused
}
