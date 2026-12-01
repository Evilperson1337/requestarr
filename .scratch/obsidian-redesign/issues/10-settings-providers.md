# 10 Settings shell, library connections, metadata, delivery and credentials (WS D: settings-v4, editor-v3, metadata-v3, delivery-v3, credentials-v3)

Status: needs-review

## What to build
- Settings shell with the primary and grouped secondary rails (ticket 02).
- Library services: Plex, Jellyfin, RomM, Navidrome, Audiobookshelf. Metadata: TMDB, MusicBrainz (built-in, no credentials), IGDB. Delivery: Apprise.
- Use the actual provider contracts from the source. Per-field environment ownership: environment-managed fields are read-only.
- Secrets are write-only. A blank value keeps the stored value where the API allows.
- States kept separate: saved, applied, tested, synced. Saved does not mean applied.
- Stored credentials: superuser only. Status, source and restart state are independent. Never reveal, copy or export a stored secret. Clear a shadowed saved fallback only after confirmation. Refresh after an uncertain response. Show encryption recovery and provider deep links.

## Rules
- No health or test endpoint that the API does not have. Apprise destinations are managed externally, so no fabricated successful test.
- Clear entered secrets after submission or test, as the existing contract does.

## Acceptance criteria
- [x] Playwright: `settings-secrets.spec.ts` and `library-connections.spec.ts` pass. Blank secret retains the stored value and environment fields are read-only (existing `library-connections.spec.ts`). Saved-but-not-applied wording is checked by the existing secrets test ('saved and applied' and restart wording).
- [x] Go: secrets endpoints refuse non-superuser (existing `TestSuperuserOnlyRoutesAreExactlyThese` passes).
- [x] No secret value appears in the DOM after save (existing secrets test). Logs are covered by the existing redaction test. Network responses are not checked by a new test.
- [x] Gates: `make web-check` and `make web-test` (see Comments).

## Comments
- 2026-11-30: Found `SecretsReview` (shadowed and unreadable stored values) was never mounted, so those warnings never reached the screen. Now mounted at the top of Integrations. Clearing a stored value (both the review and the field) asks for confirmation first. Tests: the confirmation (cancel keeps the value, accept clears) and the shadowed and unreadable states.
- Not done: provider deep links (the ticket asks for them). The UI has none, and the exact provider pages are not in the contract, so they are not invented here. The encryption-recovery wording exists in the field help and the review; it is not a separate screen.
- Not done: the Apprise, MusicBrainz and delivery states were not reviewed against the reference screens.
- 2026-11-30: Settings rail grouped as in settings-v4: Integrations; Access (Authentication, Users); Operations (Activity, Matches). Frontend only. Approval policies is not a separate rail item here, and the per-integration pages of the reference are not built. Playwright: settings-roles.spec expectations follow the new order.
- 2026-11-30: Approval policies is its own Settings tab in the Access group, as in settings-v4; the Users tab holds people only. Shown to the same roles as Users. Full web suite: 525 passed.

## Side-by-side review
Recorded in `.scratch/obsidian-redesign/reference-review.md`. Approval policies is now its own Settings tab. Remaining differences in that file.
- 2026-11-30: Integrations are three pages (Media libraries, Metadata providers, Notification delivery), each its own rail item in the Integrations group, as in settings-v4. The stored-secrets summary sits on Media libraries. ?tab=integrations opens Media libraries, and Get started links to the matching page. Not built: each page's status summary line and breadcrumb. Full web suite: 526 passed.
