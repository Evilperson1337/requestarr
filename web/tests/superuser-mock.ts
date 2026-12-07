import type { Page } from '@playwright/test'
import { capabilitiesFor } from './capabilities'

// Deterministic signed-in superuser answers for every main route. Used by the QA sweep and the zoom check.
export async function mockSuperuser(page: Page) {
    await page.route('**/api/v1/**', route => {
        const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
        if (path === '/auth/me') return route.fulfill({ json: { user: { id: 'u1', role: 'superuser', displayName: 'Owner', email: 'owner@example.test' }, capabilities: capabilitiesFor('superuser'), csrfToken: 'csrf', localAdministrator: true } })
        if (path === '/admin/status') return route.fulfill({ json: { providers: [{ key: 'tmdb', name: 'TMDB', configured: true }, { key: 'igdb', name: 'IGDB', configured: false }, { key: 'apprise', name: 'Apprise', configured: false }], sources: [], recentErrors: [] } })
        if (path === '/admin/job-runs') return route.fulfill({ json: { sources: [] } })
        if (path === '/admin/users') return route.fulfill({ json: { users: [{ id: 'u1', email: 'owner@example.test', displayName: 'Owner', role: 'superuser', builtin: true, canRequest: true, roleChoices: [], createdAt: '2026-01-01T00:00:00Z' }] } })
        if (path === '/admin/settings/people') return route.fulfill({ json: { defaultRole: 'viewer' } })
        if (path === '/admin/settings/approvals') return route.fulfill({ json: { autoApproveTypes: [] } })
        if (path === '/admin/settings/approval-grants') return route.fulfill({ json: { revision: 0, grantableRoles: ['requester', 'admin', 'superuser'], grants: [] } })
        if (path === '/admin/settings/authentication') return route.fulfill({ json: { state: 'not_configured', missing: [], ignored: [], differing: [], saved: null, effective: { enabled: false, providerName: '', issuer: '', clientId: '', scopes: 'openid profile email groups', assignRolesFromGroups: false, groupsClaim: 'groups', ownerGroup: 'owner', adminGroup: 'admin', userGroup: 'user', viewerGroup: 'viewer' }, redirectUri: 'https://example.test/callback', canSaveSecret: true, secretConfigured: false, secretUnreadable: false, readOnly: false, working: false, problem: '' } })
        if (path === '/admin/settings/authentication/local-administrator') return route.fulfill({ json: { exists: true, disabled: false, canDisable: false, otherAdminExists: false } })
        if (path === '/admin/secrets') return route.fulfill({ json: { enabled: true, secrets: [] } })
        if (path === '/admin/library-connections') return route.fulfill({ json: { connections: [] } })
        if (path === '/admin/match-suggestions') return route.fulfill({ json: { items: [] } })
        if (path === '/admin/logs') return route.fulfill({ json: { entries: [], capacity: 1000 } })
        if (path === '/admin/development-logs') return route.fulfill({ json: { enabled: false, entries: [] } })
        if (path === '/admin/diagnostics-tokens') return route.fulfill({ json: { tokens: [], maxActive: 5 } })
        if (path === '/admin/checklist') return route.fulfill({ json: { visible: false, required: [], optional: [] } })
        if (path === '/account/preferences') return route.fulfill({ json: { libraryShelves: ['movie', 'tv'] } })
        if (path === '/notifications/summary') return route.fulfill({ json: { unread: 0 } })
        if (path === '/notifications') return route.fulfill({ json: { items: [] } })
        if (path === '/requests/summary') return route.fulfill({ json: { requested: 0 } })
        if (path === '/issues/summary') return route.fulfill({ json: { open: 0 } })
        if (path === '/requests') return route.fulfill({ json: { items: [], nextCursor: null } })
        if (path === '/library/recent') return route.fulfill({ json: { items: [] } })
        if (path === '/library/items') return route.fulfill({ json: { items: [], nextCursor: null } })
        if (path === '/search/types') return route.fulfill({ json: { types: [] } })
        if (path === '/issues') return route.fulfill({ json: { items: [], nextCursor: null } })
        return route.fulfill({ json: { items: [], nextCursor: null, configured: false, enabled: false } })
    })
}
