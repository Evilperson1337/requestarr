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
        const toggle = page.getByRole('button', { name: 'More', exact: true })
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

// Ticket 02: the account menu holds Sign Out, closes on Escape, and returns focus to its name.
test('the account name opens a menu with Sign Out, and Escape closes it and returns focus', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await openSignedIn(page, 'requester')
    await page.goto('/library')
    const toggle = page.getByRole('button', { name: 'Person' })
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await expect(page.getByRole('button', { name: 'Sign Out' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('button', { name: 'Sign Out' })).toBeHidden()
    await expect(toggle).toBeFocused()
})

// Ticket 02: on desktop the Settings sections are a rail beside the content; on phones they stay above it.
test('Settings sections sit in a column beside the content on desktop and above it on phones', async ({ page }) => {
    const superuser = async () => {
        await page.route('**/api/v1/**', route => {
            const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
            if (path === '/auth/me') return route.fulfill({ json: { user: { id: 'u1', role: 'superuser', displayName: 'Owner' }, capabilities: capabilitiesFor('superuser'), csrfToken: 'csrf' } })
            if (path === '/admin/status') return route.fulfill({ json: { providers: [], sources: [], recentErrors: [] } })
            if (path === '/admin/job-runs') return route.fulfill({ json: { sources: [] } })
            if (path === '/admin/settings/people') return route.fulfill({ json: { defaultRole: 'viewer' } })
            if (path === '/admin/users') return route.fulfill({ json: { users: [] } })
            return route.fulfill({ json: { items: [], nextCursor: null, configured: false, enabled: false, open: 0, requested: 0, unread: 0 } })
        })
    }
    await superuser()
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/settings?tab=activity')
    const tabs = page.getByRole('group', { name: 'Settings sections' })
    const heading = page.getByRole('heading', { name: 'Library Synchronization' })
    await expect(heading).toBeVisible()
    const desktop = { tabs: await tabs.boundingBox(), content: await heading.boundingBox() }
    expect(desktop.tabs && desktop.content && desktop.tabs.x + desktop.tabs.width <= desktop.content.x).toBe(true)
    await page.setViewportSize({ width: 390, height: 844 })
    await expect(heading).toBeVisible()
    const phone = { tabs: await tabs.boundingBox(), content: await heading.boundingBox() }
    expect(phone.tabs && phone.content && phone.tabs.y + phone.tabs.height <= phone.content.y + 1).toBe(true)
})

// The shell follows the reference's main sections and drawer on phones, with grouped navigation on desktop.
test('phones show the bottom bar and More opens the rest', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.route('**/api/v1/**', route => route.fulfill({ json: routeAnswer(route.request().url()) }))
    await page.goto('/')
    const bar = page.getByRole('navigation', { name: 'Primary' })
    await expect(bar.getByRole('link')).toHaveText(['Home', 'Library', 'Requests', 'Notifications'])
    await expect(bar.getByRole('button', { name: 'More', exact: true })).toBeVisible()
    await bar.getByRole('button', { name: 'More', exact: true }).click()
    await expect(page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Settings' })).toBeVisible()
})

test('desktop shows a full-height sidebar with its groups and no bottom bar', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.route('**/api/v1/**', route => route.fulfill({ json: routeAnswer(route.request().url()) }))
    await page.goto('/')
    await expect(page.getByRole('navigation', { name: 'Primary' })).toBeHidden()
    const nav = page.getByRole('navigation', { name: 'Main navigation' })
    await expect(nav.getByText('Workspace', { exact: true })).toBeVisible()
    await expect(nav.getByRole('link', { name: 'Library' })).toBeVisible()
    await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toContainText('Home')
    await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toContainText('Search')
    await expect(nav.getByRole('link', { name: 'Home', exact: true })).toBeVisible()
})

// A signed-in superuser, and empty answers for everything else the shell asks for.
function routeAnswer(url: string) {
    const path = new URL(url).pathname.replace('/api/v1', '')
    if (path === '/auth/me') return { user: { id: 'u1', role: 'superuser', displayName: 'Owner', email: 'owner@example.test' }, capabilities: capabilitiesFor('superuser'), csrfToken: 'csrf' }
    return { items: [], nextCursor: null, configured: false, enabled: false, open: 0, requested: 0, unread: 0 }
}

// Ticket 02: which sections each role is offered. The expectations are written out per role, from the
// roles' documented powers (docs/UI_UX.md, internal/domain/role.go), not derived from the app's own rule.
const sections = ['Home', 'Library', 'Requests', 'Issues', 'Notifications', 'Settings', 'Logs'] as const
const offered: Record<string, readonly string[]> = {
    viewer: ['Home', 'Library', 'Requests', 'Issues', 'Notifications'],
    requester: ['Home', 'Library', 'Requests', 'Issues', 'Notifications'],
    admin: ['Home', 'Library', 'Requests', 'Issues', 'Notifications', 'Settings', 'Logs'],
    superuser: ['Home', 'Library', 'Requests', 'Issues', 'Notifications', 'Settings', 'Logs'],
}
for (const [role, want] of Object.entries(offered)) {
    test(`a ${role} is offered exactly the sections the role allows`, async ({ page }) => {
        await page.setViewportSize({ width: 1440, height: 900 })
        await openSignedIn(page, role)
        await page.goto('/library')
        const nav = page.getByRole('navigation', { name: 'Main navigation' })
        await expect(nav).toBeVisible()
        for (const section of sections) {
            await expect(nav.getByRole('link', { name: section, exact: true }), `${role}: ${section}`).toHaveCount(want.includes(section) ? 1 : 0)
        }
        // Get started is for a superuser while the checklist has work left, and for no one else.
        await expect(nav.getByRole('link', { name: 'Get Started' })).toHaveCount(0)
    })
}

test('the skip link is the first stop, is hidden until focused, and moves focus to the page', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await openSignedIn(page, 'requester')
    await page.goto('/library')
    await expect(page.getByRole('heading', { level: 1, name: 'Library' })).toBeVisible()
    const skip = page.getByRole('link', { name: 'Skip to main content' })
    expect((await skip.boundingBox())!.y).toBeLessThan(0)
    // A fresh page: nothing has been clicked, so the first Tab goes to the first control in the document.
    await page.keyboard.press('Tab')
    await expect(skip).toBeFocused()
    expect((await skip.boundingBox())!.y).toBeGreaterThanOrEqual(0)
    await page.keyboard.press('Enter')
    await expect(page.locator('main')).toBeFocused()
    // The next Tab goes into the page, not back through the navigation.
    await page.keyboard.press('Tab')
    expect(await page.evaluate(() => !!document.activeElement?.closest('main'))).toBe(true)
})
