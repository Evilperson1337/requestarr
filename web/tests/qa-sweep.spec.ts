import { expect, test, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { capabilitiesFor } from './capabilities'

// Ticket 15: every main route, at the four target viewports, has no serious or critical axe
// violation and no document-level horizontal overflow. Every response is a deterministic mock.

const viewports = [
    { name: '1440x900', width: 1440, height: 900 },
    { name: '1000x800', width: 1000, height: 800 },
    { name: '390x844', width: 390, height: 844 },
    { name: 'landscape 844x390', width: 844, height: 390 },
]
const routes = ['/', '/library', '/requests', '/issues', '/notifications', '/account', '/logs', '/settings?tab=integrations', '/settings?tab=authentication', '/settings?tab=users', '/settings?tab=matches', '/settings?tab=activity']

async function mockSuperuser(page: Page) {
    await page.route('**/api/v1/**', route => {
        const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
        if (path === '/auth/me') return route.fulfill({ json: { user: { id: 'u1', role: 'superuser', displayName: 'Owner', email: 'owner@example.test' }, capabilities: capabilitiesFor('superuser'), csrfToken: 'csrf', localAdministrator: true } })
        if (path === '/admin/status') return route.fulfill({ json: { providers: [{ key: 'tmdb', name: 'TMDB', configured: true }, { key: 'igdb', name: 'IGDB', configured: false }, { key: 'apprise', name: 'Apprise', configured: false }], sources: [], recentErrors: [] } })
        if (path === '/admin/job-runs') return route.fulfill({ json: { sources: [] } })
        if (path === '/admin/users') return route.fulfill({ json: { users: [{ id: 'u1', email: 'owner@example.test', displayName: 'Owner', role: 'superuser', builtin: true, canRequest: true, roleChoices: [], createdAt: '2026-01-01T00:00:00Z' }] } })
        if (path === '/admin/settings/people') return route.fulfill({ json: { defaultRole: 'viewer' } })
        if (path === '/admin/settings/approvals') return route.fulfill({ json: { autoApproveTypes: [] } })
        if (path === '/admin/settings/approval-grants') return route.fulfill({ json: { revision: 0, grantableRoles: ['requester', 'admin', 'superuser'], grants: [] } })
        if (path === '/admin/settings/authentication') return route.fulfill({ json: { state: 'not_configured', enabled: false, saved: false, effective: { enabled: false }, redirectUri: 'https://example.test/callback', canSaveSecret: true, secretConfigured: false, secretUnreadable: false, working: false, ignored: [], missing: [], differing: [], readOnly: false, groups: { on: false, groupsClaim: 'groups', ownerGroup: 'owner', adminGroup: 'admin', userGroup: 'user', viewerGroup: 'viewer' } } })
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

for (const size of viewports) for (const route of routes) {
    test(`${route} at ${size.name} has no serious axe violations and no horizontal overflow`, async ({ page }) => {
        await page.setViewportSize({ width: size.width, height: size.height })
        await mockSuperuser(page)
        await page.goto(route)
        await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
        const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()
        const serious = results.violations.filter(v => v.impact === 'serious' || v.impact === 'critical').map(v => `${v.id}: ${v.help}`)
        expect(serious).toEqual([])
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    })
}

test('with reduced motion requested, the skeleton does not animate', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await mockSuperuser(page)
    // Hold the shelf preference open so the skeleton is on screen for the check.
    await page.route('**/api/v1/account/preferences', async route => { await new Promise(resolve => setTimeout(resolve, 3000)); return route.fulfill({ json: { libraryShelves: ['movie'] } }) })
    await page.goto('/library')
    const bar = page.locator('.skeletonBar').first()
    await expect(bar).toBeVisible()
    await expect(bar).toHaveCSS('animation-name', 'none')
})
