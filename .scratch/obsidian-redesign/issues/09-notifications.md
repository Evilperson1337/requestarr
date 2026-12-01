# 09 Notifications (WS C: notifications-v3)

Status: needs-review
Needs contract extension: structured filters and mark-all-read (see `traceability.md`, row 15). Existing read, count and destination behaviour is preserved.

## What to build
- Chronological list, All and Unread filters, typed category and artwork.
- Mark all as read.
- Links are truthful: each notification opens the destination it names, or none.

## Acceptance criteria
- [x] OpenAPI extension for `filter` (all or unread) and `POST /notifications/read-all`. Go tests: only the caller's entries change (`TestNotificationFilterAndReadAllAreScopedAndIdempotent`), an unknown filter is refused, and read-all requires authentication and CSRF (role matrix row).
- [x] Read-all is idempotent: the second call answers `marked: 0` (Go handler test and `TestMarkAllInboxReadIsScopedAndIdempotent`, integration).
- [x] Playwright: `notifications-unread.spec.ts` passes; `notifications.spec.ts` adds the filter, read-all, in-place removal in Unread, the empty Unread view, link truthfulness and axe.
- [x] Gates: `make test`, `make vet`, `make web-check`, `make web-test`, `make test-integration`. No migration was added.

## Comments
- 2026-11-30: Built the inbox filter (server-side, so Unread is the whole unread list and not only the newest 100), mark-all-read, the All and Unread views, and truthful links. The internal-only link rule is unchanged. Link names are now `Open: {title}`; the previous name read as "Open : title" to a screen reader.
- Not done: typed category and artwork. Inbox entries store only a title, body and link, so there is no category to filter by. Adding one needs a stored event type and a migration, which this slice does not make.
- 2026-11-30: Notifications grouped Today, Yesterday and Earlier by the reader's local day, with the exact Unread (N) count from /notifications/summary and the page description (notifications-v3). Categories and artwork still need an API change. Playwright: notifications.spec (grouping test added).
- 2026-11-30: Notifications carry a category and a cover from the API (contract first). The page has category chips (Availability, Requests, Issues, Other) that filter the loaded inbox, a cover beside each notice, and a category label. The status tab is All notifications, as in the reference.
