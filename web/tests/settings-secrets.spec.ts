import { expect, test } from './contract'
import { fallback } from './api-defaults'
import { capabilitiesFor } from './capabilities'

const secretList = [
    ['tmdb_read_token', 'TMDB read token'], ['igdb_client_secret', 'IGDB client secret'], ['apprise_config_key', 'Apprise configuration key'],
    ['navidrome_password', 'Navidrome password'], ['jellyfin_api_key', 'Jellyfin API key'], ['plex_token', 'Plex token'], ['romm_token', 'RomM token'],
]

test('stored credentials shows sources and filters entries needing attention', async ({ page }) => {
    await page.route('**/api/v1/**', route => {
        const path = new URL(route.request().url()).pathname
        if (path.endsWith('/auth/me')) return route.fulfill({ json: { user: { id: 'u1', role: 'superuser', displayName: 'Admin' }, capabilities: capabilitiesFor('superuser'), csrfToken: 'csrf', mustChangePassword: false, localAdministrator: false, automaticApproval: [] } })
        if (path.endsWith('/admin/secrets')) return route.fulfill({ json: { enabled: true, secrets: [
            { name: 'plex_token', label: 'Plex token', envVar: 'PLEX_TOKEN', configured: true, source: 'stored', unreadable: false, pendingRestart: false },
            { name: 'jellyfin_api_key', label: 'Jellyfin API key', envVar: 'JELLYFIN_KEY', configured: true, source: 'stored secret unreadable', unreadable: true, pendingRestart: false },
        ] } })
        if (path.endsWith('/admin/status')) return route.fulfill({ json: { providers: [], sources: [], recentErrors: [] } })
        return fallback(route)
    })
    await page.goto('/settings?tab=credentials')
    const table = page.getByRole('region', { name: 'Integration Credentials' })
    await expect(table).toContainText('Plex token')
    await expect(table).toContainText('Unreadable')
    await page.getByRole('button', { name: 'Needs Attention (1)' }).click()
    await expect(table).toContainText('Jellyfin API key')
    await expect(table).not.toContainText('Plex token')
    await expect(table.getByRole('link', { name: 'View Settings' })).toHaveAttribute('href', '/settings?tab=libraries#group-libraries')
})

test('Settings exposes a field for every stored secret', async ({ page }) => {
    await page.route('**/api/v1/**', route => {
        const path = new URL(route.request().url()).pathname
        if (path.endsWith('/auth/me')) return route.fulfill({ json: { user: { id: 'u1', role: 'superuser', email: 'a@example.test', displayName: 'Admin' }, capabilities: capabilitiesFor('superuser'), csrfToken: 'csrf', mustChangePassword: false, localAdministrator: false, automaticApproval: [] } })
        if (path.endsWith('/admin/secrets')) return route.fulfill({ json: { enabled: true, secrets: secretList.map(([name, label]) => ({ name, label, envVar: 'X', configured: false, source: 'none', unreadable: false, pendingRestart: false })) } })
        if (path.endsWith('/admin/status')) return route.fulfill({ json: { providers: [{ key: 'tmdb', name: 'TMDB', configured: false }, { key: 'igdb', name: 'IGDB', configured: false }, { key: 'apprise', name: 'Apprise', configured: false }], sources: [], recentErrors: [] } })
        if (path.endsWith('/admin/library-connections')) return route.fulfill({ json: { connections: [['jellyfin', 'Jellyfin', 'jellyfin_api_key', 'Jellyfin API key'], ['plex', 'Plex', 'plex_token', 'Plex token'], ['romm', 'RomM', 'romm_token', 'RomM token'], ['navidrome', 'Navidrome', 'navidrome_password', 'Navidrome password']].map(([slug, name, secret, label]) => ({ slug, name, url: '', urlFromEnvironment: false, urlEnv: 'X', saved: false, takesUsername: slug === 'navidrome', username: '', active: false, missing: [], credentials: [{ secret, label, configured: false, source: 'none', unreadable: false }] })) } })
        if (path.endsWith('/admin/job-runs')) return route.fulfill({ json: { sources: [] } })
        if (path.endsWith('/admin/users')) return route.fulfill({ json: { users: [], rolesFromGroups: false } })
        if (path.endsWith('/admin/match-suggestions')) return route.fulfill({ json: { items: [] } })
        return fallback(route)
    })
    // Every credential sits in its integration's card, behind its Set Up button, on the page for that area.
    const pages: [string, number, string[]][] = [
        ['libraries', 4, ['Jellyfin API key', 'Plex token', 'RomM token', 'Navidrome password']],
        ['metadata', 2, ['TMDB read token', 'IGDB client secret']],
        ['notifications', 1, ['Apprise configuration key']],
    ]
    for (const [area, count, labels] of pages) {
        await page.goto(`/settings?tab=${area}`)
        const buttons = page.getByRole('button', { name: 'Set Up' })
        await expect(buttons).toHaveCount(count)
        for (let i = 0; i < count; i++) {
            await buttons.nth(i).click()
            const dialog = page.getByRole('dialog')
            await expect(dialog.getByLabel(labels[i]).first()).toBeVisible()
            await dialog.getByRole('button', { name: 'Close', exact: true }).click()
        }
    }
})

async function mockIgdb(page: import('./contract').Page, igdb: { clientId: string; fromEnvironment: boolean }) {
    const puts: { body: any; csrf?: string }[] = []
    await page.route('**/api/v1/**', route => {
        const request = route.request()
        const path = new URL(request.url()).pathname
        if (path.endsWith('/auth/me')) return route.fulfill({ json: { user: { id: 'u1', role: 'superuser', email: 'a@example.test', displayName: 'Admin' }, capabilities: capabilitiesFor('superuser'), csrfToken: 'csrf', mustChangePassword: false, localAdministrator: false, automaticApproval: [] } })
        if (path.endsWith('/admin/settings/igdb')) {
            if (request.method() === 'PUT') { puts.push({ body: request.postDataJSON(), csrf: request.headers()['x-csrf-token'] }); igdb = { clientId: request.postDataJSON().clientId, fromEnvironment: false }; return route.fulfill({ json: igdb }) }
            return route.fulfill({ json: igdb })
        }
        if (path.endsWith('/admin/status')) return route.fulfill({ json: { providers: [{ key: 'tmdb', name: 'TMDB', configured: false }, { key: 'igdb', name: 'IGDB', configured: false }], sources: [], recentErrors: [] } })
        if (path.endsWith('/admin/secrets')) return route.fulfill({ json: { enabled: true, secrets: [{ name: 'igdb_client_secret', label: 'IGDB client secret', envVar: 'X', configured: false, source: 'none', unreadable: false, pendingRestart: false }] } })
        if (path.endsWith('/admin/library-connections')) return route.fulfill({ json: { connections: [] } })
        if (path.endsWith('/admin/job-runs')) return route.fulfill({ json: { sources: [] } })
        if (path.endsWith('/admin/users')) return route.fulfill({ json: { users: [], rolesFromGroups: false } })
        if (path.endsWith('/admin/match-suggestions')) return route.fulfill({ json: { items: [] } })
        return fallback(route)
    })
    return puts
}

test('the IGDB Client ID is a live field beside the IGDB secret and saves with the CSRF token', async ({ page }) => {
    const puts = await mockIgdb(page, { clientId: 'twitch-old', fromEnvironment: false })
    await page.goto('/settings?tab=metadata')
    const card = page.getByRole('listitem').filter({ hasText: 'IGDB' })
    await card.getByRole('button', { name: /Hide Settings|Set Up/ }).first().click()
    const field = card.getByLabel('IGDB Client ID')
    await expect(field).toHaveValue('twitch-old')
    await expect(card.getByLabel('IGDB client secret')).toBeVisible()
    await field.fill('twitch-new')
    await card.getByRole('button', { name: 'Save IGDB Client ID' }).click()
    await expect(card.getByRole('status')).toContainText('saved and applied')
    expect(puts).toEqual([{ body: { clientId: 'twitch-new' }, csrf: 'csrf' }])
})

test('Cancel confirms before discarding unsaved metadata credentials and the IGDB Client ID', async ({ page }) => {
    const puts = await mockIgdb(page, { clientId: 'twitch-old', fromEnvironment: false })
    await page.goto('/settings?tab=metadata')
    const card = page.getByRole('listitem').filter({ hasText: 'IGDB' })
    await card.getByRole('button', { name: /^(Configure|Set Up)$/ }).click()
    await card.getByLabel('IGDB Client ID').fill('twitch-draft')
    await card.getByRole('button', { name: 'Cancel' }).click()
    await expect(card.getByRole('alertdialog', { name: 'Discard unsaved changes?' })).toBeVisible()
    await card.getByRole('button', { name: 'Keep Editing' }).click()
    await card.getByLabel('IGDB client secret').fill('secret-draft')
    await card.getByRole('button', { name: 'Cancel' }).click()
    await card.getByRole('button', { name: 'Discard Changes' }).click()
    await card.getByRole('button', { name: 'Set Up' }).click()
    await expect(card.getByLabel('IGDB Client ID')).toHaveValue('twitch-old')
    await expect(card.getByLabel('IGDB client secret')).toHaveValue('')
    expect(puts).toEqual([])
    await expect(page.getByText('secret-draft')).toHaveCount(0)
})

test('an IGDB Client ID set by the environment is shown read-only', async ({ page }) => {
    const puts = await mockIgdb(page, { clientId: 'from-env', fromEnvironment: true })
    await page.goto('/settings?tab=metadata')
    const card = page.getByRole('listitem').filter({ hasText: 'IGDB' })
    await card.getByRole('button', { name: /Hide Settings|Set Up/ }).first().click()
    await expect(card.getByLabel('IGDB Client ID')).toHaveValue('from-env')
    await expect(card.getByLabel('IGDB Client ID')).toBeDisabled()
    await expect(card.getByText('REQUESTARR_IGDB_CLIENT_ID')).toBeVisible()
    await expect(card.getByRole('button', { name: 'Save IGDB Client ID' })).toBeDisabled()
    expect(puts).toEqual([])
})

test('the metadata and notification secrets say saved and applied, with no restart wording', async ({ page }) => {
    const puts: string[] = []
    let failNext = false
    await page.route('**/api/v1/**', route => {
        const request = route.request()
        const path = new URL(request.url()).pathname
        if (path.endsWith('/auth/me')) return route.fulfill({ json: { user: { id: 'u1', role: 'superuser', email: 'a@example.test', displayName: 'Admin' }, capabilities: capabilitiesFor('superuser'), csrfToken: 'csrf', mustChangePassword: false, localAdministrator: false, automaticApproval: [] } })
        if (path.includes('/admin/secrets/')) {
            puts.push(request.method() + ' ' + path.split('/').pop())
            if (failNext) return route.fulfill({ status: 500, json: { error: { code: 'settings_not_applied', message: 'the change was saved but could not be applied; the previous configuration is still in use', requestId: 'req-test' } } })
            return route.fulfill({ status: 204, body: '' })
        }
        if (path.endsWith('/admin/secrets')) return route.fulfill({ json: { enabled: true, secrets: secretList.slice(0, 3).map(([name, label]) => ({ name, label, envVar: 'X', configured: false, source: 'none', unreadable: false, pendingRestart: false })) } })
        if (path.endsWith('/admin/settings/igdb')) return route.fulfill({ json: { clientId: '', fromEnvironment: false } })
        if (path.endsWith('/admin/status')) return route.fulfill({ json: { providers: [{ key: 'tmdb', name: 'TMDB', configured: false }, { key: 'igdb', name: 'IGDB', configured: false }, { key: 'apprise', name: 'Apprise', configured: false }], sources: [], recentErrors: [] } })
        if (path.endsWith('/admin/library-connections')) return route.fulfill({ json: { connections: [] } })
        if (path.endsWith('/admin/job-runs')) return route.fulfill({ json: { sources: [] } })
        if (path.endsWith('/admin/users')) return route.fulfill({ json: { users: [], rolesFromGroups: false } })
        if (path.endsWith('/admin/match-suggestions')) return route.fulfill({ json: { items: [] } })
        return fallback(route)
    })
    await page.goto('/settings?tab=metadata')
    await expect(page.getByText('apply after a restart')).toHaveCount(0)
    const tmdb = page.getByRole('listitem').filter({ hasText: 'TMDB' }).first()
    await tmdb.getByRole('button', { name: /Hide Settings|Set Up/ }).first().click()
    await expect(tmdb.getByText('applies at once')).toBeVisible()
    await tmdb.getByLabel('TMDB read token').fill('a-token')
    await tmdb.getByRole('button', { name: /^Save/ }).first().click()
    await expect(tmdb.getByRole('status')).toContainText('saved and applied')
    await expect(tmdb).not.toContainText('restart')
    failNext = true
    await tmdb.getByLabel('TMDB read token').fill('another')
    await tmdb.getByRole('button', { name: /^Save/ }).first().click()
    await expect(tmdb.getByRole('alert')).toContainText('could not be applied')
    expect(puts).toEqual(['PUT tmdb_read_token', 'PUT tmdb_read_token'])
})

// Ticket 10: a stored value is cleared only after the person confirms, and cancelling keeps it.
test('clearing a stored value asks first, and cancelling keeps the value', async ({ page }) => {
    let cleared = false
    await page.route('**/api/v1/**', route => {
        const request = route.request(), path = new URL(request.url()).pathname
        if (path.endsWith('/auth/me')) return route.fulfill({ json: { user: { id: 'u1', role: 'superuser', email: 'a@example.test', displayName: 'Admin' }, capabilities: capabilitiesFor('superuser'), csrfToken: 'csrf', mustChangePassword: false, localAdministrator: false, automaticApproval: [] } })
        if (path.endsWith('/admin/secrets/tmdb_read_token') && request.method() === 'DELETE') { cleared = true; return route.fulfill({ status: 204, body: '' }) }
        if (path.endsWith('/admin/secrets')) return route.fulfill({ json: { enabled: true, secrets: secretList.map(([name, label]) => ({ name, label, envVar: 'X', configured: name === 'tmdb_read_token', source: name === 'tmdb_read_token' ? 'stored' : 'none', unreadable: false, pendingRestart: false })) } })
        if (path.endsWith('/admin/status')) return route.fulfill({ json: { providers: [{ key: 'tmdb', name: 'TMDB', configured: true }, { key: 'igdb', name: 'IGDB', configured: false }, { key: 'apprise', name: 'Apprise', configured: false }], sources: [], recentErrors: [] } })
        if (path.endsWith('/admin/library-connections')) return route.fulfill({ json: { connections: [] } })
        if (path.endsWith('/admin/job-runs')) return route.fulfill({ json: { sources: [] } })
        if (path.endsWith('/admin/users')) return route.fulfill({ json: { users: [], rolesFromGroups: false } })
        if (path.endsWith('/admin/match-suggestions')) return route.fulfill({ json: { items: [] } })
        return fallback(route)
    })
    await page.goto('/settings?tab=metadata')
    await page.getByRole('listitem').filter({ hasText: 'TMDB' }).getByRole('button', { name: /Configure|Set Up/ }).click()
    page.once('dialog', dialog => void dialog.dismiss())
    await page.getByRole('button', { name: 'Clear Stored Credential', exact: true }).first().click()
    await page.waitForTimeout(300)
    expect(cleared).toBe(false)
    page.once('dialog', dialog => { expect(dialog.message()).toContain('cannot be shown again'); void dialog.accept() })
    await page.getByRole('button', { name: 'Clear Stored Credential', exact: true }).first().click()
    await expect.poll(() => cleared).toBe(true)
})

// Ticket 10: a stored value shadowed by the environment and a stored value that cannot be read are each explained, not hidden.
test('a shadowed stored value and an unreadable one are each explained in Settings', async ({ page }) => {
    await page.route('**/api/v1/**', route => {
        const path = new URL(route.request().url()).pathname
        if (path.endsWith('/auth/me')) return route.fulfill({ json: { user: { id: 'u1', role: 'superuser', email: 'a@example.test', displayName: 'Admin' }, capabilities: capabilitiesFor('superuser'), csrfToken: 'csrf', mustChangePassword: false, localAdministrator: false, automaticApproval: [] } })
        if (path.endsWith('/admin/secrets')) return route.fulfill({ json: { enabled: true, secrets: secretList.map(([name, label]) => ({
            name, label, envVar: 'REQUESTARR_' + name.toUpperCase(), configured: name !== 'igdb_client_secret',
            source: name === 'tmdb_read_token' ? 'stored (shadowed by environment)' : name === 'igdb_client_secret' ? 'stored' : 'none',
            unreadable: name === 'igdb_client_secret', pendingRestart: false })) } })
        if (path.endsWith('/admin/status')) return route.fulfill({ json: { providers: [{ key: 'tmdb', name: 'TMDB', configured: true }, { key: 'igdb', name: 'IGDB', configured: false }, { key: 'apprise', name: 'Apprise', configured: false }], sources: [], recentErrors: [] } })
        if (path.endsWith('/admin/library-connections')) return route.fulfill({ json: { connections: [] } })
        if (path.endsWith('/admin/job-runs')) return route.fulfill({ json: { sources: [] } })
        if (path.endsWith('/admin/users')) return route.fulfill({ json: { users: [], rolesFromGroups: false } })
        if (path.endsWith('/admin/match-suggestions')) return route.fulfill({ json: { items: [] } })
        return fallback(route)
    })
    await page.goto('/settings?tab=libraries')
    await expect(page.getByRole('status').filter({ hasText: 'shadowed by the environment variable' })).toContainText('REQUESTARR_TMDB_READ_TOKEN')
    await expect(page.getByRole('button', { name: 'Clear stored TMDB read token' })).toBeVisible()
    await expect(page.getByRole('alert').filter({ hasText: 'stored secret unreadable' })).toContainText('REQUESTARR_SECRETS_KEY')
})
