import { expect, test } from './contract'
import { fallback } from './api-defaults'
import { capabilitiesFor } from './capabilities'

const base = { url: 'https://apprise.example.test', username: '', urlFromEnvironment: false, usernameFromEnvironment: false, keyFromEnvironment: false, passwordFromEnvironment: false, keyConfigured: true, passwordConfigured: false, keyUnreadable: false, passwordUnreadable: false, secretsEnabled: true, configured: true }

async function openTimeline(page: import('./contract').Page, richAvailable: boolean) {
    const puts: unknown[] = []
    let current = { ...base, richAvailable, richEnabled: false, disabledEvents: [] as string[] }
    await page.route('**/api/v1/**', route => {
        const request = route.request()
        const path = new URL(request.url()).pathname
        if (path.endsWith('/auth/me')) return route.fulfill({ json: { user: { id: 'u1', role: 'superuser', displayName: 'Admin' }, capabilities: capabilitiesFor('superuser'), csrfToken: 'csrf', mustChangePassword: false, localAdministrator: false, automaticApproval: [] } })
        if (path.endsWith('/admin/status')) return route.fulfill({ json: { providers: [{ key: 'apprise', name: 'Apprise', configured: true }], sources: [], recentErrors: [] } })
        if (path.includes('/admin/settings/apprise/destinations')) return route.fulfill({ json: { editable: true, revision: 'r1', destinations: [] } })
        if (path.endsWith('/admin/settings/apprise')) {
            if (request.method() === 'PUT') {
                puts.push({ body: request.postDataJSON(), csrf: request.headers()['x-csrf-token'] })
                const body = request.postDataJSON() as { richEnabled?: boolean; disabledEvents?: string[] }
                current = { ...current, richEnabled: body.richEnabled ?? current.richEnabled, disabledEvents: body.disabledEvents ?? current.disabledEvents }
            }
            return route.fulfill({ json: current })
        }
        return fallback(route)
    })
    await page.goto('/settings?tab=notifications')
    await page.getByRole('button', { name: 'Configure', exact: true }).click()
    return { puts, dialog: page.getByRole('dialog', { name: 'Configure Apprise' }) }
}

test('rich Discord messages cannot be switched on until the templates are mounted', async ({ page }) => {
    const { dialog } = await openTimeline(page, false)
    await expect(dialog.getByRole('checkbox', { name: 'Send rich Discord messages' })).toBeDisabled()
    await expect(dialog.getByText('Set REQUESTARR_APPRISE_RICH_TEMPLATE_DIR')).toBeVisible()
})

test('a superuser turns rich messages on and switches one event off', async ({ page }) => {
    const { puts, dialog } = await openTimeline(page, true)
    await dialog.getByRole('checkbox', { name: 'Send rich Discord messages' }).check()
    await dialog.getByRole('checkbox', { name: 'Issue updated' }).uncheck()
    await dialog.getByRole('button', { name: 'Save Timeline Settings' }).click()
    await expect(dialog.getByRole('status').filter({ hasText: 'Discord timeline settings saved' })).toBeVisible()
    expect(puts).toEqual([{ body: { richEnabled: true, disabledEvents: ['issue_updated'] }, csrf: 'csrf' }])
})
