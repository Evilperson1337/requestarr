# Integration Contracts

## Library Source URLs and `http://` (D033)

A library Source URL (Plex, Jellyfin, Navidrome, RomM, Audiobookshelf), set in the environment or applied from Setup, must use `https://` outside development, except when its host is a **private host**, judged by the address alone: a loopback, RFC 1918 (10/8, 172.16/12, 192.168/16), link-local or CGNAT (100.64.0.0/10) IP literal, a single-label name such as `plex`, or a name ending `.local`, `.lan`, `.internal` or `.home.arpa`. Any other host (a public DNS name or public IP) is rejected over `http://`; the message says to use https or add the network to the allowed list.

`REQUESTARR_HTTP_ALLOWED_NETWORKS` takes a comma-separated list of CIDRs and hostname suffixes (for example `203.0.113.0/24,.vpn.example`). It only ever adds to the built-in list, and a malformed entry stops startup naming the entry.

**Warning:** an `http://` library connection sends its token (or password) in cleartext on the network between Requestarr and the library. The check is syntactic: a Docker name resolves only at run time. Use `https://` wherever the path is not a network you trust.

`REQUESTARR_PUBLIC_URL` and `REQUESTARR_OIDC_ISSUER` are unaffected and stay https-only outside development. The Apprise address follows the private-host rule above (D051).

## Metadata providers

### TMDB
Movie and TV identity/metadata. V1 accepts canonical TMDB movie/TV URLs and extracts provider IDs. Prefer bearer API read token configuration.

### Audible (audiobooks, D031)
An audiobook is requested by its ASIN, given bare or as an Audible product link
(`audible.<tld>/pd/[slug/]<ASIN>`; Amazon links are not accepted). Details (title,
authors, narrators, cover, abridged or not, series, length) come from **Audnexus**
(`api.audnex.us`) first and Audible's catalog endpoint second. **Neither is a
documented, contractual API**: Audnexus is a free community service that points new
projects to AudiobookDB, and Audible's endpoint is undocumented, so either can
change or disappear and neither publishes terms. Because of that the ASIN is the
identity and the details are best-effort display data: if both fail the request is
accepted under the placeholder title `Audiobook <ASIN>` and fills in when a later
lookup succeeds; a placeholder never replaces details already stored. One lookup is
made per new request, never when a page renders, and answers are cached.

ASINs belong to a marketplace. A bare ASIN is looked up in the marketplace named by
`REQUESTARR_AUDIBLE_REGION` (`us` when unset; `us ca uk au fr de jp it in es`); an
Audible link's own domain overrides it. If neither marketplace knows the ASIN the
requester is asked to paste the link for the right one. The region is shown but is
never part of the match key, and two ASINs for the same book are two Requests.
AudiobookDB is not used in v1: its free tier requires attribution and forbids
long-term caching of results. See `docs/research/AUDIOBOOK_INTEGRATION.md`.

### IGDB
Game identity, cover metadata, and supported platforms. Authentication uses Twitch/IGDB credentials. Platform lists in the request modal come from the resolved game payload and are normalized to stable Requestarr platform keys.

### MusicBrainz
Album requests target release groups; song requests target recordings. A pasted `/release/` link is accepted but resolved to its release group (a release is one edition of the album), and any other entity is unsupported. Catalog rows created by earlier builds may hold a release or recording filed as an album; they cannot be corrected automatically and should be re-requested from the right link. Configure an application identity/contact and respect MusicBrainz rate/use requirements. Representative release artwork is presentation metadata only and must not alter recording identity.

## Availability sources

### Plex (movies, TV and music)

Set both `REQUESTARR_PLEX_URL` and `REQUESTARR_PLEX_TOKEN` to enable it. The URL
is an origin with the same rules as Jellyfin's (no credentials, path, query or
fragment; HTTPS outside development unless a private host, see above) and is trusted operator configuration with
the same private-network caveat. The token is sent only in the `X-Plex-Token`
header, never in a URL, and never appears in errors, logs or run history.

Every movie, TV and music library visible to the token is read (photo
libraries are ignored) through the job runner on the same schedule and Sync now
action as Jellyfin. Items are matched to the catalog by TMDB id from Plex's
`Guid` entries; IMDb and TVDB ids are kept as inventory but match nothing yet.
A token that sees no movie, TV or music library is an error, not an empty library, and
every failure (HTTP error, bad token, malformed or truncated page, a later
library failing) discards the whole run: it records health only and removes
nothing. Availability rules are shared with every Source (see Jellyfin below).

Music libraries are read as albums and tracks. Plex tags an album with a
MusicBrainz *release* id and a track with a *release-track* id (older agents in
the top-level `guid`, newer ones in `Guid` as `mbid://`), while a Request's
identity is the release group (album) or recording (song). Before each Plex sync
Requestarr therefore asks MusicBrainz, for up to 20 open music Requests that
have no aliases yet, which releases belong to the release group (album) or which
tracks carry the recording (song), and stores the answers as aliases of the
catalog item (`catalog_item_aliases`). The Plex `mbid` values are then matched
against those aliases, per media type. Lookups are spaced one per second as
MusicBrainz requires, are best-effort (a failure is logged, retried next sync and
never alters inventory), and a Request made after a sync is matched from the next
one. Libraries where Plex exposes only `plex://` identifiers match nothing until
Plex tags them with MusicBrainz ids. These Plex identifier semantics come from
community reports, not official Plex documentation: verify against your server.

Known limit: evidence is only expired by that Source's own successful syncs. If a Source is removed from configuration its existing evidence is not expired yet, so items only it held stay available until evidence expiry for removed or disabled Sources is built.

### Jellyfin (operational V1 slice)

Set both `REQUESTARR_JELLYFIN_URL` and `REQUESTARR_JELLYFIN_API_KEY` to enable
the optional integration. The URL must be an origin (no path/query/fragment or
credentials); HTTP is permitted in development and on a private host (see above); HTTPS is required otherwise.
This operator-configured URL is trusted configuration, not a security boundary:
an operator can direct it to private HTTP networks, and the integration does not
prevent requests to loopback, link-local, or other internal addresses. Treat this
as a private-network request risk; do not make the URL user-configurable or
accept it from untrusted tenants. Sync runs
through the job runner (D018) once during startup and every 15 minutes
thereafter, and on demand from Settings.
It imports movie/series TMDB identifiers and records exact catalog availability.
Only a fully successful paginated snapshot is persisted. Failures and incomplete
runs update health only and preserve absence evidence. Exact TMDB movie/TV
matches begin an absence streak on the first qualifying complete snapshot; a
second distinct complete absence at least 24 hours later can mark a previously
available catalog item missing. Empty snapshots are excluded from negative
evidence by default; enabling them requires an explicit persisted operator
acknowledgement in `source_reconciliation_settings.allow_empty_snapshots` (one row per Source).
When an item returns, its streak is cleared and positive evidence restores
availability. Absence is tracked per Source: an item stays available until
every enabled Source covering its media type has completed a sync without it
(D015), so Jellyfin dropping an item never hides it while Plex still has it. Availability
events and notifications are committed atomically with the transition, and
request lifecycle status is never changed. The admin-level `GET /api/v1/admin/status`
endpoint reports, for every Source, whether it is configured, its latest run,
the time of its last successful snapshot and a bounded safe error message. It
excludes the server URL, API key, and inventory
contents. Request list items expose catalog availability separately from request
lifecycle and include the latest positive evidence observation time. Jellyfin
outages do not cause availability to be marked missing.

Jellyfin covers movies and TV only; music comes from Plex (and later Navidrome) and games from RomM.

### Navidrome / OpenSubsonic

Set `REQUESTARR_NAVIDROME_URL`, `REQUESTARR_NAVIDROME_USERNAME`, and
`REQUESTARR_NAVIDROME_PASSWORD` together to enable the optional music source.
The URL follows the other Source origin rules: no credentials, path, query or
fragment; HTTPS outside development unless a private host (see above). Use a dedicated read-only account. The
OpenSubsonic salted-token authentication is passed using standard API query
parameters; the clear password is not sent, but intermediaries must not log
request URLs. Redirects are disabled and responses are size-limited.

The adapter reads visible music folders, paginated albums, and each album's
tracks. It declares authority for albums and songs only. MusicBrainz album and
recording IDs are normalized to lowercase `musicbrainz` identifiers when present; items
without IDs retain title/year metadata but do not automatically match catalog
items. Every page and album detail must be fetched successfully before a
complete snapshot is persisted. Failed, malformed, or incomplete syncs update
health only and never remove prior availability evidence. Sync uses the shared
job runner and the same `Sync now` action as other Sources.

### RomM
Authoritative for games only. Set both `REQUESTARR_ROMM_URL` and
`REQUESTARR_ROMM_TOKEN` to enable it (same URL rules, trust caveat and
header-only secret handling as the other Sources). The token is a bearer token
RomM accepts for `Authorization: Bearer`, with at least the `roms.read` and
`platforms.read` scopes. It syncs through the job runner on the same schedule and
Sync now action as the others.

A 403 from RomM means it recognised the token but the token lacks a scope (a 401 means it did not recognise it). To find out which call fails and whether a proxy answers instead, `scripts/agent/romm-probe.sh` makes the same calls with a token read from a private file, printing only statuses and the shape of the answers; its header has the setup. `go run ./scripts/agent/romm-sync-probe` uses the same files to run Requestarr's own connection check and a full sync against the server and prints counts, timings and the failing step.

Each ROM is matched to a game Request by its IGDB game id. RomM keeps one ROM per
platform, so evidence and absence streaks are tracked per platform: the platform
is RomM's platform mapped to its IGDB platform id (`igdb:<id>`, the same keys the
request modal offers). A game Request is satisfied by the OR rule (D009): with
explicit platforms, when the game is present on **any** selected platform; with
Any, on any platform at all. A platform RomM cannot map to IGDB (no `igdb_id`)
counts for Any but never for an explicit selection. ROMs whose file is missing
from disk are not evidence. Like Plex, any failure (HTTP error, bad token,
malformed or truncated page, an unknown platform, an older RomM that answers
`/api/roms` with a bare array instead of the paged envelope) discards the whole
run and removes nothing.

The platform fields come from RomM's published API reference; the ROM item
fields used (`id`, `name`, `igdb_id`, `platform_id`, `missing_from_fs`) were not
visible in the docs available when this was built, so decoding is strict and a
mismatch fails the sync visibly. Check your RomM version's `/api/docs` if a sync
reports an invalid response. The fixtures are hand-written to that shape, not
captured from a live server.

### Audiobookshelf
Authoritative for audiobooks only (D031). Set `REQUESTARR_AUDIOBOOKSHELF_URL` (a
server origin, no path) and `REQUESTARR_AUDIOBOOKSHELF_API_KEY`, or save the key
in Settings (same URL rules and trust caveat as the other Sources). API keys need
Audiobookshelf **2.26.0 or later**; older servers are not supported.

Create a dedicated Audiobookshelf user with access to the book libraries only and
`update`, `delete` and `upload` off (a standard `user` account has them off by
default; Audiobookshelf has no stricter read-only type), then create an API key
for it. The key is sent as `Authorization: Bearer` and never in a URL. Requestarr
only issues `GET` requests: it lists libraries, then each **book** library's items
(`minified`, paged), and never triggers a scan, match or edit. The connection
check passes only when the key can see at least one book library.

An item is an audiobook when it has at least one audio track (`numTracks > 0`);
ebook-only items and items Audiobookshelf marks missing or invalid are not
availability. An item is matched to an audiobook Request by its ASIN
(`media.metadata.asin`); items with no ASIN are listed but can only be matched
through the suggested-matches review. Run Audiobookshelf's own Match to fill ASINs.
A server with no readable book library fails the sync rather than reading as an
empty collection.

The response fields come from Audiobookshelf's server code (its in-repo OpenAPI
spec is out of date), and the fixtures are hand-written to that shape, not
captured from a live server. BookOrbit is not supported: it has no machine API
token (`docs/research/AUDIOBOOK_INTEGRATION.md`).

## Apprise API

Requestarr integrates with Apprise API as one global notification route (D051). A bounded background worker sends one outbox event per source event, independent of in-app subscriptions. In-app notifications remain per-user and are created only for request subscribers. The former `notification_preferences` and user-scoped Apprise rows from migration 000010 are deprecated and are not used by the global sender.

**Set up in Settings.** A superuser opens Settings, Integrations, Notifications, Configure and enters the Apprise API address and the configuration key. If the Apprise API itself needs a login, enter its username and password too; the password is stored encrypted like the key and is never shown again. The address must use HTTPS, or HTTP for a private-network host (the built-in private ranges plus `REQUESTARR_HTTP_ALLOWED_NETWORKS`, the same rule library connections use). Saving applies at once with no restart. The key and password can only be saved when `REQUESTARR_SECRETS_KEY` is set.

**Environment variables still win.** `REQUESTARR_APPRISE_URL`, `REQUESTARR_APPRISE_CONFIG_KEY`, `REQUESTARR_APPRISE_USERNAME` and `REQUESTARR_APPRISE_PASSWORD` override anything saved in Settings. A field set this way shows "Set by ... on the server" and cannot be changed in the portal. Installations that already use the environment variables keep working unchanged. Delivery stays off until both an address and a key are set.

**Send Test Notification.** The button sends one real message through the saved settings, to every destination on the route. It does not create a notification event or an inbox entry and is never retried. It reports one of three results:

- *Accepted:* Apprise accepted the message. Check your destinations to confirm it arrived.
- *Refused:* Apprise rejected the request, so nothing was sent. Check the address, key and credentials.
- *Uncertain:* the request timed out, the connection dropped, Apprise failed, or only some destinations received the message. The test may still arrive. Check your destinations before trying again.

Requestarr has only verified these results against test fixtures that imitate Apprise API. Delivery to real services (Discord, email and so on) has not been confirmed by an automated test; the test button is how you confirm it for your own setup.

**Destinations.** Under the connection fields a superuser sees the destinations on the saved route and can add or remove one. Requestarr reads and writes the route stored under the configuration key in Apprise (`/get` and `/add`), so it needs a server that offers stored configuration. Only plain-text routes with one service URL per line are editable. Every other line, including comments and blank lines, is written back exactly as it was. A route in YAML form, or one with directives or lines Requestarr cannot read, is shown as not editable and is never written; change it in Apprise.

**Discord timeline messages.** A Discord destination on the saved route can receive a rich timeline message: the poster, the synopsis, the attributed steps and links. Other destinations keep plain text. To turn this on, mount the packaged templates `deploy/apprise-templates/` read-only into the Apprise server, for example at `/templates/requestarr`, and set `REQUESTARR_APPRISE_RICH_TEMPLATE_DIR=/templates/requestarr` on Requestarr. Without that mount the Settings control is shown but cannot be switched on. In Settings, Integrations, Notifications, the superuser then chooses whether rich messages are sent and which events are switched off; a switched-off event is not sent to any destination. Rich sends use the Apprise server's stateless notify endpoint and need its stateless mode on (the default). Apprise 2.4.0 is the tested version.

The browser sees only each destination's service type (the scheme), its tags and its position. Service URLs usually carry webhook tokens or passwords, so they are never returned, logged or put in an audit event. An audit entry records who changed the route and whether they added or removed a destination, nothing else.

Each change carries the revision of the route as it was loaded. If the route differs from that revision, Requestarr refuses the change and asks you to reload. **This check and the save are not one atomic step in Apprise**, so an edit made in Apprise in the moment between them can still be overwritten. After a save, Requestarr reads the route back and writes the previous one back if Apprise kept something different (some versions silently drop URLs they cannot parse). A timeout or server error on save is reported as uncertain, never as success, and is not retried.

Downgrading migration `000010` is data-lossy: it drops notification preferences and columns containing notification content, read state, event keys, and delivery scheduling state. Export required data before reverting this migration; rollback cannot preserve those fields.

Reference: `references/source/manifest.yaml` includes upstream Apprise and Apprise API repositories.

## OIDC / Keycloak

Use OIDC discovery rather than Keycloak-specific endpoints. Keycloak is the required compatibility/test target, not a hard-coded protocol variant. Requested scopes and the groups claim are separately configurable; do not assume a claim name automatically implies an OAuth client scope. Group-to-role mappings are application settings.
# Availability core status

Configured runtime Sources persist complete snapshots through the shared
availability pipeline. Exact identifiers establish source/platform evidence;
title/year-only candidates are **suggestions**, never automatic confirmations.
Admins can inspect both titles, years, Source, platform, confidence, and reason
under **Settings → Suggested matches**, then accept or dismiss. Acceptance
adds ordinary evidence and follows the same request/notification path as an
exact match. Dismissal does not change availability and later syncs do not
reopen the same candidate. These are local-state operations, not live provider
lookups. The authenticated admin API is documented in `api/openapi.yaml`.

Failed or incomplete source runs cannot establish absence. Accepted matches
are revalidated on later complete syncs, with the same multi-Source and
two-successful-absences safeguards as exact matches. A successful sync that
omits a pending candidate hides it from review and prevents stale acceptance.
Request lifecycle status remains independent from availability.
# Durable notifications

Approval, denial, and positive availability changes create user-scoped in-app
notification rows in the same PostgreSQL transaction as their source event.
The inbox API is authenticated, and marking an item read also requires the
session CSRF token. The delivery rows are idempotent by event, recipient, and
channel.

Migration 000011 adds a separate global Apprise outbox with lease tokens,
bounded retries, and event-key deduplication. Delivery is at-least-once: a crash
after upstream acceptance but before lease acknowledgement may duplicate a
notification. The sender never logs the configuration key and bounds request
duration and response consumption. Legacy per-user settings remain for
compatibility but are not read. Temporary library failures do not create
availability notifications.
