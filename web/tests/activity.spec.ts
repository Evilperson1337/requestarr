import { expect, test } from './contract'
import { fallback } from './api-defaults'
import { sessionFixture } from './capabilities'

const succeeded = { id: 'run-plex', sourceId: 'plex', trigger: 'manual', status: 'succeeded', startedAt: '2026-12-04T10:00:00Z', finishedAt: '2026-12-04T10:02:14Z' }
const failed = { id: 'run-romm', sourceId: 'romm', trigger: 'schedule', status: 'failed', startedAt: '2026-12-04T09:00:00Z', finishedAt: '2026-12-04T09:00:18Z', error: 'Connection timed out while reading library.' }

test('Activity filters sync history and opens a run detail dialog', async ({ page }) => {
    await page.route('**/api/v1/**', route => {
        const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
        if (path === '/auth/me') return route.fulfill({ json: sessionFixture('superuser') })
        if (path === '/admin/status') return route.fulfill({ json: {
            providers: [],
            sources: [
                { slug: 'plex', name: 'Plex', configured: true, lastRun: succeeded, lastSuccessAt: succeeded.finishedAt, lastSnapshotAt: null, lastError: '' },
                { slug: 'romm', name: 'RomM', configured: true, lastRun: failed, lastSuccessAt: null, lastSnapshotAt: null, lastError: failed.error },
            ],
            recentErrors: [{ source: 'RomM', run: failed }],
        } })
        if (path === '/admin/job-runs') return route.fulfill({ json: { sources: [
            { sourceId: 'plex', name: 'Plex', runs: [succeeded] },
            { sourceId: 'romm', name: 'RomM', runs: [failed] },
        ] } })
        if (path === '/admin/match-suggestions') return route.fulfill({ json: { items: [] } })
        if (path === '/admin/users') return route.fulfill({ json: { users: [], rolesFromGroups: false } })
        if (path === '/admin/settings/people') return route.fulfill({ json: { defaultRole: 'viewer' } })
        if (path === '/admin/settings/approvals') return route.fulfill({ json: { autoApproveTypes: [] } })
        if (path === '/admin/secrets') return route.fulfill({ json: { enabled: true, secrets: [] } })
        if (path === '/admin/library-connections') return route.fulfill({ json: { connections: [] } })
        if (path === '/admin/settings/authentication') return route.fulfill({ json: { state: 'not_configured', missing: [], ignored: [], differing: [], saved: null, effective: { enabled: false, providerName: '', issuer: '', clientId: '', scopes: 'openid profile email groups' }, secretConfigured: false, secretUnreadable: false, canSaveSecret: true, readOnly: false, redirectUri: 'https://example.test/api/v1/auth/callback', working: false, problem: '' } })
        if (path === '/admin/settings/authentication/local-administrator') return route.fulfill({ json: { exists: true, disabled: false, canDisable: false } })
        if (path === '/admin/checklist') return route.fulfill({ json: { items: [], dismissed: false, visible: true } })
        return fallback(route)
    })
    await page.goto('/settings?tab=activity')
    await expect(page.getByRole('heading', { name: 'Activity' })).toBeVisible()
    await expect(page.getByText('2 recent runs shown')).toBeVisible()
    await page.getByLabel('Status').selectOption('failed')
    await expect(page.getByText('1 recent runs shown')).toBeVisible()
    await page.getByRole('button', { name: /Details for RomM/ }).click()
    const dialog = page.getByRole('dialog', { name: 'Sync run details' })
    await expect(dialog).toContainText('run-rom')
    await expect(dialog).toContainText('Connection timed out while reading library.')
    await dialog.getByRole('button', { name: 'Close' }).click()
    await expect(page.getByRole('button', { name: /Details for RomM/ })).toBeFocused()
})

test('Activity history fits phone width and keeps its filters usable', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.route('**/api/v1/**', route => {
        const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
        if (path === '/auth/me') return route.fulfill({ json: sessionFixture('admin') })
        if (path === '/admin/status') return route.fulfill({ json: { providers: [], sources: [], recentErrors: [] } })
        if (path === '/admin/job-runs') return route.fulfill({ json: { sources: [{ sourceId: 'plex', name: 'Plex', runs: [succeeded] }] } })
        if (path === '/admin/match-suggestions') return route.fulfill({ json: { items: [] } })
        if (path === '/admin/users') return route.fulfill({ json: { users: [], rolesFromGroups: false } })
        if (path === '/admin/settings/people') return route.fulfill({ json: { defaultRole: 'viewer' } })
        if (path === '/admin/settings/approvals') return route.fulfill({ json: { autoApproveTypes: [] } })
        if (path === '/admin/secrets') return route.fulfill({ json: { enabled: true, secrets: [] } })
        if (path === '/admin/library-connections') return route.fulfill({ json: { connections: [] } })
        if (path === '/admin/settings/authentication') return route.fulfill({ json: { state: 'not_configured', missing: [], ignored: [], differing: [], saved: null, effective: { enabled: false, providerName: '', issuer: '', clientId: '', scopes: 'openid profile email groups' }, secretConfigured: false, secretUnreadable: false, canSaveSecret: true, readOnly: false, redirectUri: 'https://example.test/api/v1/auth/callback', working: false, problem: '' } })
        if (path === '/admin/settings/authentication/local-administrator') return route.fulfill({ json: { exists: true, disabled: false, canDisable: false } })
        if (path === '/admin/checklist') return route.fulfill({ json: { items: [], dismissed: false, visible: true } })
        return fallback(route)
    })
    await page.goto('/settings?tab=activity')
    await expect(page.getByRole('heading', { name: 'Sync history' })).toBeVisible()
    await expect(page.getByLabel('Source')).toBeVisible()
    const history = page.locator('.activityHistory')
    await expect.poll(() => history.evaluate(element => element.scrollWidth - element.clientWidth)).toBe(0)
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})
