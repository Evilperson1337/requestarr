# 07 Requests, request detail and on-behalf requests (WS C: requests-v4, request-detail-v3, on-behalf-v3)

Status: ready-for-agent

## What to build
- Requests page: all requests by default, "My Requests" as a subscription filter, server paging, URL-bound filters (search, status, type, requester, sort). Bookmarkable.
- Aggregate availability is honest: no invented season coverage.
- Request detail adapts to every media type. Last-subscriber leave requires confirmation. Admin transitions follow the server.
- On-behalf selector (`manageRequests` only): eligible recipients, default myself, search by name or email. The recipient owns or subscribes. The initiating admin is audited separately. Content selection is kept; it resets across media types. No silent actor subscription.

## Rules
- Recipient eligibility and policy are checked server-side at commit. The client preview is advisory.
- Existing subscription and new-request merge are explicit. No widening operation for games.

## Acceptance criteria
- [ ] Go tests: `onBehalfOf` rejected without `manageRequests`; ineligible recipient refused; audit row records actor and recipient.
- [ ] Playwright: `request-on-behalf.spec.ts` and `requests.spec.ts` pass, plus new cases for reset across media and last-subscriber confirmation.
- [ ] URL filter round trip test.
- [ ] Gates as in ticket 01.

## Comments
