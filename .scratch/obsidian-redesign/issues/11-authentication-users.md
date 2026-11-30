# 11 Authentication settings and users (WS D: auth-v3, users-v3)

Status: needs-review

## What to build
- Authentication tabs: OIDC, Provider, Mapping, Local administrator. The draft is shared across OIDC and mappings. Discovery is not full authentication.
- Group-to-role mapping only. No direct OIDC approval rules.
- Local administrator: recovery password shown once, session revocation, changes only the current local administrator's password.
- Users: server `roleChoices`, protected local administrator and current user, role source indicator, a confirmation that revokes sessions. New users default to Viewer or Requester per the server setting.

## Rules
- Lockout prevention is enforced server-side. The UI only explains.
- Environment-managed OIDC is read-only.
- Clear entered secrets after submission or test, as the existing contract does.

## Acceptance criteria
- [x] Playwright: `authentication-settings.spec.ts` passes (68 cases, plus the new tab and arrow-key tests). The other three specs were run in the full web suite (see Comments).
- [x] Go: last superuser cannot be demoted (`TestLastSuperuserHoldsUnderConcurrentChangesIntegration`, `TestLastSuperuserCountsOnlyThoseWhoCanSignInIntegration`); a role change revokes that person's sessions (`TestAdminRoleChangeProtectsLastAdminAndRevokesSessions`, `TestApplyGroupRoleChangesTheRoleEndsSessionsAndAuditsItIntegration`).
- [x] Gates: `make web-check` and `make web-test` (see Comments).

## Comments
- 2026-11-30: Authentication was two cards with no tabs, which did not match the approved reference (auth-v3 has OpenID Connect, Group-to-role mappings and Local administrator tabs). Now it has those three tabs, with arrow-key movement. The OIDC form is still one draft: the mapping fields are a hidden panel in the same form, so Save sends everything. The local card stays mounted when hidden, so a one-time recovery password survives a tab switch.
- Not done: the reference's separate "Provider configuration" and "Provider discovery" headings are inside the OpenID Connect tab, not separate tabs; the ticket's four-tab list (with Provider) is the same content as the reference's three. Users (`roleChoices`, protected accounts, role source, revoke confirmation) was already covered by `people-policy`, `people-local-admin` and `settings-roles`, and is not re-verified against the reference screens here.
- 2026-11-30: Users checked against `reference/users-v3`. Two real gaps were closed. (1) A role change saved as soon as the select changed; it now goes through a confirmation dialog that names the current and new role and says sessions end (Cancel sends nothing). (2) The list had no search, no role filter and no count; it now has a search by name or email, a role filter, and "Showing N of M people". Both are client-side over the list the server already returns.
- Left out on purpose: the reference's "Role guide" link (no page exists to link to), the initials avatars (decorative), and the "Prototype scenarios" disclosure (a prototype tool, not product). The "(you)" marker is replaced by the existing "Current user" text, which states the same fact.
- Tests: `people-local-admin.spec.ts` moved the role-change tests to the dialog and adds search, filter and cancel cases.
