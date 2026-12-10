import { useEffect, useState } from 'react'

const gap = 18

// How many covers fit on one row of a rail, kept in step with the CSS grid's minimum card
// width (minCard), so a rail shows whole rows and never an empty slot. The ref is a callback
// so a rail that mounts after its data loads is measured too.
export function useRailColumns<T extends HTMLElement>(minCard = 168) {
    const [el, setEl] = useState<T | null>(null)
    const [columns, setColumns] = useState(6)
    useEffect(() => {
        if (!el) return
        const measure = () => setColumns(Math.max(2, Math.floor((el.clientWidth + gap) / (minCard + gap))))
        measure()
        const observer = new ResizeObserver(measure)
        observer.observe(el)
        return () => observer.disconnect()
    }, [el, minCard])
    return { ref: setEl, columns }
}
