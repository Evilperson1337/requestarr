# 14 Sign-in, forced password, Get started, account (WS F: signin-v3, password-v1, get-started-v3, account-v3)

Status: ready-for-agent

## What to build
- Sign-in: cinematic composition with a clean, licensed standalone background (no UI in the art). Configured SSO and the local recovery route. No registration and no reset email. Fallback distinguishes unknown auth configuration from an unavailable server.
- Forced password change for the local administrator on first sign-in: current, new and confirm. Length 12 to 128 characters (re-verify the prior audit in source). No arbitrary complexity. Cannot skip. Sign out and session revocation.
- Get started: live checklist from `/admin/checklist`. No new wizard. Instance-wide dismiss. Separate required and optional items, each with its status text and a link to the Settings section that applies it.
- Account: identity and capabilities read-only. Effective approval is server-derived. Display preferences use the same storage as Library (ticket 05).

## Acceptance criteria
- [ ] Playwright: `signin-screen`, `local-signin`, `admin-recovery`, `setup` pass.
- [ ] Password length boundary tests: 11 and 129 refused, 12 and 128 accepted.
- [ ] Background image is a standalone local asset with provenance recorded; `tmdb-attribution` and sign-in still pass without a provider reachable.
- [ ] Sign-in works with the provider unreachable (fallback copy shown; no auth bypass).
- [ ] Gates as in ticket 01.

## Comments
