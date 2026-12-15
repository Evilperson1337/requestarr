package config

import (
	"errors"
	"fmt"
	"github.com/evilperson1337/requestarr/internal/notifications"
	"log/slog"
	"net"
	"net/url"
	"os"
	"slices"
	"strconv"
	"strings"
	"unicode"

	"github.com/evilperson1337/requestarr/internal/auth/password"
	"github.com/evilperson1337/requestarr/internal/domain"
	"github.com/evilperson1337/requestarr/internal/secrets"
	"github.com/evilperson1337/requestarr/internal/sources"
)

type Config struct {
	DevelopmentLogs bool
	devLogsInvalid  bool
	// dbPartsProblem is why REQUESTARR_DB_* could not be turned into DatabaseURL.
	// It names variables only, never values.
	dbPartsProblem string
	Environment    string
	HTTPAddr       string
	PublicURL      string
	// DevAllowedOrigins is an explicit, development-only list of extra browser
	// origins accepted by the CSRF origin check. Origins never include paths.
	DevAllowedOrigins []string
	LogLevelRaw       string
	DatabaseURL       string
	OIDCIssuer        string
	OIDCClientID      string
	OIDCClientSecret  string
	SessionHMACSecret string
	// AdminPassword is the optional initial password of the built-in local
	// administrator (D040). It is a secret: never log or print it.
	AdminPassword string
	// TrustedProxies is the raw REQUESTARR_TRUSTED_PROXIES: comma-separated
	// CIDRs or addresses of reverse proxies whose X-Forwarded-For is believed.
	// Empty by default (D040).
	TrustedProxies   string
	TMDBReadToken    string
	IGDBClientID     string
	IGDBClientSecret string
	// AudibleRegion is the marketplace assumed for a bare ASIN (D031); "us" when unset.
	AudibleRegion        string
	JellyfinURL          string
	JellyfinAPIKey       string
	PlexURL              string
	PlexToken            string
	RommURL              string
	RommToken            string
	NavidromeURL         string
	NavidromeUsername    string
	NavidromePassword    string
	AudiobookshelfURL    string
	AudiobookshelfAPIKey string
	AppriseURL           string
	AppriseConfigKey     string
	AppriseUsername      string
	ApprisePassword      string
	// AppriseRichTemplateDir is where the packaged Discord templates are mounted
	// inside the Apprise server. Empty leaves rich Discord messages off.
	AppriseRichTemplateDir string
	// AppriseRich holds the saved Discord timeline choices (on/off and event toggles).
	AppriseRich notifications.RichSettings
	// SecretsKey is the master key for stored secrets (D024). Optional.
	SecretsKey string
	// HTTPAllowedNetworks extends the built-in private-host list for library
	// Source URLs (D033): comma-separated CIDRs and hostname suffixes.
	HTTPAllowedNetworks string
	// parsedNetworks is HTTPAllowedNetworks parsed once by
	// SetHTTPAllowedNetworks; nil when the setting is empty.
	parsedNetworks *parsedNetworks
}

func FromEnv() Config {
	devLogs, devLogsErr := strconv.ParseBool(env("REQUESTARR_DEV_LOGS", "false"))
	c := Config{
		DevelopmentLogs:        devLogs,
		devLogsInvalid:         devLogsErr != nil,
		Environment:            env("REQUESTARR_ENV", "development"),
		HTTPAddr:               env("REQUESTARR_HTTP_ADDR", ":8080"),
		PublicURL:              env("REQUESTARR_PUBLIC_URL", "http://localhost:8080"),
		DevAllowedOrigins:      commaSeparated(os.Getenv("REQUESTARR_DEV_ALLOWED_ORIGINS")),
		LogLevelRaw:            env("REQUESTARR_LOG_LEVEL", "info"),
		DatabaseURL:            env("REQUESTARR_DATABASE_URL", ""),
		OIDCIssuer:             os.Getenv("REQUESTARR_OIDC_ISSUER"),
		OIDCClientID:           os.Getenv("REQUESTARR_OIDC_CLIENT_ID"),
		OIDCClientSecret:       os.Getenv("REQUESTARR_OIDC_CLIENT_SECRET"),
		SessionHMACSecret:      os.Getenv("REQUESTARR_SESSION_HMAC_SECRET"),
		AdminPassword:          os.Getenv("REQUESTARR_ADMIN_PASSWORD"),
		TrustedProxies:         os.Getenv("REQUESTARR_TRUSTED_PROXIES"),
		TMDBReadToken:          os.Getenv("REQUESTARR_TMDB_READ_TOKEN"),
		IGDBClientID:           os.Getenv("REQUESTARR_IGDB_CLIENT_ID"),
		IGDBClientSecret:       os.Getenv("REQUESTARR_IGDB_CLIENT_SECRET"),
		AudibleRegion:          strings.ToLower(strings.TrimSpace(os.Getenv("REQUESTARR_AUDIBLE_REGION"))),
		AppriseURL:             os.Getenv("REQUESTARR_APPRISE_URL"),
		AppriseConfigKey:       os.Getenv("REQUESTARR_APPRISE_CONFIG_KEY"),
		AppriseUsername:        os.Getenv("REQUESTARR_APPRISE_USERNAME"),
		ApprisePassword:        os.Getenv("REQUESTARR_APPRISE_PASSWORD"),
		AppriseRichTemplateDir: strings.TrimSpace(os.Getenv("REQUESTARR_APPRISE_RICH_TEMPLATE_DIR")),
		SecretsKey:             os.Getenv(secrets.MasterKeyEnv),
	}
	if c.DatabaseURL == "" {
		c.DatabaseURL, c.dbPartsProblem = databaseURLFromParts()
	}
	c.SetHTTPAllowedNetworks(os.Getenv(httpAllowedNetworksEnv))
	for _, kind := range sources.All() {
		*c.LibraryURL(kind.Slug) = os.Getenv(kind.URLEnv)
		for _, credential := range kind.Credentials {
			*c.LibraryCredential(kind.Slug, credential.Role) = os.Getenv(credential.Env)
		}
	}
	return c
}

// libraryRefs points at one Source kind's Config fields. A nil field means the
// kind has no such credential.
type libraryRefs struct{ URL, Token, Username, Password *string }

// libraryFields is the one place the per-kind Config fields are named.
func (c *Config) libraryFields(slug string) libraryRefs {
	switch slug {
	case "jellyfin":
		return libraryRefs{URL: &c.JellyfinURL, Token: &c.JellyfinAPIKey}
	case "plex":
		return libraryRefs{URL: &c.PlexURL, Token: &c.PlexToken}
	case "romm":
		return libraryRefs{URL: &c.RommURL, Token: &c.RommToken}
	case "navidrome":
		return libraryRefs{URL: &c.NavidromeURL, Username: &c.NavidromeUsername, Password: &c.NavidromePassword}
	case "audiobookshelf":
		return libraryRefs{URL: &c.AudiobookshelfURL, Token: &c.AudiobookshelfAPIKey}
	}
	panic("config: unknown Source kind " + slug)
}

// LibraryURL returns the configured URL field of a Source kind. It panics on a
// slug that is not in the sources registry, which is a programming error.
func (c *Config) LibraryURL(slug string) *string { return c.libraryFields(slug).URL }

// LibraryCredential returns the configured value of a Source kind's credential
// field. It panics when the kind has no such field.
func (c *Config) LibraryCredential(slug string, role sources.Role) *string {
	refs := c.libraryFields(slug)
	var field *string
	switch role {
	case sources.RoleToken:
		field = refs.Token
	case sources.RoleUsername:
		field = refs.Username
	case sources.RolePassword:
		field = refs.Password
	}
	if field == nil {
		panic("config: " + slug + " has no " + string(role) + " credential")
	}
	return field
}

// LibraryProblems is librarySourceProblems for one Source slug, so a single
// Source can be checked (and applied) without validating the rest.
func (c Config) LibraryProblems(slug string) []string {
	kind, ok := sources.Lookup(slug)
	if !ok {
		return []string{"unknown library source"}
	}
	return c.librarySourceProblems(kind)
}

// librarySourceProblems enforces that a Source's URL and every Credential field
// are configured together, and that a configured URL is a valid origin.
func (c Config) librarySourceProblems(kind sources.Kind) []string {
	url, set := *c.LibraryURL(kind.Slug), *c.LibraryURL(kind.Slug) != ""
	names := []string{kind.URLEnv}
	for _, credential := range kind.Credentials {
		names = append(names, credential.Env)
		if *c.LibraryCredential(kind.Slug, credential.Role) != "" {
			set = true
		}
	}
	if !set {
		return nil
	}
	complete := url != ""
	for _, credential := range kind.Credentials {
		complete = complete && *c.LibraryCredential(kind.Slug, credential.Role) != ""
	}
	if !complete {
		return []string{joinNames(names) + " must be configured together"}
	}
	return c.sourceURLProblems(kind.URLEnv, url)
}

// joinNames renders "A and B" or "A, B, and C".
func joinNames(names []string) string {
	if len(names) == 2 {
		return names[0] + " and " + names[1]
	}
	return strings.Join(names[:len(names)-1], ", ") + ", and " + names[len(names)-1]
}

// ValidateBootstrap checks only what is needed to open the database and read
// stored secrets. The full Validate runs afterwards, once stored secrets have
// been resolved into the Config (D024).
func (c Config) ValidateBootstrap() error {
	var problems []string
	if c.DatabaseURL == "" {
		problems = append(problems, c.databaseProblem())
	}
	problems = append(problems, c.secretsKeyProblems()...)
	problems = append(problems, c.httpAllowedNetworksProblems()...)
	if c.AudibleRegion != "" && !domain.AudibleRegion(c.AudibleRegion).Valid() {
		problems = append(problems, "REQUESTARR_AUDIBLE_REGION must be one of us, ca, uk, au, fr, de, jp, it, in, es")
	}
	problems = append(problems, c.developmentLogsProblems()...)
	problems = append(problems, c.adminPasswordProblems()...)
	if _, err := ParseTrustedProxies(c.TrustedProxies); err != nil {
		problems = append(problems, err.Error())
	}
	if len(problems) > 0 {
		return errors.New(strings.Join(problems, "; "))
	}
	return nil
}

// adminPasswordProblems names the variable and never repeats its value.
func (c Config) adminPasswordProblems() []string {
	if c.AdminPassword != "" && !password.ValidLength(c.AdminPassword) {
		return []string{fmt.Sprintf("REQUESTARR_ADMIN_PASSWORD must be %d to %d characters", password.MinLength, password.MaxLength)}
	}
	return nil
}

func (c Config) developmentLogsProblems() []string {
	if c.devLogsInvalid {
		return []string{"REQUESTARR_DEV_LOGS must be a boolean"}
	}
	if c.DevelopmentLogs && c.Environment != "development" {
		return []string{"REQUESTARR_DEV_LOGS is only permitted in development"}
	}
	return nil
}

func (c Config) secretsKeyProblems() []string {
	if c.SecretsKey == "" {
		return nil
	}
	if _, err := secrets.ParseMasterKey(c.SecretsKey); err != nil {
		return []string{err.Error()}
	}
	return nil
}

// sourceURLProblems validates an operator-configured library Source URL: an
// origin without credentials, path, query or fragment, over https outside development.
func (c Config) sourceURLProblems(name, raw string) []string {
	u, err := url.Parse(raw)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" || u.User != nil || u.RawQuery != "" || u.Fragment != "" || (u.Path != "" && u.Path != "/") {
		return []string{name + " must be an absolute http(s) origin without credentials, path, query, or fragment"}
	}
	if c.Environment != "" && c.Environment != "development" && u.Scheme != "https" {
		if !c.PrivateHosts().Contains(u.Hostname()) {
			return []string{name + " must use https outside development, unless the host is on a private network (use https, or add the network to " + httpAllowedNetworksEnv + ")"}
		}
	}
	return nil
}

func (c Config) Validate() error {
	var problems []string
	problems = append(problems, c.developmentLogsProblems()...)

	if c.DatabaseURL == "" {
		problems = append(problems, c.databaseProblem())
	}
	problems = append(problems, c.secretsKeyProblems()...)
	problems = append(problems, c.httpAllowedNetworksProblems()...)
	for _, kind := range sources.All() {
		problems = append(problems, c.librarySourceProblems(kind)...)
	}
	if (c.AppriseURL == "") != (c.AppriseConfigKey == "") {
		problems = append(problems, "REQUESTARR_APPRISE_URL and REQUESTARR_APPRISE_CONFIG_KEY must be configured together")
	} else if c.AppriseURL != "" {
		u, err := url.Parse(c.AppriseURL)
		if err != nil || (u.Scheme != "https" && !(u.Scheme == "http" && c.PrivateHosts().Contains(u.Hostname()))) || u.Host == "" || u.User != nil || u.RawQuery != "" || u.Fragment != "" {
			problems = append(problems, "REQUESTARR_APPRISE_URL must be an absolute https URL (or local http in development), without credentials, query, or fragment")
		}
		if len(c.AppriseConfigKey) > 256 || strings.TrimSpace(c.AppriseConfigKey) != c.AppriseConfigKey {
			problems = append(problems, "REQUESTARR_APPRISE_CONFIG_KEY is invalid")
		}
	}
	if c.AppriseRichTemplateDir != "" && !validRichTemplateDir(c.AppriseRichTemplateDir) {
		problems = append(problems, "REQUESTARR_APPRISE_RICH_TEMPLATE_DIR must be an absolute path without spaces, quotes or '..'")
	}
	if c.PublicURL == "" || !validPublicURL(c.PublicURL) {
		problems = append(problems, "REQUESTARR_PUBLIC_URL must be an absolute http(s) origin without path, credentials, query, or fragment")
	}
	if len(c.DevAllowedOrigins) > 0 {
		if c.Environment != "development" {
			problems = append(problems, "REQUESTARR_DEV_ALLOWED_ORIGINS is only supported in development")
		}
		public, publicErr := url.Parse(c.PublicURL)
		if publicErr == nil && public.Scheme != "http" {
			problems = append(problems, "REQUESTARR_DEV_ALLOWED_ORIGINS requires an http REQUESTARR_PUBLIC_URL")
		}
		for _, origin := range c.DevAllowedOrigins {
			if !validHTTPOrigin(origin) {
				problems = append(problems, "each REQUESTARR_DEV_ALLOWED_ORIGINS entry must be an absolute http origin without credentials, path, query, or fragment")
				break
			}
			allowed, _ := url.Parse(origin)
			if publicErr == nil && public.Scheme == "http" && allowed.Port() != public.Port() {
				problems = append(problems, "REQUESTARR_DEV_ALLOWED_ORIGINS entries must use the same port as REQUESTARR_PUBLIC_URL")
				break
			}
		}
	}
	if c.Environment == "" || c.Environment == "development" {
		// Empty Environment is retained for direct Config construction in tests;
		// FromEnv always assigns an explicit environment.
	} else if strings.HasPrefix(c.PublicURL, "https://") {
		// HTTPS is required outside development.
	} else {
		problems = append(problems, "REQUESTARR_PUBLIC_URL must use https outside development")
	}
	{
		if c.OIDCIssuer != "" {
			u, err := url.Parse(c.OIDCIssuer)
			if err != nil || !(u.Scheme == "https" || (c.Environment == "development" && u.Scheme == "http" && isLoopbackHost(u.Hostname()))) || u.Host == "" || u.User != nil || u.RawQuery != "" || u.Fragment != "" {
				problems = append(problems, "REQUESTARR_OIDC_ISSUER must be an absolute https URL (http only for localhost in development) without credentials, query, or fragment")
			}
		}
		if len(c.SessionHMACSecret) < 32 {
			problems = append(problems, "REQUESTARR_SESSION_HMAC_SECRET must contain at least 32 bytes")
		}
	}

	_, port, err := net.SplitHostPort(c.HTTPAddr)
	if err != nil {
		problems = append(problems, "REQUESTARR_HTTP_ADDR must be in host:port form")
	} else if portNumber, err := strconv.Atoi(port); err != nil || portNumber < 1 || portNumber > 65535 {
		problems = append(problems, "REQUESTARR_HTTP_ADDR port must be a number between 1 and 65535")
	}

	switch strings.ToLower(c.LogLevelRaw) {
	case "debug", "info", "warn", "warning", "error":
	default:
		problems = append(problems, "REQUESTARR_LOG_LEVEL must be one of debug, info, warn, warning, or error")
	}

	if len(problems) > 0 {
		return errors.New(strings.Join(problems, "; "))
	}
	return nil
}

func validPublicURL(raw string) bool {
	u, err := url.Parse(raw)
	return err == nil && (u.Scheme == "http" || u.Scheme == "https") && u.Host != "" && u.User == nil && (u.Path == "" || u.Path == "/") && u.RawQuery == "" && u.Fragment == ""
}

func validHTTPOrigin(raw string) bool {
	u, err := url.Parse(raw)
	return err == nil && u.Scheme == "http" && u.Host != "" && u.User == nil && u.Path == "" && u.RawQuery == "" && u.Fragment == ""
}

func commaSeparated(raw string) []string {
	var values []string
	for _, value := range strings.Split(raw, ",") {
		if value = strings.TrimSpace(value); value != "" {
			values = append(values, value)
		}
	}
	return values
}

func (c Config) LogLevel() slog.Level {
	switch strings.ToLower(c.LogLevelRaw) {
	case "debug":
		return slog.LevelDebug
	case "warn", "warning":
		return slog.LevelWarn
	case "error":
		return slog.LevelError
	default:
		return slog.LevelInfo
	}
}

func env(key, fallback string) string {
	if value := os.Getenv(key); value != "" {
		return value
	}
	return fallback
}

// isLoopbackHost reports names that only reach the local machine; plain HTTP is
// tolerated for them in development.
func isLoopbackHost(host string) bool {
	return host == "localhost" || host == "127.0.0.1" || host == "::1"
}

// databaseProblem is the validation problem for an empty DatabaseURL.
func (c Config) databaseProblem() string {
	if c.dbPartsProblem != "" {
		return c.dbPartsProblem
	}
	return "database is not configured: set REQUESTARR_DATABASE_URL, or set REQUESTARR_DB_HOST, REQUESTARR_DB_NAME, REQUESTARR_DB_USER and REQUESTARR_DB_PASSWORD"
}

var sslModes = []string{"disable", "allow", "prefer", "require", "verify-ca", "verify-full"}

// databaseURLFromParts builds the connection URL from REQUESTARR_DB_*. It
// returns an empty URL and no problem when none of the parts is set. Problems
// name variables and never include a value.
func databaseURLFromParts() (string, string) {
	host, port := os.Getenv("REQUESTARR_DB_HOST"), os.Getenv("REQUESTARR_DB_PORT")
	name, user := os.Getenv("REQUESTARR_DB_NAME"), os.Getenv("REQUESTARR_DB_USER")
	password, sslmode := os.Getenv("REQUESTARR_DB_PASSWORD"), os.Getenv("REQUESTARR_DB_SSLMODE")
	if host == "" && port == "" && name == "" && user == "" && password == "" && sslmode == "" {
		return "", ""
	}
	var problems []string
	for _, required := range []struct{ env, value string }{
		{"REQUESTARR_DB_HOST", host}, {"REQUESTARR_DB_NAME", name}, {"REQUESTARR_DB_USER", user}, {"REQUESTARR_DB_PASSWORD", password},
	} {
		if required.value == "" {
			problems = append(problems, required.env+" is required (or set REQUESTARR_DATABASE_URL)")
		}
	}
	if host != "" && strings.ContainsFunc(host, func(r rune) bool { return unicode.IsSpace(r) || strings.ContainsRune("/?#@", r) }) {
		problems = append(problems, "REQUESTARR_DB_HOST must be a host name or address without whitespace or any of / ? # @")
	}
	if port == "" {
		port = "5432"
	} else if n, err := strconv.Atoi(port); err != nil || n < 1 || n > 65535 {
		problems = append(problems, "REQUESTARR_DB_PORT must be a number between 1 and 65535")
	}
	if sslmode != "" && !slices.Contains(sslModes, sslmode) {
		problems = append(problems, "REQUESTARR_DB_SSLMODE must be one of "+strings.Join(sslModes, ", "))
	}
	if len(problems) > 0 {
		return "", strings.Join(problems, "; ")
	}
	u := url.URL{Scheme: "postgres", User: url.UserPassword(user, password), Host: net.JoinHostPort(host, port), Path: "/" + name}
	if sslmode != "" {
		u.RawQuery = url.Values{"sslmode": {sslmode}}.Encode()
	}
	return u.String(), ""
}

// validRichTemplateDir accepts a plain absolute path. The path is only sent to
// the Apprise server as a template location, so it must not carry anything that
// would change the URL it is placed in.
func validRichTemplateDir(dir string) bool {
	if !strings.HasPrefix(dir, "/") || len(dir) > 256 || strings.Contains(dir, "..") {
		return false
	}
	return !strings.ContainsAny(dir, " \t\r\n\"'?#&=%")
}
