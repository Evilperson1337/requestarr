import { expect, test, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { capabilitiesFor } from './capabilities'

// The My account dialog shows the person, what their role allows and how they sign in, from the session alone.

async function open(page: Page, role: 'requester' | 'superuser', localAdministrator = false) {
    await page.route('**/api/v1/**', route => {
        const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
        if (path === '/auth/me') return route.fulfill({ json: { user: { id: 'u1', role, displayName: 'Alex Morgan', email: 'alex@example.test' }, capabilities: capabilitiesFor(role), csrfToken: 'csrf', localAdministrator } })
        if (path === '/notifications/summary') return route.fulfill({ json: { unread: 0 } })
        return route.fulfill({ json: { items: [], nextCursor: null, configured: false, enabled: false, open: 0, requested: 0, unread: 0 } })
    })
    await page.goto('/')
    await page.getByRole('heading', { name: 'Request Something' }).waitFor()
}

async function openDialog(page: Page) {
    if ((await page.getByRole('button', { name: 'My account' }).count()) === 0) await page.getByRole('button', { name: 'Alex Morgan' }).first().click()
    await page.getByRole('button', { name: 'My account' }).click()
    return page.getByRole('dialog', { name: 'My account' })
}

test('a requester sees their identity, what the role allows and single sign-on', async ({ page }) => {
    await open(page, 'requester')
    await page.getByRole('button', { name: 'Alex Morgan' }).first().click()
    const dialog = await openDialog(page)
    await expect(dialog.getByText('Alex Morgan', { exact: true })).toBeVisible()
    await expect(dialog.getByText('Requester', { exact: true })).toBeVisible()
    const permissions = dialog.getByRole('list')
    await expect(permissions.getByRole('listitem').filter({ hasText: 'Browse library' })).toContainText('Allowed')
    await expect(permissions.getByRole('listitem').filter({ hasText: 'Submit requests' })).toContainText('Allowed')
    await expect(permissions.getByRole('listitem').filter({ hasText: 'Manage system' })).toContainText('Not allowed')
    await expect(dialog.getByText('Single sign-on')).toBeVisible()
})

test('a superuser who is the local administrator sees the built-in account and every permission', async ({ page }) => {
    await open(page, 'superuser', true)
    await page.getByRole('button', { name: 'Alex Morgan' }).first().click()
    const dialog = await openDialog(page)
    await expect(dialog.getByText('Superuser', { exact: true })).toBeVisible()
    await expect(dialog.getByRole('listitem').filter({ hasText: 'Manage access' })).toContainText('Allowed')
    await expect(dialog.getByText('Built-in local administrator')).toBeVisible()
})

test('Escape closes the dialog and focus returns to the avatar', async ({ page }) => {
    await open(page, 'requester')
    await page.getByRole('button', { name: 'Alex Morgan' }).first().click()
    await openDialog(page)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog', { name: 'My account' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Alex Morgan' })).toBeFocused()
})

test('the account dialog has no accessibility violations', async ({ page }) => {
    await open(page, 'requester')
    await page.getByRole('button', { name: 'Alex Morgan' }).first().click()
    await openDialog(page)
    const results = await new AxeBuilder({ page }).include('[role="dialog"]').analyze()
    expect(results.violations).toEqual([])
})

// Library preferences opens the Library, where the shelf order is set.
test('Library preferences from the account menu opens the Library', async ({ page }) => {
    await open(page, 'requester')
    await page.getByRole('button', { name: 'Alex Morgan' }).first().click()
    await page.getByRole('link', { name: 'Library preferences' }).click()
    await expect(page).toHaveURL(/\/library$/)
    await expect(page.getByRole('heading', { name: 'Library', exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Library preferences' })).toHaveCount(0)
})
