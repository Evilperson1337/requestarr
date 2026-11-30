import { forwardRef, useEffect, useImperativeHandle, useRef, type KeyboardEvent, type ReactNode } from 'react'

// The one dialog every modal in the app uses (ticket 01). It traps focus, closes on
// Escape or a backdrop click, locks the page behind it, and gives focus back to the
// control that opened it. Sizes follow the approved tokens: 640px compact, 940px media.
// Below 600px a dialog fills the screen.
export type DialogSize = 'compact' | 'media'

const focusable = 'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href]'

type Props = {
    labelledBy: string
    size?: DialogSize
    onClose: () => void
    className?: string
    overlayClassName?: string
    // Dialogs with their own close control in the content turn this off, so there is one close in the corner.
    closeButton?: boolean
    children: ReactNode
}

export const Dialog = forwardRef<HTMLElement, Props>(function Dialog({ labelledBy, size = 'compact', onClose, className = '', overlayClassName = '', closeButton = true, children }, forwarded) {
    const section = useRef<HTMLElement>(null)
    useImperativeHandle(forwarded, () => section.current as HTMLElement)
    useEffect(() => {
        const opener = document.activeElement as HTMLElement | null
        const overflow = document.body.style.overflow
        document.body.style.overflow = 'hidden'
        section.current?.focus()
        return () => { document.body.style.overflow = overflow; opener?.focus() }
    }, [])
    function keyboard(event: KeyboardEvent) {
        if (event.key === 'Escape') { event.stopPropagation(); onClose(); return }
        if (event.key !== 'Tab' || !section.current) return
        const controls = [...section.current.querySelectorAll<HTMLElement>(focusable)]
        const first = controls[0], last = controls[controls.length - 1]
        if (event.shiftKey && (document.activeElement === first || document.activeElement === section.current)) { event.preventDefault(); last?.focus() }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
    }
    return <div className={`overlay dialogOverlay ${overlayClassName}`} onMouseDown={event => { if (event.target === event.currentTarget) onClose() }}>
        <section ref={section} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={labelledBy} className={`dialog ${size} ${className}`} onKeyDown={keyboard}>
            {closeButton && <button className="close" type="button" aria-label="Close" onClick={onClose}>×</button>}
            {children}
        </section>
    </div>
})
