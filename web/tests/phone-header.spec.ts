import { expect, test } from '@playwright/test'
import { mockSuperuser } from './superuser-mock'

// Audit 2026-12-07: on the phone Home route the account button sat over the brand mark.
test('phone home keeps the account button clear of the brand mark', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await mockSuperuser(page)
    await page.goto('/')
    const brand = await page.locator('.brand').first().boundingBox()
    const avatar = await page.locator('.accountButton').boundingBox()
    expect(brand).not.toBeNull()
    expect(avatar).not.toBeNull()
    const overlaps = brand!.x < avatar!.x + avatar!.width && avatar!.x < brand!.x + brand!.width && brand!.y < avatar!.y + avatar!.height && avatar!.y < brand!.y + brand!.height
    expect(overlaps).toBe(false)
})
