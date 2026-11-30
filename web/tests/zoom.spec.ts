import { expect, test } from '@playwright/test'
import { mockSuperuser } from './superuser-mock'

// Release gate: at 200% zoom a 1280px desktop is a 640px CSS viewport. The main routes must reflow
// (no horizontal scrolling) and keep their primary controls reachable (WCAG 1.4.10, 2.5.8).

const routes = ['/', '/library', '/requests', '/account', '/settings?tab=users', '/settings?tab=matches']

for (const route of routes) {
    test(`${route} reflows at 200% zoom (640px CSS width) without horizontal scrolling`, async ({ page }) => {
        await page.setViewportSize({ width: 640, height: 500 })
        await mockSuperuser(page)
        await page.goto(route)
        await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    })
}

test('the sign-in screen reflows at 200% zoom and keeps its primary action reachable', async ({ page }) => {
    await page.setViewportSize({ width: 640, height: 500 })
    await page.route('**/api/v1/**', route => {
        const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
        if (path === '/auth/me') return route.fulfill({ status: 401, json: { error: { code: 'authentication_required', message: 'sign in', requestId: 'r' } } })
        if (path === '/auth/options') return route.fulfill({ json: { oidc: { enabled: false }, localAdministrator: { enabled: true } } })
        return route.fulfill({ json: {} })
    })
    await page.goto('/login')
    await expect(page.getByLabel('Password', { exact: true }).or(page.getByLabel('Current password')).first()).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})
