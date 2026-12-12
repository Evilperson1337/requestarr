package secrets

// Name identifies one stored-capable secret. Adding one takes a constant and a
// registry entry here, plus: its Config field in app.secretFields, the
// checker's resolver call, and its field in the web UI (Settings lists
// secrets from GET /admin/secrets). The check environment names and the Source kind
// credentials are read from this registry. This package itself knows nothing
// about a specific provider.
type Name string

const (
	OIDCClientSecret  Name = "oidc_client_secret"
	IGDBClientSecret  Name = "igdb_client_secret"
	AppriseConfigKey  Name = "apprise_config_key"
	ApprisePassword   Name = "apprise_password"
	TMDBReadToken     Name = "tmdb_read_token"
	NavidromePassword Name = "navidrome_password"
)

// Library Source credentials. Source URLs stay environment-only (D024).
const (
	JellyfinAPIKey       Name = "jellyfin_api_key"
	PlexToken            Name = "plex_token"
	RommToken            Name = "romm_token"
	AudiobookshelfAPIKey Name = "audiobookshelf_api_key"
)

// Spec describes a registered secret.
type Spec struct {
	Name   Name
	EnvVar string // environment variable that sets it; the environment always wins
	Label  string
	// Managed marks a secret that another settings screen owns, so the generic
	// secret endpoints neither list nor change it: its screen saves it together
	// with the settings it only works alongside.
	Managed bool
}

var registry = []Spec{
	{Name: TMDBReadToken, EnvVar: "REQUESTARR_TMDB_READ_TOKEN", Label: "TMDB read token"},
	{Name: IGDBClientSecret, EnvVar: "REQUESTARR_IGDB_CLIENT_SECRET", Label: "IGDB client secret"},
	{Name: AppriseConfigKey, EnvVar: "REQUESTARR_APPRISE_CONFIG_KEY", Label: "Apprise configuration key"},
	{Name: ApprisePassword, EnvVar: "REQUESTARR_APPRISE_PASSWORD", Label: "Apprise API password"},
	{Name: NavidromePassword, EnvVar: "REQUESTARR_NAVIDROME_PASSWORD", Label: "Navidrome password"},
	{Name: JellyfinAPIKey, EnvVar: "REQUESTARR_JELLYFIN_API_KEY", Label: "Jellyfin API key"},
	{Name: PlexToken, EnvVar: "REQUESTARR_PLEX_TOKEN", Label: "Plex token"},
	{Name: RommToken, EnvVar: "REQUESTARR_ROMM_TOKEN", Label: "RomM token"},
	{Name: AudiobookshelfAPIKey, EnvVar: "REQUESTARR_AUDIOBOOKSHELF_API_KEY", Label: "Audiobookshelf API key"},
	{Name: OIDCClientSecret, EnvVar: "REQUESTARR_OIDC_CLIENT_SECRET", Label: "OIDC client secret", Managed: true},
}

// All returns the registered secrets in a stable order.
func All() []Spec { return append([]Spec(nil), registry...) }

// Lookup returns the spec for name.
func Lookup(name Name) (Spec, bool) {
	for _, s := range registry {
		if s.Name == name {
			return s, true
		}
	}
	return Spec{}, false
}
