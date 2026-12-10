import { expect, test, type Page } from './contract'
import { fallback } from './api-defaults'
import AxeBuilder from '@axe-core/playwright'
import { capabilitiesFor } from './capabilities'

// Ticket 14: the account page shows who the person is and what their role allows, read-only; the
// shelf order shown is the Library's saved choice; signing in and out keeps nothing from the last account.

async function open(page: Page, role: string, shelves: string[] | 'fail' = ['movie', 'tv']) {
    await page.route('**/api/v1/**', route => {
        const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
        if (path === '/auth/me') return route.fulfill({ json: { user: { id: 'u1', role, displayName: 'Ana Test', email: 'ana@example.test' }, capabilities: capabilitiesFor(role), csrfToken: 'csrf', mustChangePassword: false, localAdministrator: false, automaticApproval: [] } })
        if (path === '/account/preferences') return shelves === 'fail' ? route.fulfill({ status: 500, json: { error: { code: 'preferences_failed', message: 'could not load', requestId: 'r' } } }) : route.fulfill({ json: { libraryShelves: shelves } })
        if (path === '/notifications/summary') return route.fulfill({ json: { unread: 0 } })
        return fallback(route)
    })
    await page.goto('/account')
}

test('the account page shows identity, the role and its capabilities, read-only', async ({ page }) => {
    await open(page, 'requester')
    const identity = page.getByRole('region', { name: 'Your account' })
    await expect(identity).toContainText('Ana Test')
    await expect(identity).toContainText('ana@example.test')
    await expect(identity).toContainText('Requester')
    await expect(identity.getByRole('textbox')).toHaveCount(0)
    const caps = page.getByRole('region', { name: 'What your role allows' })
    await expect(caps).toContainText('Request titles')
    await expect(caps).not.toContainText('Manage the system')
})

test('the shelf order shown is the Library’s saved order and links to Library to change it', async ({ page }) => {
    await open(page, 'viewer', ['tv', 'movie'])
    await expect(page.getByText('Your shelves appear in this order: TV, Movies.')).toBeVisible()
    await page.getByRole('link', { name: 'Change the order in Library' }).click()
    await expect(page).toHaveURL(/\/library$/)
})

test('a shelf order that cannot load says so rather than showing an empty list', async ({ page }) => {
    await open(page, 'requester', 'fail')
    await expect(page.getByRole('alert')).toContainText('Could not load your shelf order.')
})

test('the account page has no accessibility violations', async ({ page }) => {
    await open(page, 'superuser')
    await expect(page.getByRole('heading', { name: 'Account', level: 1 })).toBeVisible()
    const results = await new AxeBuilder({ page }).analyze()
    expect(results.violations).toEqual([])
})
