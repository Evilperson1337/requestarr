import { useEffect, useId, useRef, useState, type ReactNode } from 'react'

export type ActionItem = { label: string; onSelect: () => void; destructive?: boolean; disabled?: boolean }

// A row's menu of actions (reference requests-v4): a trigger that opens a small list. Escape and a click
// outside close it, and focus returns to the trigger. Choosing an item closes the menu first.
export function ActionMenu({ label, trigger, items, className = 'button quiet', disabled = false }: { label: string; trigger: ReactNode; items: ActionItem[]; className?: string; disabled?: boolean }) {
    const [open, setOpen] = useState(false)
    const button = useRef<HTMLButtonElement>(null)
    const wrap = useRef<HTMLDivElement>(null)
    const id = useId()
    function close() { setOpen(false); button.current?.focus() }
    useEffect(() => {
        if (!open) return
        const outside = (event: MouseEvent) => { if (!wrap.current?.contains(event.target as Node)) setOpen(false) }
        document.addEventListener('mousedown', outside)
        return () => document.removeEventListener('mousedown', outside)
    }, [open])
    return <div className="actionMenuWrap" ref={wrap} onKeyDown={event => { if (event.key === 'Escape' && open) { event.stopPropagation(); close() } }}>
        <button ref={button} type="button" className={className} aria-label={label} aria-expanded={open} aria-controls={id} disabled={disabled} onClick={() => setOpen(value => !value)}>{trigger}</button>
        <div id={id} className="actionMenu" hidden={!open}>
            {items.map(item => <button key={item.label} type="button" className={item.destructive ? 'actionMenuItem destructive' : 'actionMenuItem'} disabled={item.disabled} onClick={() => { setOpen(false); button.current?.focus(); item.onSelect() }}>{item.label}</button>)}
        </div>
    </div>
}
