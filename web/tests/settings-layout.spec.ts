import { expect, test, type Page } from '@playwright/test'
import { mockSuperuser } from './superuser-mock'

// Ticket 02: the Settings secondary rail. From 1100px the page title sits over the rail, the breadcrumb over
// the content, and the content starts beside the rail's first section, not below the whole rail.

async function open(page: Page) {
    await page.setViewportSize({ width: 1440, height: 900 })
    await mockSuperuser(page)
    await page.goto('/settings?tab=integrations')
    await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Media Libraries' })).toBeVisible()
}

async function geometry(page: Page) {
    const top = (selector: string) => page.locator(selector).first().evaluate(el => Math.round(el.getBoundingClientRect().top))
    const bottom = (selector: string) => page.locator(selector).first().evaluate(el => Math.round(el.getBoundingClientRect().bottom))
    return {
        title: await top('.settingsPage > h1'),
        titleBottom: await bottom('.settingsPage > h1'),
        crumb: await top('.settingsPage > .settingsCrumb'),
        rail: await top('.settingsPage > .settingsTabs'),
        content: await top('.settingsPage > div:not([hidden]):not(.settingsTabs)'),
    }
}

// What a person sees when the layout is right: the title above the rail's first section, the breadcrumb on the
// title's row, and the content starting beside the rail rather than hundreds of pixels below it.
function problems(g: Awaited<ReturnType<typeof geometry>>) {
    const found: string[] = []
    if (g.titleBottom > g.rail + 1) found.push(`the title ends at ${g.titleBottom}, below the rail's start at ${g.rail}`)
    if (Math.abs(g.crumb - g.title) > 40) found.push(`the breadcrumb (${g.crumb}) is not on the title's row (${g.title})`)
    if (g.content - g.rail > 120) found.push(`the content starts ${g.content - g.rail}px below the rail's start`)
    return found
}

test('the Settings title is over the rail and the content starts beside it', async ({ page }) => {
    await open(page)
    expect(problems(await geometry(page))).toEqual([])
})

test('the layout check reports a title pushed below the rail', async ({ page }) => {
    await open(page)
    // The placement that put the title after the rail's 200-row span and pushed the content down with it.
    await page.addStyleTag({ content: '@media (min-width: 1100px) { .settingsPage > h1 { grid-column: 1 / -1 !important; grid-row: auto !important } .settingsPage > .settingsCrumb { grid-row: auto !important } }' })
    expect(problems(await geometry(page))).not.toEqual([])
})
