# Build / Release

The build system uses Make for local ergonomics and GoReleaser v2 for cross-platform release artifacts.

- `make build` produces a local binary.
- `make snapshot` uses `goreleaser release --snapshot --clean`.
- `make release-check` runs `goreleaser check`.
- tags matching `v*` trigger `.github/workflows/release.yml`.
- `make check-container` (`scripts/check-container.sh`) builds the Docker image, runs it against the dev compose Postgres and Keycloak, and checks it serves the UI, an SPA route and the API.
- `scripts/check-node-version.sh` fails if the Node major differs between the Dockerfile and the workflows (currently 22).

## Cutting a release

1. Pick the next tag (the last one is `git tag --sort=-v:refname | head -1`; a pre-release is `v0.1.0-rc.N`).
2. Change the pinned tag from the old one to the new one in `deploy/unraid/requestarr.xml`, `deploy/unraid/requestarr.env.example`, `docs/UNRAID.md` and `pinned_tag` in `scripts/deploy-files-test.sh`. `scripts/deploy-files-test.sh` fails when they disagree.
3. Run `scripts/check.sh`, commit the pin change on `main` and push it.
4. Run `scripts/publish-release.sh vX.Y.Z-rc.N` with the new tag. It needs no prompts, so an agent can run it when the owner asks for a release. It checks that `main` is clean, pushed and pinned to the tag, tags the current commit (an existing tag is never moved), exports a scrubbed copy of the history, runs the gate that finds no trace of the private domain, pushes to the public GitHub repository (the tag last and alone, which starts `release.yml`), waits for the workflow, and checks the image anonymously as Unraid pulls it (platforms, attestation, and the cosign signature when `cosign` is installed). Any failed check stops it with a non-zero exit and a message. It needs `gh` logged in as the repository owner with the `repo` and `workflow` scopes, plus `git-filter-repo`, `docker`, `python3` and `curl`.

   `scripts/wizard-publish-release.sh` is the interactive version. Use it for the first release or when the public repository or its package visibility needs setting up by hand: a package published by a workflow starts private, and making it public is a manual step on GitHub that only the wizard walks through.

Both scripts release whatever commit is checked out, so push to `main` first. It never moves an existing tag.

## The embedded UI

The binary embeds the built UI from `internal/webui/dist`. That directory is build output and is **not committed** (only `.gitkeep` is). Every path that builds a binary builds the UI first: the Dockerfile has a Node stage, GoReleaser runs `npm ci` and `make web-build` as `before` hooks, and CI builds it before `go test`. A plain `go build` without `make web-build` embeds an empty directory; `go test` skips the UI test in that case.

## Recorded results

2026-10-24, local run (Docker, GoReleaser v2):

- `goreleaser check`: configuration valid.
- `goreleaser release --snapshot --clean`, run with the UI deleted first: succeeded; hooks built the UI, six archives (linux, darwin, windows x amd64, arm64) were produced and the linux binary contains the built `assets/index-*.js`.
- `docker build`: succeeded (Node 22 web stage, Go 1.27 build stage, distroless runtime).
- `REQUESTARR_POSTGRES_PORT=5433 make check-container`: PASS. The container started, became ready, served `/`, a built asset, `/requests` and `/api/v1/version`.

Not done: the tag-triggered `release.yml` itself has not run (it needs a pushed `v*` tag), and no image is published to a registry; see "Implemented but unconfirmed" below.

## Supply chain and container policy (D023, D034)

`.github/workflows/release.yml` runs only for a pushed `v*` tag and has two jobs. `scripts/check-release-config.sh` (run by `make release-check` and CI) statically checks that the configuration keeps to this policy.

- **Container image:** `github.com/evilperson1337/requestarr` for `linux/amd64` and `linux/arm64`, built by `docker/build-push-action` from the repository `Dockerfile` (distroless static, non-root, UI embedded, migrations applied at start, `healthcheck` subcommand as the HEALTHCHECK). The Go stage cross-compiles on the build platform, so no emulation is needed. Tags: `vX.Y.Z` for every tag; `vX.Y` and `latest` only for stable tags (no `-` suffix). A pre-release such as `v0.1.0-rc.1` gets only its exact tag, so a release candidate never moves `vX.Y` or `latest`. Nothing is built for publishing from a branch or pull request.
- **SBOM:** archives get an SPDX JSON SBOM (Syft through GoReleaser `sboms`, attached to the GitHub release). The image carries a BuildKit-generated SPDX SBOM attestation.
- **Provenance and signing:** archives, `checksums.txt` and the image get GitHub build-provenance attestations; the image also has BuildKit `mode=max` provenance and a cosign signature made with a key (`cosign.pub` is committed; the private key is never in the repository).
- **Registries:** each platform builds its own image from the release tag, independently. GitHub's release workflow pushes the public image to GHCR (`ghcr.io/evilperson1337/requestarr`), which the Unraid template pulls anonymously; `publish-release.sh` checks that the GHCR package is public. Forgejo's workflow (`.forgejo/workflows/release.yml`) runs on the same tag pushed to Forgejo and pushes to the Forgejo registry with `REGISTRY_HOST`, `REGISTRY_IMAGE`, `REGISTRY_USER` and `REGISTRY_TOKEN` as Forgejo variables and secrets. Both copies are signed with the cosign key. The GitHub side needs only the GitHub secrets `COSIGN_PRIVATE_KEY` and `COSIGN_PASSWORD`; the GHCR push uses `GITHUB_TOKEN`.

### Signing key (one-time setup)

1. On a trusted machine: `cosign generate-key-pair`. Choose a strong passphrase.
2. Commit `cosign.pub` to the repository. Do not commit `cosign.key`.
3. GitHub (Actions secrets): add `COSIGN_PRIVATE_KEY` (the full contents of `cosign.key`) and `COSIGN_PASSWORD` (the passphrase). The GHCR push uses `GITHUB_TOKEN`; no GitHub variables are needed.
4. Forgejo: add the Actions variables `REGISTRY_HOST` (the registry host) and `REGISTRY_IMAGE` (`<host>/evilperson1337/requestarr`), and the Actions secrets `REGISTRY_USER`, `REGISTRY_TOKEN`, `COSIGN_PRIVATE_KEY` and `COSIGN_PASSWORD`. Forgejo's variables and secrets are separate from GitHub's. The Forgejo workflow reads the host from variables so the private domain never appears in the public export.
5. Keep `cosign.key` and the passphrase in a password manager. Losing the key means old releases cannot be re-verified with a new key; a leaked key means it must be rotated and the old signatures distrusted.

- **Dependencies:** Go and npm dependencies are pinned (`go.sum`, `package-lock.json`, `npm ci`); runtime base images are pinned by tag and updated deliberately.

### Verifying a release image

Verify the signature with **cosign v2.5.2**. Install it from the sigstore release page and check the SHA-256 against `cosign_checksums.txt`. cosign v3 (3.1.3 tested) rejects this image's signature with "no matching attestations: expected key signature, not certificate", because the GitHub build-provenance attestation is stored alongside it. The signature itself is valid, as v2.5.2 and the in-job check both confirm.

```bash
IMG=ghcr.io/evilperson1337/requestarr:v0.1.0

# Signature made with the committed key (cosign.pub from the repository).
# Use cosign v2.5.2; cosign v3 fails on this image (see above).
cosign verify --key cosign.pub "$IMG"

# Build-provenance attestation
gh attestation verify "oci://$IMG" --repo evilperson1337/requestarr

# SPDX SBOM and BuildKit provenance
docker buildx imagetools inspect "$IMG" --format '{{ json .SBOM }}'
docker buildx imagetools inspect "$IMG" --format '{{ json .Provenance }}'
```

Archives: `gh attestation verify requestarr_<version>_linux_amd64.tar.gz --repo evilperson1337/requestarr`, and compare against `checksums.txt`.

### Local snapshot

`make snapshot` builds both architectures of the image from the repository Dockerfile (`make snapshot-image`, tag `requestarr:snapshot`, not pushed; it needs a Docker engine with the containerd image store or a buildx builder) and runs `goreleaser release --snapshot --clean --skip=sbom` (SBOMs need Syft, which only the release workflow installs).

### Implemented but unconfirmed

Verified locally (2026-11-04): `make release-check`; `make snapshot` produced linux/amd64 and linux/arm64 images (non-root user, health check present) and the six archives. **Not confirmed until a real tag is pushed to GitHub** (ticket 08, first pre-release): the workflow running at all, the push to the Forgejo registry, the tag set produced by `docker/metadata-action`, the key-based cosign signature, the attestations, the image SBOM and GoReleaser's SBOM step. Expect to iterate on the workflow against `v0.1.0-rc.1`. Action versions are floating major tags and are untested.

Before the first public release:
1. ~~choose a Requestarr license~~ (done: AGPL-3.0, D013);
2. ~~pin production frontend dependencies and commit a valid lockfile~~ (done: `web/package-lock.json`, `npm ci` everywhere);
3. ~~finalize embedded frontend build strategy~~ (done: built in every pipeline, not committed);
4. SBOM/provenance/container publishing: written in `release.yml` (D023), unconfirmed until a tag is pushed;
5. ~~document migrations/backups and supported upgrade path~~ (done: [upgrade and backup](UPGRADE_AND_BACKUP.md)).
