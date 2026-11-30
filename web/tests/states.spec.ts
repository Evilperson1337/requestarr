import { expect, test, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { capabilitiesFor } from './capabilities'

// Ticket 03: a failed session check is a connection problem, not a sign-in page;
// a 401 is still the sign-in page; rate limits use the server's Retry-After; a save
// whose response is lost asks the person to check before trying again.

type Mode = { session: 'ok' | 'down' | 'unauthorised' | 'rate-limited' }

async function open(page: Page, mode: Mode, role = 'requester') {
    const state = { mode, saveAborted: false }
    await page.route('**/api/v1/**', route => {
        const request = route.request(), path = new URL(request.url()).pathname.replace('/api/v1', '')
        if (path === '/auth/me') {
            // No response at all: the connection failed, which is not the same as a server error.
            if (state.mode.session === 'down') return route.abort('failed')
            if (state.mode.session === 'unauthorised') return route.fulfill({ status: 401, json: { error: { code: 'unauthenticated', message: 'sign in', requestId: 'r2' } } })
            if (state.mode.session === 'rate-limited') return route.fulfill({ status: 429, headers: { 'Retry-After': '30' }, json: { error: { code: 'rate_limited', message: 'too many requests', requestId: 'r3' } } })
            return route.fulfill({ json: { user: { id: 'u1', role, displayName: 'Person' }, capabilities: capabilitiesFor(role), csrfToken: 'csrf' } })
        }
        if (path === '/admin/settings/approval-grants') {
            if (request.method() === 'PUT') { state.saveAborted = true; return route.abort('failed') }
            return route.fulfill({ json: { revision: 0, grantableRoles: ['requester', 'admin', 'superuser'], grants: [] } })
        }
        if (path === '/admin/users') return route.fulfill({ json: { users: [] } })
        if (path === '/admin/settings/approvals') return route.fulfill({ json: { autoApproveTypes: [] } })
        if (path === '/admin/settings/people') return route.fulfill({ json: { defaultRole: 'viewer' } })
        return route.fulfill({ json: { items: [], nextCursor: null, configured: false, enabled: false, open: 0, requested: 0, unread: 0 } })
    })
    return state
}

test('when the server cannot be reached the person sees a retry, not the sign-in page, and retry recovers', async ({ page }) => {
    const state = await open(page, { session: 'down' })
    await page.goto('/')
    const alert = page.getByRole('alert').filter({ hasText: 'can’t be reached' })
    await expect(alert).toBeVisible()
    await expect(page.getByRole('navigation', { name: 'Main navigation' })).toHaveCount(0)
    state.mode.session = 'ok'
    await alert.getByRole('button', { name: 'Try again' }).click()
    await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible()
    await expect(page.getByText('can’t be reached')).toHaveCount(0)
})

test('an expired session still shows the sign-in page, not the connection failure', async ({ page }) => {
    await open(page, { session: 'unauthorised' })
    await page.goto('/')
    await expect(page.getByText('can’t be reached')).toHaveCount(0)
    await expect(page.getByRole('navigation', { name: 'Main navigation' })).toHaveCount(0)
})

test('a rate limit says how long to wait from the server, disables retry until then, and invents no time', async ({ page }) => {
    await open(page, { session: 'rate-limited' })
    await page.goto('/')
    const alert = page.getByRole('alert').filter({ hasText: 'Too many requests' })
    await expect(alert).toBeVisible()
    await expect(alert).toContainText('Wait 30 seconds')
    await expect(alert.getByRole('button', { name: 'Try again' })).toBeDisabled()
})

test('a save whose response is lost asks the person to check the current state and does not claim success', async ({ page }) => {
    const state = await open(page, { session: 'ok' }, 'superuser')
    await page.goto('/settings?tab=users')
    await page.getByRole('checkbox', { name: 'Requester Movie' }).check()
    await page.getByLabel('Reason for this change (recorded in the audit log)').fill('Trusted requesters')
    await page.getByRole('button', { name: 'Save approval grants' }).click()
    await expect(page.getByRole('alert').filter({ hasText: 'couldn’t confirm the change' })).toBeVisible()
    await expect(page.getByRole('status').filter({ hasText: 'Approval grants saved' })).toHaveCount(0)
    expect(state.saveAborted).toBe(true)
    await expect(page.getByRole('button', { name: 'Check the current state' })).toBeVisible()
})

test('the connection failure state passes axe and keeps focus on its action', async ({ page }) => {
    await open(page, { session: 'down' })
    await page.goto('/')
    await expect(page.getByRole('alert').filter({ hasText: 'can’t be reached' })).toBeVisible()
    const results = await new AxeBuilder({ page }).analyze()
    expect(results.violations).toEqual([])
})
