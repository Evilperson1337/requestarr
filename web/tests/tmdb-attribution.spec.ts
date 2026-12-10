import { expect, test, type Page } from './contract'
import { fallback } from './api-defaults'
import { capabilitiesFor } from './capabilities'

async function mockApp(page: Page) {
    await page.route('**/api/v1/**', route => {
        const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
        if (path === '/auth/me') return route.fulfill({ json: { user: { id: 'user-1', role: 'requester', email: 'user@example.test', displayName: 'User' }, capabilities: capabilitiesFor('requester'), csrfToken: 'csrf-token', mustChangePassword: false, localAdministrator: false, automaticApproval: [] } })
        return fallback(route)
    })
}

const sentence = 'This application uses TMDB and the TMDB APIs but is not endorsed, certified, or otherwise approved by TMDB.'

for (const path of ['/', '/library', '/requests']) {
    test(`TMDB attribution is visible on ${path}`, async ({ page }) => {
        await mockApp(page)
        await page.goto(path)
        const notice = page.getByRole('contentinfo')
        await expect(notice).toContainText(sentence)
        const logo = notice.getByRole('img', { name: 'The Movie Database (TMDB)' })
        await expect(logo).toBeVisible()
        expect(await logo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0)
    })
}

test('TMDB attribution does not overflow at phone width', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 })
    await mockApp(page)
    await page.goto('/')
    const notice = page.getByRole('contentinfo')
    await expect(notice.getByRole('img')).toBeVisible()
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    // The menu is a top bar now, so nothing covers the notice at the end of the page.
    await expect.poll(async () => { const n = (await notice.boundingBox())!; return n.y + n.height <= 640 }).toBe(true)
    const box = (await notice.boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(360)
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
})
