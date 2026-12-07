import { expect, test, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { mockSuperuser } from './superuser-mock'

// Ticket 15: every main route, at the four target viewports, has no serious or critical axe
// violation and no document-level horizontal overflow. Every response is a deterministic mock.

const viewports = [
    { name: '1440x900', width: 1440, height: 900 },
    { name: '1000x800', width: 1000, height: 800 },
    { name: '390x844', width: 390, height: 844 },
    { name: 'landscape 844x390', width: 844, height: 390 },
    { name: 'tablet 768x1024', width: 768, height: 1024 },
]
const routes = ['/', '/library', '/requests', '/issues', '/notifications', '/account', '/logs', '/settings?tab=integrations', '/settings?tab=authentication', '/settings?tab=users', '/settings?tab=matches', '/settings?tab=activity']

for (const size of viewports) for (const route of routes) {
    test(`${route} at ${size.name} has no serious axe violations and no horizontal overflow`, async ({ page }) => {
        const pageErrors: string[] = []
        page.on('pageerror', error => pageErrors.push(error.message))
        await page.setViewportSize({ width: size.width, height: size.height })
        await mockSuperuser(page)
        await page.goto(route)
        await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
        const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()
        const serious = results.violations.filter(v => v.impact === 'serious' || v.impact === 'critical').map(v => `${v.id}: ${v.help}`)
        expect(serious).toEqual([])
        expect(pageErrors).toEqual([])
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    })
}

test('with reduced motion requested, the skeleton does not animate', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await mockSuperuser(page)
    // Hold the shelf preference open so the skeleton is on screen for the check.
    await page.route('**/api/v1/account/preferences', async route => { await new Promise(resolve => setTimeout(resolve, 3000)); return route.fulfill({ json: { libraryShelves: ['movie'] } }) })
    await page.goto('/library')
    const bar = page.locator('.skeletonBar').first()
    await expect(bar).toBeVisible()
    await expect(bar).toHaveCSS('animation-name', 'none')
})
