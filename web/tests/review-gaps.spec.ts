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

// Tabs from the top of the page and records each stop. A stop has a focus ring when its outline or
// box-shadow while focused differs from the same element's when it is not focused.
async function keyboardWalk(page: Page, stops = 25) {
    await page.locator('body').click({ position: { x: 1, y: 1 } })
    for (let i = 0; i < stops; i++) {
        await page.keyboard.press('Tab')
        await page.evaluate(i => {
            const el = document.activeElement as HTMLElement | null
            if (!el || el === document.body || el.dataset.walk) return
            const style = getComputedStyle(el)
            el.dataset.walk = String(i)
            el.dataset.focusedRing = `${style.outlineStyle} ${style.outlineWidth} ${style.outlineColor}|${style.boxShadow}`
        }, i)
    }
    return page.evaluate(() => {
        (document.activeElement as HTMLElement | null)?.blur()
        return [...document.querySelectorAll<HTMLElement>('[data-walk]')].sort((a, b) => Number(a.dataset.walk) - Number(b.dataset.walk)).map(el => {
            const style = getComputedStyle(el)
            const resting = `${style.outlineStyle} ${style.outlineWidth} ${style.outlineColor}|${style.boxShadow}`
            const [outline] = (el.dataset.focusedRing ?? '').split('|')
            const visibleOutline = !outline.startsWith('none') && !outline.includes(' 0px ')
            const name = (el.getAttribute('aria-label') || (el as HTMLInputElement).labels?.[0]?.textContent || el.textContent || el.tagName).trim().slice(0, 60)
            return { name, ring: el.dataset.focusedRing !== resting && (visibleOutline || !(el.dataset.focusedRing ?? '').endsWith('|none')) }
        })
    })
}

test('a keyboard-only walk reaches the Library controls in reading order, and each stop shows a focus ring', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await mockSuperuser(page)
    await page.goto('/library')
    await expect(page.getByRole('heading', { level: 1, name: 'Library' })).toBeVisible()
    const stops = await keyboardWalk(page)
    const at = (name: string) => stops.findIndex(s => s.name === name)
    // The order a sighted reader meets them: the navigation, the media tabs, the search, then its menus.
    const order = ['Library', 'All media', 'Movies', 'Search the library', 'Filters ▾', 'Display ▾'].map(at)
    expect(order, JSON.stringify(stops.map(s => s.name))).not.toContain(-1)
    expect(order).toEqual([...order].sort((a, b) => a - b))
    expect(stops.filter(s => !s.ring).map(s => s.name)).toEqual([])
})

test('the keyboard walk reports a control whose focus ring was removed', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await mockSuperuser(page)
    await page.goto('/library')
    await expect(page.getByRole('heading', { level: 1, name: 'Library' })).toBeVisible()
    await page.addStyleTag({ content: '#library-search:focus, #library-search:focus-visible { outline: none !important; box-shadow: none !important; border-color: inherit !important }' })
    const stops = await keyboardWalk(page)
    expect(stops.filter(s => !s.ring).map(s => s.name)).toContain('Search the library')
})

test('Notifications and Matches say when there is nothing to show, in words', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await mockSuperuser(page)
    await page.goto('/notifications')
    await expect(page.getByText('No notifications yet.')).toBeVisible()
    await page.goto('/settings?tab=matches')
    await expect(page.getByText('No pending suggested matches.')).toBeVisible()
})
