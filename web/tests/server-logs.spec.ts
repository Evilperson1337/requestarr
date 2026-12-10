import { expect, test, type Page } from './contract'
import { fallback } from './api-defaults'
import type { ServerLogEntry } from '../src/api'
import { capabilitiesFor } from './capabilities'

const entries: ServerLogEntry[] = [
    { seq: 1, time: '2026-11-07T12:00:00Z', level: 'INFO', message: 'requestarr listening', attrs: [{ key: 'addr', value: ':8080' }] },
    { seq: 2, time: '2026-11-07T12:01:00Z', level: 'WARN', message: 'connection check failed', attrs: [{ key: 'target', value: 'romm' }, { key: 'code', value: 'response_size' }] },
]

async function mock(page: Page, role: string) {
    const calls: string[] = []
    await page.route('**/api/v1/**', async route => {
        const url = new URL(route.request().url())
        const path = url.pathname.replace('/api/v1', '')
        calls.push(`${path}${url.search}`)
        if (path === '/auth/me') return route.fulfill({ json: { user: { id: 'u1', role, displayName: 'Owner', email: 'owner@example.test' }, capabilities: capabilitiesFor(role), csrfToken: 'csrf', mustChangePassword: false, localAdministrator: false, automaticApproval: [] } })
        if (path === '/admin/status') return route.fulfill({ json: { providers: [], sources: [], recentErrors: [] } })
        if (path === '/admin/logs') {
            const level = url.searchParams.get('level')
            return route.fulfill({ json: { entries: level === 'warn' ? entries.filter(e => e.level !== 'INFO') : entries, capacity: 1000 } })
        }
        if (path === '/admin/job-runs') return route.fulfill({ json: { sources: [] } })
        if (path === '/admin/users') return route.fulfill({ json: { users: [], rolesFromGroups: false } })
        if (path === '/admin/match-suggestions') return route.fulfill({ json: { items: [] } })
        if (path === '/notifications') return route.fulfill({ json: { items: [], asOf: '2026-01-01T00:00:00Z' } })
        return fallback(route)
    })
    return calls
}

test('a superuser reads the server logs newest first, filters them and narrows the level', async ({ page }) => {
    const calls = await mock(page, 'superuser')
    await page.goto('/logs')
    const table = page.getByRole('region', { name: 'Server log records' })
    await expect(table.getByRole('row')).toHaveCount(3)
    await expect(table.getByRole('row').nth(1)).toContainText('connection check failed')
    await expect(table.getByRole('row').nth(1)).toContainText('code=response_size')

    await page.getByLabel('Filter').fill('listening')
    await expect(table.getByRole('row')).toHaveCount(2)
    await expect(page.getByRole('status').filter({ hasText: 'records shown' })).toHaveText('1 of 2 records shown.')
    await page.getByLabel('Filter').fill('')

    await page.getByLabel('Show').selectOption('warn')
    await expect(table.getByRole('row')).toHaveCount(2)
    expect(calls).toContain('/admin/logs?level=warn')
})

test('an admin reads the logs from the Logs page, and Settings has no Logs tab', async ({ page }) => {
    const calls = await mock(page, 'admin')
    await page.goto('/settings')
    await expect(page.getByRole('button', { name: 'Activity', exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Logs', exact: true })).toHaveCount(0)
    await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Logs' }).click()
    await expect(page.getByRole('heading', { name: 'Logs', level: 1 })).toBeVisible()
    await expect(page.getByRole('region', { name: 'Server log records' }).getByRole('row')).toHaveCount(3)
    await expect(page.getByRole('heading', { name: 'Diagnostics Tokens' })).toHaveCount(0)
    expect(calls.some(call => call.startsWith('/admin/logs'))).toBe(true)
})

test('a requester has no Logs link and the address shows no logs', async ({ page }) => {
    const calls = await mock(page, 'requester')
    await page.goto('/logs')
    await expect(page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Logs' })).toHaveCount(0)
    await expect(page.getByRole('region', { name: 'Server log records' })).toHaveCount(0)
    expect(calls.some(call => call.startsWith('/admin/logs'))).toBe(false)
})

// Ticket 13: a record open for reading holds new records back, and closing it shows them.
test('new records wait while a record is open and appear when it is closed', async ({ page }) => {
    const served: ServerLogEntry[] = [...entries]
    await page.route('**/api/v1/**', async route => {
        const url = new URL(route.request().url())
        const path = url.pathname.replace('/api/v1', '')
        if (path === '/auth/me') return route.fulfill({ json: { user: { id: 'u1', role: 'superuser', displayName: 'Owner', email: 'owner@example.test' }, capabilities: capabilitiesFor('superuser'), csrfToken: 'csrf', mustChangePassword: false, localAdministrator: false, automaticApproval: [] } })
        if (path === '/admin/logs') {
            const after = Number(url.searchParams.get('after') ?? 0)
            return route.fulfill({ json: { entries: served.filter(e => e.seq > after), capacity: 1000 } })
        }
        if (path === '/admin/status') return route.fulfill({ json: { providers: [], sources: [], recentErrors: [] } })
        if (path === '/admin/job-runs') return route.fulfill({ json: { sources: [] } })
        if (path === '/admin/users') return route.fulfill({ json: { users: [], rolesFromGroups: false } })
        if (path === '/admin/match-suggestions') return route.fulfill({ json: { items: [] } })
        if (path === '/notifications') return route.fulfill({ json: { items: [], asOf: '2026-01-01T00:00:00Z' } })
        return fallback(route)
    })
    await page.goto('/logs')
    const table = page.getByRole('region', { name: 'Server log records' })
    await expect(table.getByRole('row')).toHaveCount(3)
    await page.getByRole('button', { name: 'Inspect requestarr listening' }).click()
    await expect(page.getByRole('region', { name: 'Record Details' })).toContainText('requestarr listening')
    await expect(page.getByRole('region', { name: 'Record Details' }).getByText(':8080')).toBeVisible()
    await page.getByLabel('Follow new records').check()
    served.push({ seq: 3, time: '2026-11-07T12:02:00Z', level: 'INFO', message: 'sync started', attrs: [] })
    await expect(page.getByRole('button', { name: 'Show 1 new record' })).toBeVisible({ timeout: 15000 })
    await expect(table.getByRole('row')).toHaveCount(3)
    await page.getByRole('button', { name: 'Close Record' }).click()
    await expect(table.getByRole('row')).toHaveCount(4)
    await expect(page.getByRole('button', { name: 'Show 1 new record' })).toHaveCount(0)
})
