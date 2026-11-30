import { expect, test, type Page } from '@playwright/test'
import { capabilitiesFor } from './capabilities'

// Ticket 02: the shell fits every target viewport without document-level overflow,
// and the primary navigation stays reachable at each of them.

const viewports = [
    { name: 'desktop 1440x900', width: 1440, height: 900 },
    { name: 'laptop 1000x800', width: 1000, height: 800 },
    { name: 'phone 390x844', width: 390, height: 844 },
    { name: 'short landscape 844x390', width: 844, height: 390 },
]

async function openSignedIn(page: Page, role: string) {
    await page.route('**/api/v1/**', route => {
        const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
        if (path === '/auth/me') return route.fulfill({ json: { user: { id: 'u1', role, displayName: 'Person' }, capabilities: capabilitiesFor(role), csrfToken: 'csrf' } })
        if (path === '/notifications/summary') return route.fulfill({ json: { unread: 0 } })
        return route.fulfill({ json: { items: [], nextCursor: null, configured: false, enabled: false, open: 0, requested: 0 } })
    })
}

for (const size of viewports) {
    test(`the shell fits ${size.name} without document overflow`, async ({ page }) => {
        await page.setViewportSize({ width: size.width, height: size.height })
        await openSignedIn(page, 'requester')
        await page.goto('/library')
        // Narrow screens keep the navigation behind the Menu button.
        const toggle = page.getByRole('button', { name: 'Menu', exact: true })
        // Wait for the shell to render before deciding whether the Menu button applies.
        await expect(toggle.or(page.getByRole('navigation', { name: 'Main navigation' }))).toBeVisible()
        if (await toggle.isVisible()) await toggle.click()
        await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible()
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
        expect(overflow).toBeLessThanOrEqual(0)
    })
}

test('the desktop primary rail track is 208px wide (the rail has a 12px inset inside it)', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await openSignedIn(page, 'requester')
    await page.goto('/library')
    await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible()
    const width = await page.evaluate(() => {
        const shell = document.querySelector('.appShell')
        return shell ? Math.round(parseFloat(getComputedStyle(shell).gridTemplateColumns.split(' ')[0])) : 0
    })
    expect(width).toBe(208)
})
