import { useEffect, useRef, useState, useSyncExternalStore, type TouchEvent } from 'react'

// Phones show a cover rail as one sideways-scrolling row with the next cover peeking in
// (reference v5 and library-v6 mobile); wider screens page it one row at a time.
const phoneQuery = '(max-width: 600px)'
const subscribe = (change: () => void) => {
    const query = window.matchMedia(phoneQuery)
    query.addEventListener('change', change)
    return () => query.removeEventListener('change', change)
}
const isPhone = () => window.matchMedia(phoneQuery).matches

// Paging for a cover rail, shared by Home and the Library shelves: one page is one row of covers,
// moved by the side arrows or by a horizontal swipe (left for older, right for newer). Vertical
// drags still scroll the page. On phones every item is shown and the row scrolls natively.
// resetKey returns the rail to its first page when what it shows changes.
// range is the [start, end) slice of the items to render.
export function useRailPaging(count: number, columns: number, resetKey: string) {
    const phone = useSyncExternalStore(subscribe, isPhone, () => false)
    const [requested, setPage] = useState(0)
    const pages = phone ? 1 : Math.max(1, Math.ceil(count / columns))
    const page = Math.min(requested, pages - 1)
    const touch = useRef<{ x: number; y: number } | null>(null)
    useEffect(() => { setPage(0) }, [resetKey])
    const go = (to: number) => setPage(Math.max(0, Math.min(pages - 1, to)))
    const swipeStart = (e: TouchEvent) => { touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY } }
    const swipeEnd = (e: TouchEvent) => {
        const start = touch.current; touch.current = null
        if (!start || pages < 2) return
        const dx = e.changedTouches[0].clientX - start.x, dy = e.changedTouches[0].clientY - start.y
        if (Math.abs(dx) >= 50 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? page + 1 : page - 1)
    }
    const range: [number, number] = phone ? [0, count] : [page * columns, (page + 1) * columns]
    return { page, pages, go, range, swipe: { onTouchStart: swipeStart, onTouchEnd: swipeEnd, onTouchCancel: () => { touch.current = null } } }
}
