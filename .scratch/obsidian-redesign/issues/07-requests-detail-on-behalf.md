# 07 Requests, request detail and on-behalf requests (WS C: requests-v4, request-detail-v3, on-behalf-v3)

Status: needs-review

## What to build
- Requests page: all requests by default, "My Requests" as a subscription filter, server paging, URL-bound filters (search, status, type, requester, sort). Bookmarkable.
- Aggregate availability is honest: no invented season coverage.
- Request detail adapts to every media type. Last-subscriber leave requires confirmation. Admin transitions follow the server.
- On-behalf selector (`manageRequests` only): eligible recipients, default myself, search by name or email. The recipient owns or subscribes. The initiating admin is audited separately. Content selection is kept; it resets across media types. No silent actor subscription.

## Rules
- Recipient eligibility and policy are checked server-side at commit. The client preview is advisory.
- Existing subscription and new-request merge are explicit. No widening operation for games.

## Acceptance criteria
- [x] Go tests: `onBehalfOf` rejected without `manageRequests` (`httpapi/onbehalf_test.go`); an ineligible recipient refused (same file); the creation event records the administrator as actor and the person as `onBehalfOf` (`TestRequestMadeOnBehalfIsThePersonsAndRecordsTheAdministrator`, integration).
- [x] Playwright: `request-on-behalf.spec.ts` and `requests.spec.ts` pass. New: a chosen person does not carry over from a movie to a game (`request-on-behalf.spec.ts`). Last-subscriber confirmation was already covered in `requests.spec.ts`.
- [x] URL filter round trip test: `bookmark opens Requests, reflects all controls, and survives reload` (`requests.spec.ts`), already present.
- [ ] Gates: pending the full run noted in Comments.

## Comments
- 2026-11-30: Survey against this ticket. Most behaviour was already built and tested. This slice adds the audit assertion and the reset-across-media test. Not verified here: that the request detail adapts to every media type, and the rule that aggregate availability never invents season coverage. Those need their own pass.
- 2026-11-30: Requests are a table (requests-v4): requested content, request status, availability, and subscription/actions. Availability is the stored value only; the partial-season progress bar in the reference is not shown because the API has no per-season availability. Full web suite: 517 passed.
- 2026-11-30: Phone width stacks each request as a card (requests-v4 mobile), with the actions in a column on the right. Desktop stays a table.
