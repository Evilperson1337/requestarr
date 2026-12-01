import type { Page } from '@playwright/test'

// Below 900px the sections not on the bottom bar are in a drawer behind More; open it if it is closed.
export async function openNav(page: Page) {
    const toggle = page.getByRole('button', { name: 'More', exact: true })
    if (await toggle.isVisible()) await toggle.click()
}
