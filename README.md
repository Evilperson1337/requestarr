# Requestarr

> **Working title.** Requestarr is a self-hosted shared request and notification portal for movies, TV, music, and games.

Requestarr deliberately stops at **request management, availability reconciliation, and notification**. It does **not** download, acquire, import, rename, or manage media. Users submit a supported metadata URL, Requestarr resolves the item, records one shared request, admins approve or deny it, connected libraries are periodically reconciled, and subscribed users are notified when the item becomes available.

## V1 at a glance

- Link-based requests (name search is planned for V1.x, D032): **TMDB** (movies/TV), **MusicBrainz** (albums/songs), **IGDB** (games).
- One shared request per canonical item; the original requester is automatically subscribed.
- Other users can choose **Notify Me** on an existing request without creating duplicates or votes.
- Games dynamically expose the platforms reported by IGDB. Users may choose **Any** or multiple acceptable platforms; any selected platform satisfies the request.
- Shared **Requests** screen. `My Requests` is only a filter, never a private section.
- **OIDC** sign-in for everyone, configured in Settings, Authentication, with **Keycloak** as the primary tested/documented provider. One built-in **local administrator** (`admin`) is created on a fresh install so you can set everything up, and recover access, without an identity provider.
- Four roles: **superuser** (the owner, everything), **admin** (runs requests day to day, cannot change sign-in, credentials or the admin roles), **requester** and **viewer**. New OIDC users start as viewers: they can browse and use **Notify Me**; an admin promotes them to requester to allow request creation. Optionally, **Assign roles from groups** (off by default) sets roles from the groups in the OIDC ID token. See [`docs/OIDC_AUTH.md`](docs/OIDC_AUTH.md).
- In-app notifications plus **Apprise API** integration.
- Sources of truth for availability:
  - Movies/TV: Plex and/or Jellyfin
  - Music: Plex, Jellyfin, and/or Navidrome/OpenSubsonic
  - Games: RomM
- First-run Get started checklist that links to the live Settings for libraries, metadata providers, notifications and the default role.
- Local normalized PostgreSQL state, background synchronization, stale-while-revalidate behavior, and targeted request reconciliation.

## Architecture

```text
              TMDB        MusicBrainz        IGDB
                \             |              /
                 +------ Metadata resolvers -+
                              |
                              v
                        Canonical item
                              |
                       Request workflow
                              |
                    PostgreSQL local state
                         /           \
                        /             \
             request events         inventory
                    |                  ^
             notifications             |
              /          \        sync workers
          in-app       Apprise      /   |   |   \
                                  Plex JF Navi RomM
```

Metadata providers answer **“What is this?”**. Library integrations answer **“Do we have it?”**. Requestarr answers **“Has it been requested, who is subscribed, and is it now satisfied?”**.

## Repository layout

```text
cmd/requestarr/             application entry point
internal/                   Go application/domain/integration boundaries
web/                        React + TypeScript client
api/                        OpenAPI contract
config/                     example configuration
db/migrations/              PostgreSQL schema
prompts/                    phased AI implementation prompts
docs/                       product/architecture/security/UX documentation
references/Requestarr-Obsidian/  approved screens, local and not in git (D045)
references/source/           reference manifests/fetch instructions
scripts/                    development/reference helper scripts
.devcontainer/              VS Code Dev Container
.vscode/                    debug/tasks/settings
.github/workflows/          CI and release workflows
```

## Quick start for development

```bash
cp .env.example .env
make dev-up       # start Requestarr, PostgreSQL, Keycloak, and Apprise via compose.dev.yaml
make test
```

The Compose stack runs Requestarr and PostgreSQL as separate containers; the database is persisted in the `requestarr-postgres` volume. Requestarr waits for PostgreSQL's health check, applies migrations at startup, and is available at `http://localhost:8080`. Run `docker compose -f compose.dev.yaml down` to stop the stack; the database volume is preserved. Use `docker compose -f compose.dev.yaml down -v` only when intentionally deleting local database data.

Before starting the stack, set a random `REQUESTARR_SESSION_HMAC_SECRET` of at least 32 bytes in `.env`. The OIDC variables in `.env` are optional overrides (if any one is set, all three come from the environment and override anything saved in Settings, Authentication); the issuer must be HTTPS and reachable from the Requestarr container, and plain-HTTP issuers are accepted only for `localhost` with `REQUESTARR_ENV=development`, so the example `http://keycloak:8080` issuer is not. Without them, sign in as the local administrator and set up OIDC in the app. `docker compose` reads `.env` for interpolation, but the example placeholders are not production credentials. To run only PostgreSQL and the supporting services, use `docker compose -f compose.dev.yaml up -d postgres keycloak apprise`.

`GET /healthz` is a dependency-free liveness probe; `GET /readyz` additionally checks the database and returns `503` while it is unreachable. For the full development environment, open the repository in its Dev Container.

To run Requestarr on an Unraid server (template or compose), follow the [Unraid guide](docs/UNRAID.md).

For first sign-in and recovery, see [`docs/FIRST_RUN.md`](docs/FIRST_RUN.md): read the one-time password of the built-in local administrator (`admin`) in the container log, sign in at `/login`, choose your own password, set up OIDC in Settings, Authentication, and use `requestarr reset-admin-password` from the server if it is forgotten.

After local administrator (superuser) sign-in, open **Get started**, a checklist computed from the live state that links to
the part of Settings that applies each item; everything there applies live (provider credentials after a
restart). See the [setup guide](docs/FIRST_RUN.md), [upgrade and backup notes](docs/UPGRADE_AND_BACKUP.md) and [project status](docs/research/PROJECT_STATUS.md).

The frontend lives under `web/`:

```bash
make web-install
make web-dev
```

## Build and release

The shared request-list API supports combined title/status/media filters,
subscription-based My Requests, sorting, and stable cursor pagination. See the
[request queue API guide](docs/REQUESTS_API.md) for parameters and snapshot limits.
The [Requests page guide](docs/REQUESTS_UI.md) covers bookmarkable controls,
paging, Notify Me, leaving, and administrator cancellation.

```bash
make build
make snapshot
make release-check
```

Releases are defined by `.goreleaser.yaml`. GoReleaser v2 is expected; run `goreleaser check` before publishing. The project, development container, CI, and production image all target Go 1.27.

## Reference code

`references/source/manifest.yaml` records the upstream projects that informed Requestarr. Use:

```bash
./scripts/fetch-references.sh
```

or on Windows:

```powershell
./scripts/fetch-references.ps1
```

External source trees are deliberately excluded from this repository. The fetch scripts populate ignored local checkout directories and preserve upstream license files. See `references/source/README.md`.

## Start here

1. Read `docs/PROJECT_VISION.md` and `docs/V1_SCOPE.md`.
2. Read `AGENTS.md` before using an AI coding agent.
3. Review `docs/DECISIONS.md`; do not silently reverse accepted decisions.
4. Use the prompts in `prompts/` in numeric order.
5. Treat the screens in `references/Requestarr-Obsidian/reference/` (local, not in git) as UX decision references, not pixel-perfect specifications.

## License

Requestarr is licensed under the GNU Affero General Public License v3.0 (AGPL-3.0); see `LICENSE.md` and decision D013 in `docs/DECISIONS.md`. Reference projects keep their own licenses and do not apply to Requestarr.
# Production UI build

`make build` runs the Vite production build before compiling the Go binary; Node/npm are required locally. The Docker build performs the same ordering in a Node builder stage and embeds the resulting assets in the Go binary. Browser routes fall back to the SPA, while `/api/` and `/auth/` routes remain server-owned. Development can continue to use `make web-dev`.

This build does not imply V1 completeness. It has only been exercised against fixtures and mocks; live-service acceptance of the providers and libraries remains outstanding. Configure the required PostgreSQL and secrets deployment environment according to the setup documentation (OIDC is set up in the app after the first sign-in); no availability is fabricated while library adapters are absent.
