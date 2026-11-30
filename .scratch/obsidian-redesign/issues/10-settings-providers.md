# 10 Settings shell, library connections, metadata, delivery and credentials (WS D: settings-v4, editor-v3, metadata-v3, delivery-v3, credentials-v3)

Status: ready-for-agent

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
- [ ] Playwright: `settings-secrets.spec.ts`, `library-connections.spec.ts` pass. New cases: blank secret retains stored value; environment field read-only; saved-not-applied label.
- [ ] Go: secrets endpoints refuse non-superuser (existing `TestSuperuserOnlyRoutesAreExactlyThese` passes).
- [ ] No secret value appears in the DOM after save (Playwright text search), in logs (existing log redaction test), or in network responses beyond the write.
- [ ] Gates as in ticket 01.

## Comments
