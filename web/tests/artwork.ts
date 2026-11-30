import { expect, type Locator } from '@playwright/test'

// A 1x1 PNG so a fixture's cover loads without a network request. The ratio test
// measures the rendered box, not the CSS value, so it checks what a person sees.
export const pixel = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='

export function withArtwork<T extends { Item: Record<string, unknown> }>(resolved: T): T {
    return { ...resolved, Item: { ...resolved.Item, ArtworkURL: pixel } }
}

// The cover keeps the approved ratio: 2:3 for posters, 1:1 for squares (D036 artwork rule).
export async function expectRatio(cover: Locator, ratio: number) {
    await expect(cover).toBeVisible()
    const box = await cover.boundingBox()
    expect(box).not.toBeNull()
    expect(Math.abs(box!.width / box!.height - ratio)).toBeLessThan(0.02)
}
