# Match-evidence extension (ticket 13): proposed spec

Status: built. The spec was approved and implemented; the open items are in `13-operations.md`.
Source: `.scratch/obsidian-redesign/issues/13-operations.md`; reference `references/Requestarr-Obsidian/reference/matches-v4/`.
Current API: `GET /admin/match-suggestions`, `POST .../{id}/accept`, `POST .../{id}/dismiss` (`api/openapi.yaml`).

## Principles (from AGENTS.md and the ticket)
- A suggestion is an unverified title/year candidate until an administrator accepts it. This extension only shows evidence; it does not change availability.
- Only data already stored is shown. No metadata is fetched to fill a gap. A missing value is shown as missing, not guessed.
- No numeric confidence. The existing `title_year` / `title_only` tier stays.
- Links and artwork appear only when stored and safe (https for links, no generic homepage).

## 1. New endpoint: match evidence for one suggestion
`GET /admin/match-suggestions/{suggestionID}` — administrator only (`accessAdmin`), like the list.

Response `MatchEvidence`:

| Field | Source | Notes |
|---|---|---|
| `suggestion.id`, `suggestion.confidence`, `suggestion.reason`, `suggestion.observedAt` | `match_suggestions`, `inventory_items.last_seen_at` | existing values |
| `catalog.id`, `catalog.mediaType`, `catalog.title`, `catalog.year` | `catalog_items` | |
| `catalog.provider`, `catalog.providerId` | `catalog_items.provider`, `provider_id` | provenance of the catalog record |
| `catalog.externalUrl` | `catalog_items.external_url` | https only, else null |
| `catalog.artwork` | catalog artwork as the resolver stored it | `{url, kind}` or null |
| `library.id` | `inventory_items.id` | same id the library browse and artwork endpoints use |
| `library.sourceName`, `library.sourceKind` | `library_sources` | |
| `library.sourceItemId` | `inventory_items.source_item_id` | |
| `library.title`, `library.year`, `library.platformKey` | `inventory_items` | |
| `library.externalUrl` | `inventory_items.external_url` | https only; never a generic homepage |
| `library.externalIds` | `inventory_items.external_ids` | provider → id, as stored |
| `library.artwork` | existing `/library/items/{id}/artwork` when `has_art` | URL only; null when absent |
| `library.provenance` | `first_seen_at`, `last_seen_at`, source name | |
| `comparisons` | computed (section 2) | |
| `affectedRequests` | requests whose catalog item is `catalog.id` | `{id, status, requestedAt}`, administrator-visible |
| `strongIdConflict` | computed (section 2) | boolean |

Errors: 404 `match_not_found` (the suggestion is gone or no longer current); 403 for non-administrators (existing role error).

## 2. Comparison rules (pure function, unit-tested)
Each compared field has `field`, `catalogValue`, `libraryValue`, `status`:
- `match`: both sides have the value and they agree.
- `conflict`: both sides have the value and they differ.
- `missing_catalog` / `missing_library`: one side lacks the value. Missing is never shown as a conflict.
- `unknown`: neither side has it (omitted from the list).

Fields compared:
- `title` (case- and punctuation-insensitive)
- `year` (exact)
- `platform` (library side only; catalog side missing)
- one field per external ID type present on either side, e.g. `externalId:tmdb`, `externalId:musicbrainz`, `externalId:igdb`, `externalId:asin`. Comparison uses the same provider key on both sides.

`strongIdConflict` is true when any `externalId:*` field is in `conflict`. Title or year differences alone are not strong conflicts.

Media-specific fields (for example runtime, artist, track count) are included only when both the stored catalog metadata and the stored library raw metadata contain them. This extension does not add new metadata parsing; if a field cannot be read from stored data, the list omits it.

## 3. Accept and dismiss
- Dismiss: unchanged.
- Accept: unchanged for a suggestion with no strong ID conflict.
- Accept with `strongIdConflict`: refused with 409 `strong_id_conflict` unless the request carries `"acknowledgeConflict": true`. The field is optional and defaults to false, so existing clients keep working for non-conflicting suggestions. The API records the acknowledgement in the review audit.

## 4. Review later
Client-only: closes the panel without calling any endpoint. No server change.

## 5. Web
- Matches list opens an investigation panel per suggestion (reference `matches-v4`).
- Two columns: catalog and library, each with artwork (ratio kept), title, year, external link when present, and provenance.
- Comparison list with a "Show differences only" filter.
- Missing and conflicting values use different wording and different markers, not color alone.
- An affected-requests list with the current status of each request.
- Accept is disabled until the conflict is acknowledged when `strongIdConflict` is true.

## Decisions for you to approve
1. **Strong ID conflict policy.** Proposed: refuse Accept (409) until an explicit acknowledgement. Alternative: allow Accept with a warning only. Recommendation: refuse until acknowledged, because a wrong external ID silently links the wrong title.
2. **Artwork.** Proposed: stored artwork only, no fetching. Alternative: fetch missing artwork on demand. Recommendation: stored only, to keep the endpoint free of provider calls.
3. **Affected requests.** Proposed: show current statuses only, with no prediction of what accepting would do. Alternative: show a predicted outcome. Recommendation: current statuses only, since the outcome depends on library evidence not yet confirmed.
4. **Comparison scope.** Proposed: title, year, platform and shared external IDs, plus media-specific fields only where both sides already store them. Recommendation: as written, with no new metadata parsing in this slice.

## Tests planned (after approval)
- Go: domain comparison unit tests (match, conflict, missing on each side, unknown omitted, title normalisation, strong ID detection); handler tests (admin-only, 404, link and artwork only when safe, affected requests listed); accept refused with 409 on a strong conflict unless acknowledged, and unchanged otherwise.
- Integration: evidence query against Postgres, including an unsafe external URL stored as null.
- Playwright: investigation panel per media type, missing versus conflict wording, the differences filter, the acknowledgement gate on Accept, review later makes no request, axe.
- Source-failure regression: a failed sync still generates no removals (existing test kept).

## Contract change
OpenAPI gains the evidence endpoint, the `acknowledgeConflict` field on accept, and the `409 strong_id_conflict` response. No migration: all data is already stored.
