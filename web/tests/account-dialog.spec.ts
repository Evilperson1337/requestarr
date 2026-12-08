import { expect, test, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { capabilitiesFor } from './capabilities'

// The My Account dialog shows the person, what their role allows and how they sign in, from the session alone.

async function open(page: Page, role: 'requester' | 'superuser', localAdministrator = false) {
    await page.route('**/api/v1/**', route => {
        const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
        if (path === '/auth/me') return route.fulfill({ json: { user: { id: 'u1', role, displayName: 'Alex Morgan', email: 'alex@example.test' }, capabilities: capabilitiesFor(role), csrfToken: 'csrf', localAdministrator, automaticApproval: ['album', 'song'] } })
        if (path === '/notifications/summary') return route.fulfill({ json: { unread: 0 } })
        return route.fulfill({ json: { items: [], nextCursor: null, configured: false, enabled: false, open: 0, requested: 0, unread: 0 } })
    })
    await page.goto('/')
    await page.getByRole('heading', { name: 'Find Something to Request' }).waitFor()
}

async function openDialog(page: Page) {
    if ((await page.getByRole('button', { name: 'My Account' }).count()) === 0) await page.getByRole('button', { name: 'Alex Morgan' }).first().click()
    await page.getByRole('button', { name: 'My Account' }).click()
    return page.getByRole('dialog', { name: 'My Account' })
}

test('a short phone viewport can scroll the account dialog to Done', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 500 })
    await open(page, 'superuser', true)
    const dialog = await openDialog(page)
    const done = dialog.getByRole('button', { name: 'Done' })
    await done.scrollIntoViewIfNeeded()
    const box = await done.boundingBox()
    expect(box).not.toBeNull()
    expect(box!.y + box!.height).toBeLessThanOrEqual(500)
    await done.click()
    await expect(dialog).toHaveCount(0)
})

test('a requester sees their identity, what the role allows and single sign-on', async ({ page }) => {
    await open(page, 'requester')
    await page.getByRole('button', { name: 'Alex Morgan' }).first().click()
    const dialog = await openDialog(page)
    await expect(dialog.getByText('Alex Morgan', { exact: true })).toBeVisible()
    await expect(dialog.getByText('Requester', { exact: true })).toBeVisible()
    const permissions = dialog.getByRole('list')
    await expect(permissions.getByRole('listitem').filter({ hasText: 'Browse library' })).toContainText('Allowed')
    await expect(permissions.getByRole('listitem').filter({ hasText: 'Submit requests' })).toContainText('Allowed')
    await expect(permissions.getByRole('listitem').filter({ hasText: 'Manage System' })).toContainText('Not Allowed')
    await expect(dialog.getByText('Albums, Songs')).toBeVisible()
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
    await expect(page.getByRole('dialog', { name: 'My Account' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Alex Morgan' })).toBeFocused()
})

test('the account dialog has no accessibility violations', async ({ page }) => {
    await open(page, 'requester')
    await page.getByRole('button', { name: 'Alex Morgan' }).first().click()
    await openDialog(page)
    const results = await new AxeBuilder({ page }).include('[role="dialog"]').analyze()
    expect(results.violations).toEqual([])
})

// Library Preferences opens the Library, where the shelf order is set.
test('Library Preferences from the account menu opens the Library', async ({ page }) => {
    await open(page, 'requester')
    await page.getByRole('button', { name: 'Alex Morgan' }).first().click()
    await page.getByRole('link', { name: 'Library Preferences' }).click()
    await expect(page).toHaveURL(/\/library$/)
    await expect(page.getByRole('heading', { name: 'Library', exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Library Preferences' })).toHaveCount(0)
})

// A dialog is never covered by the app header, and its close button sits inside the dialog, at phone and desktop width.
for (const [name, size] of [['phone', { width: 390, height: 844 }], ['desktop', { width: 1440, height: 900 }]] as const) {
    test(`the account dialog's title and close button are reachable at ${name} width`, async ({ page }) => {
        await page.setViewportSize(size)
        await open(page, 'requester')
        await page.getByRole('button', { name: 'Alex Morgan' }).first().click()
        const dialog = await openDialog(page)
        const close = dialog.getByRole('button', { name: 'Close', exact: true })
        const box = await close.boundingBox()
        const dialogBox = await dialog.boundingBox()
        expect(box && dialogBox).toBeTruthy()
        // The close button sits inside the dialog's top right corner.
        expect(box!.x + box!.width).toBeLessThanOrEqual(dialogBox!.x + dialogBox!.width + 1)
        expect(box!.y).toBeGreaterThanOrEqual(dialogBox!.y - 1)
        // Whatever is at the close button's centre is the close button, not the app header or the page.
        const hit = await page.evaluate(({ x, y }) => {
            const el = document.elementFromPoint(x, y)
            return el?.closest('button')?.getAttribute('aria-label') ?? el?.tagName ?? ''
        }, { x: box!.x + box!.width / 2, y: box!.y + box!.height / 2 })
        expect(hit).toBe('Close')
        await expect(dialog.getByRole('heading', { name: 'My Account' })).toBeVisible()
    })
}
