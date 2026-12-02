# 14 Sign-in, forced password, Get started, account (WS F: signin-v3, password-v1, get-started-v3, account-v3)

Status: done

## What to build
- Sign-in: cinematic composition with a clean, licensed standalone background (no UI in the art). Configured SSO and the local recovery route. No registration and no reset email. Fallback distinguishes unknown auth configuration from an unavailable server.
- Forced password change for the local administrator on first sign-in: current, new and confirm. Length 12 to 128 characters (re-verify the prior audit in source). No arbitrary complexity. Cannot skip. Sign out and session revocation.
- Get started: live checklist from `/admin/checklist`. No new wizard. Instance-wide dismiss. Separate required and optional items, each with its status text and a link to the Settings section that applies it.
- Account: identity and capabilities read-only. Effective approval is server-derived. Display preferences use the same storage as Library (ticket 05).

## Acceptance criteria
- [x] Playwright: `signin-screen`, `local-signin`, `admin-recovery`, `setup` pass (existing), plus `account.spec.ts` for the new account page.
- [x] Password length boundary tests: 11 and 129 refused, 12 and 128 accepted, in Go (`internal/auth/password/password_length_test.go`, which also counts characters, not bytes) and in the browser (`local-signin.spec.ts`).
- [x] The sign-in background is the Obsidian artwork (`auth/left.webp`, `auth/right.webp`), recorded in `web/src/assets/PROVENANCE.md` with the owner's confirmation of rights (2026-12-01). The SignalLuxe background and mark are gone (2026-12-02: the unused mark and emblem component were removed). `tmdb-attribution` and sign-in tests pass.
- [x] Sign-in works with the provider unreachable: the existing `signin-screen.spec.ts` tests show the local form and distinguish the cases.
- [x] Gates: see Comments.

## Comments
- 2026-11-30: Survey and gaps. The sign-in, forced-change and checklist behaviour was already built and tested. Built the account page (`/account`, read-only): identity, role, what the role allows, and the Library shelf order (read from the same preference). Linked from the account menu. Added password length boundary tests in Go and the browser.
- Not done: (1) the licensed sign-in background (above). (2) Effective approval on the account page: the server has no endpoint that gives one person's effective approval, so it is not shown. (3) The account page does not show display preferences beyond the shelf order, which is all the Library stores today.
- 2026-11-30: My account dialog (account-v3) opened from the account menu: identity with role badge, access and permissions from the session capabilities (Browse library is shown as allowed for every signed-in role), and the sign-in method (local administrator or single sign-on). Automatic approval is not shown: the session does not carry it. Full account page kept. Playwright: account-dialog.spec. Full web suite: 523 passed.
- 2026-11-30: Sign-in card compacted to the signin-v3 size: 480px card, plain inline media kinds, full-width 52px sign-in button, 52px disclosure. Kept: the signalluxe backdrop (the reference uses artwork, pending a licensed image), the top bar with its tagline, the eyebrow line not added, and the "Username / Password" label (reference says "Administrator sign-in"; a copy decision). Full web suite: 523 passed.
- 2026-11-30: Account menu moved from the sidebar to a top-bar avatar above each page (account-v3). The popover shows name, email and role, with My account and Sign out. Library preferences is not in the menu: shelf order is changed on the Library page. Full web suite: 523 passed.
- 2026-11-30: Sign-in card has the signin-v3 eyebrow line above the title ("Your shared media library"). Full web suite: 523 passed.
- 2026-11-30: Account menu has a Library preferences item that opens the Library, where shelf order is set. It is a link, not an in-place editor. Full web suite: 524 passed.
