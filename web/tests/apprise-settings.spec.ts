import { expect, test } from './contract'
import { fallback } from './api-defaults'
import { capabilitiesFor } from './capabilities'

test('a superuser saves an Apprise connection without exposing credentials', async ({ page }) => {
    let saved: unknown
    let settings = { url: '', username: '', urlFromEnvironment: false, usernameFromEnvironment: false, keyFromEnvironment: false, passwordFromEnvironment: false, keyConfigured: false, passwordConfigured: false, keyUnreadable: false, passwordUnreadable: false, secretsEnabled: true, configured: false }
    await page.route('**/api/v1/**', route => {
        const request = route.request()
        const path = new URL(request.url()).pathname
        if (path.endsWith('/auth/me')) return route.fulfill({ json: { user: { id: 'u1', role: 'superuser', displayName: 'Admin' }, capabilities: capabilitiesFor('superuser'), csrfToken: 'csrf', mustChangePassword: false, localAdministrator: false, automaticApproval: [] } })
        if (path.endsWith('/admin/status')) return route.fulfill({ json: { providers: [{ key: 'apprise', name: 'Apprise', configured: settings.configured }], sources: [], recentErrors: [] } })
        if (path.endsWith('/admin/settings/apprise')) {
            if (request.method() === 'PUT') {
                saved = request.postDataJSON()
                settings = { ...settings, url: 'http://192.168.1.20:8000', username: 'operator', keyConfigured: true, passwordConfigured: true, configured: true }
            }
            return route.fulfill({ json: settings })
        }
        return fallback(route)
    })
    await page.goto('/settings?tab=notifications')
    await page.getByRole('button', { name: 'Set Up' }).click()
    const dialog = page.getByRole('dialog', { name: 'Configure Apprise' })
    await dialog.getByLabel('Apprise API address').fill('http://192.168.1.20:8000')
    await dialog.getByLabel('Apprise configuration key').fill('key-canary')
    await dialog.getByLabel('API username (optional)').fill('operator')
    await dialog.getByLabel('API password (optional)').fill('password-canary')
    await dialog.getByRole('button', { name: 'Save and Apply' }).click()
    await expect(dialog.getByRole('status')).toContainText('saved and applied')
    expect(saved).toEqual({ url: 'http://192.168.1.20:8000', username: 'operator', key: 'key-canary', password: 'password-canary' })
    await expect(dialog.getByLabel('Apprise configuration key')).toHaveValue('')
    await expect(dialog.getByLabel('API password (optional)')).toHaveValue('')
    expect(await page.evaluate(() => JSON.stringify({ local: { ...localStorage }, session: { ...sessionStorage } }))).not.toContain('password-canary')
})

test('the Apprise form is usable by keyboard on a narrow screen', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.route('**/api/v1/**', route => {
        if (new URL(route.request().url()).pathname.endsWith('/auth/me')) return route.fulfill({ json: { user: { id: 'u1', role: 'superuser', displayName: 'Admin' }, capabilities: capabilitiesFor('superuser'), csrfToken: 'csrf', mustChangePassword: false, localAdministrator: false, automaticApproval: [] } })
        if (new URL(route.request().url()).pathname.endsWith('/admin/status')) return route.fulfill({ json: { providers: [{ key: 'apprise', name: 'Apprise', configured: false }], sources: [], recentErrors: [] } })
        if (new URL(route.request().url()).pathname.endsWith('/admin/settings/apprise')) return route.fulfill({ json: { url: '', username: '', urlFromEnvironment: false, usernameFromEnvironment: false, keyFromEnvironment: false, passwordFromEnvironment: false, keyConfigured: false, passwordConfigured: false, keyUnreadable: false, passwordUnreadable: false, secretsEnabled: true, configured: false } })
        return fallback(route)
    })
    await page.goto('/settings?tab=notifications')
    await page.getByRole('button', { name: 'Set Up' }).focus()
    await page.keyboard.press('Enter')
    const dialog = page.getByRole('dialog', { name: 'Configure Apprise' })
    await expect(dialog).toBeVisible()
    await dialog.getByLabel('Apprise API address').focus()
    await page.keyboard.type('https://apprise.example.test')
    await page.keyboard.press('Tab')
    await expect(dialog.getByLabel('Apprise configuration key')).toBeFocused()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

const configured = { url: 'https://apprise.example.test', username: '', urlFromEnvironment: false, usernameFromEnvironment: false, keyFromEnvironment: false, passwordFromEnvironment: false, keyConfigured: true, passwordConfigured: false, keyUnreadable: false, passwordUnreadable: false, secretsEnabled: true, configured: true }

async function openConfigured(page: import('./contract').Page, answer: (calls: string[]) => { status?: number; json: unknown }) {
    const calls: string[] = []
    await page.route('**/api/v1/**', route => {
        const request = route.request()
        const path = new URL(request.url()).pathname
        if (path.endsWith('/auth/me')) return route.fulfill({ json: { user: { id: 'u1', role: 'superuser', displayName: 'Admin' }, capabilities: capabilitiesFor('superuser'), csrfToken: 'csrf', mustChangePassword: false, localAdministrator: false, automaticApproval: [] } })
        if (path.endsWith('/admin/status')) return route.fulfill({ json: { providers: [{ key: 'apprise', name: 'Apprise', configured: true }], sources: [], recentErrors: [] } })
        if (path.endsWith('/admin/settings/apprise/test')) { calls.push(`${request.method()} csrf=${request.headers()['x-csrf-token']}`); return route.fulfill(answer(calls)) }
        if (path.endsWith('/admin/settings/apprise')) return route.fulfill({ json: configured })
        return fallback(route)
    })
    await page.goto('/settings?tab=notifications')
    await page.getByRole('button', { name: 'Configure', exact: true }).click()
    return { calls, dialog: page.getByRole('dialog', { name: 'Configure Apprise' }) }
}

for (const [outcome, message] of [
    ['delivered', 'Apprise accepted the test notification'],
    ['rejected', 'nothing was sent'],
    ['uncertain', 'The result is uncertain'],
] as const) {
    test(`a test notification that is ${outcome} says so and is sent once`, async ({ page }) => {
        const { calls, dialog } = await openConfigured(page, () => ({ json: { outcome } }))
        await dialog.getByRole('button', { name: 'Send Test Notification' }).click()
        await expect(dialog.getByRole('status').filter({ hasText: message })).toBeVisible()
        expect(calls).toEqual(['POST csrf=csrf'])
    })
}

test('a test is refused with guidance when Apprise is not configured', async ({ page }) => {
    const { dialog } = await openConfigured(page, () => ({ status: 409, json: { error: { code: 'apprise_not_configured', message: 'save first', requestId: 'req-test' } } }))
    await dialog.getByRole('button', { name: 'Send Test Notification' }).click()
    await expect(dialog.getByRole('alert')).toContainText('Save the Apprise address and configuration key')
})

test('the test button waits for unsaved changes and works by keyboard on a phone', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    const { calls, dialog } = await openConfigured(page, () => ({ json: { outcome: 'delivered' } }))
    const send = dialog.getByRole('button', { name: 'Send Test Notification' })
    await dialog.getByLabel('Apprise API address').fill('https://other.example.test')
    await expect(send).toBeDisabled()
    await expect(dialog.getByText('Save your changes first')).toBeVisible()
    await dialog.getByLabel('Apprise API address').fill(configured.url)
    await expect(send).toBeEnabled()
    await send.focus()
    await page.keyboard.press('Enter')
    await expect(dialog.getByRole('status').filter({ hasText: 'Apprise accepted' })).toBeVisible()
    expect(calls).toHaveLength(1)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})
