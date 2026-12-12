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
