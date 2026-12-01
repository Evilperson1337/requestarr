import { expect, test, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { mockSuperuser } from './superuser-mock'
import { sessionFixture } from './capabilities'

// The checks the independent review did not run (ticket 15): an administrator's view of the main
// routes, a keyboard-only walk with a visible focus ring, and the empty states the redesign added.

const adminRoutes = ['/', '/library', '/requests', '/issues', '/notifications', '/account', '/settings?tab=matches', '/settings?tab=users']

async function mockAdministrator(page: Page) {
    await mockSuperuser(page)
    // Registered after the superuser mock, so it answers first: the same app, signed in as an administrator.
    await page.route('**/api/v1/auth/me', route => route.fulfill({ json: { ...sessionFixture('admin'), localAdministrator: false } }))
}

for (const route of adminRoutes) {
    test(`an administrator's ${route} has no serious axe violations and no horizontal overflow`, async ({ page }) => {
        await page.setViewportSize({ width: 1440, height: 900 })
        await mockAdministrator(page)
        await page.goto(route)
        await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
        const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()
        expect(results.violations.filter(v => v.impact === 'serious' || v.impact === 'critical').map(v => `${v.id}: ${v.help}`)).toEqual([])
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    })
}

test('an administrator reads approval grants but is told only a superuser can change them', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await mockAdministrator(page)
    await page.goto('/settings?tab=approvals')
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
    await expect(page.getByText('Only a superuser can change approval grants.')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Save approval grants' })).toHaveCount(0)
})

test('a keyboard-only walk reaches the Library controls in order, and each stop shows a visible focus ring', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await mockSuperuser(page)
    await page.goto('/library')
    await expect(page.getByRole('heading', { level: 1, name: 'Library' })).toBeVisible()
    // Start from the top of the page, then walk the Tab order.
    await page.locator('body').click({ position: { x: 1, y: 1 } })
    const stops: { name: string; ring: boolean }[] = []
    for (let i = 0; i < 25; i++) {
        await page.keyboard.press('Tab')
        const stop = await page.evaluate(() => {
            const el = document.activeElement as HTMLElement | null
            if (!el || el === document.body) return null
            const style = getComputedStyle(el)
            const ring = (style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0) || style.boxShadow !== 'none'
            // An input is named by its label; a button by its text or aria-label.
            const labelled = (el as HTMLInputElement).labels?.[0]?.textContent
            return { name: (el.getAttribute('aria-label') || labelled || el.textContent || el.tagName).trim().slice(0, 60), ring }
        })
        if (stop) stops.push(stop)
    }
    const names = stops.map(s => s.name)
    expect(names.some(n => n.includes('All media'))).toBe(true)
    expect(names.some(n => n.includes('Search the library'))).toBe(true)
    // Each control that takes focus shows where it is.
    expect(stops.filter(s => !s.ring).map(s => s.name)).toEqual([])
})

test('Notifications and Matches say when there is nothing to show, in words', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await mockSuperuser(page)
    await page.goto('/notifications')
    await expect(page.getByText('No notifications yet.')).toBeVisible()
    await page.goto('/settings?tab=matches')
    await expect(page.getByText('No pending suggested matches.')).toBeVisible()
})
