package apprise

import (
	"context"
	"errors"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"strings"
	"time"

	"github.com/evilperson1337/requestarr/internal/config"
)

var errUnsafeAddress = errors.New("unsafe Apprise service address")

// ValidAddress checks the syntax and transport rules. The dialer additionally
// checks the resolved IP addresses; the hostname alone is not a trust boundary.
func ValidAddress(raw string, hosts config.PrivateHosts) bool {
	if len(raw) == 0 || len(raw) > 2048 || strings.TrimSpace(raw) != raw || strings.ContainsAny(raw, "\x00\r\n") {
		return false
	}
	u, err := url.Parse(raw)
	return err == nil && u.Hostname() != "" && u.User == nil && u.RawQuery == "" && u.Fragment == "" && u.Opaque == "" &&
		(u.Scheme == "https" || u.Scheme == "http" && hosts.Contains(u.Hostname()))
}

// NewHTTPClient pins each connection to validated DNS answers and does not use
// a proxy or follow redirects that could forward credentials elsewhere.
func NewHTTPClient(base string, hosts config.PrivateHosts) *http.Client {
	return newHTTPClient(base, hosts, net.DefaultResolver.LookupNetIP)
}

func newHTTPClient(base string, hosts config.PrivateHosts, lookup func(context.Context, string, string) ([]netip.Addr, error)) *http.Client {
	u, err := url.Parse(base)
	if err != nil || !ValidAddress(base, hosts) {
		return &http.Client{Timeout: 10 * time.Second, Transport: rejectingTransport{}}
	}
	host := strings.ToLower(u.Hostname())
	dialer := &net.Dialer{Timeout: 10 * time.Second, KeepAlive: 30 * time.Second}
	transport := &http.Transport{
		Proxy:                  nil,
		DisableKeepAlives:      true,
		TLSHandshakeTimeout:    10 * time.Second,
		ResponseHeaderTimeout:  10 * time.Second,
		MaxResponseHeaderBytes: 64 << 10,
		DialContext: func(ctx context.Context, network, address string) (net.Conn, error) {
			requestedHost, port, err := net.SplitHostPort(address)
			if err != nil || !strings.EqualFold(requestedHost, host) {
				return nil, errUnsafeAddress
			}
			ips, err := lookup(ctx, "ip", requestedHost)
			if err != nil || len(ips) == 0 {
				return nil, errUnsafeAddress
			}
			for _, ip := range ips {
				ip = ip.Unmap()
				if !safeAddress(ip, u.Scheme, host, hosts) {
					return nil, errUnsafeAddress
				}
			}
			for _, ip := range ips {
				conn, err := dialer.DialContext(ctx, network, net.JoinHostPort(ip.String(), port))
				if err == nil {
					return conn, nil
				}
				if ctx.Err() != nil {
					break
				}
			}
			return nil, errUnsafeAddress
		},
	}
	return &http.Client{Timeout: 10 * time.Second, Transport: transport, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
}

type rejectingTransport struct{}

func (rejectingTransport) RoundTrip(*http.Request) (*http.Response, error) {
	return nil, errUnsafeAddress
}

func safeAddress(ip netip.Addr, scheme, host string, hosts config.PrivateHosts) bool {
	if !ip.IsValid() || ip.IsUnspecified() || ip.IsMulticast() || ip.IsLinkLocalUnicast() || ip.Zone() != "" {
		return false
	}
	if hosts.Contains(host) && hosts.Contains(ip.String()) {
		return true
	}
	if ip.IsPrivate() || ip.IsLoopback() {
		return false
	}
	if !ip.IsGlobalUnicast() || scheme != "https" {
		return false
	}
	// Documentation, benchmark, reserved and translation ranges are not public
	// destinations even when Go describes them as global unicast.
	for _, raw := range []string{"0.0.0.0/8", "100.64.0.0/10", "192.0.0.0/24", "192.0.2.0/24", "198.18.0.0/15", "198.51.100.0/24", "203.0.113.0/24", "240.0.0.0/4", "64:ff9b::/96", "64:ff9b:1::/48", "100::/64", "2001::/23", "2001:db8::/32", "2002::/16"} {
		if netip.MustParsePrefix(raw).Contains(ip) {
			return false
		}
	}
	return !ip.Is6() || netip.MustParsePrefix("2000::/3").Contains(ip)
}
