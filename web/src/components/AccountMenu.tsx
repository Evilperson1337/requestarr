import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { Session } from '../api'
import { followLink } from '../navigation'
import { AccountDialog, initials, roleLabel } from './AccountDialog'

// A small line icon beside a menu item. Decorative: the item's words name it.
function MenuIcon({ children }: { children: ReactNode }) {
    return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{children}</svg>
}

// The avatar in the top bar (reference account-v3). Its menu shows who is signed in, opens My Account,
// and signs out. Escape and a click outside close the menu and return focus to the avatar.
export function AccountMenu({ session, onSignOut }: { session: Session; onSignOut: () => void }) {
    const [open, setOpen] = useState(false)
    const [dialog, setDialog] = useState(false)
    const avatar = useRef<HTMLButtonElement>(null)
    const wrap = useRef<HTMLDivElement>(null)
    const id = useId()
    const { user } = session
    const name = user.displayName || user.email
    const mark = initials(user.displayName, user.email)
    function close() { setOpen(false); avatar.current?.focus() }
    useEffect(() => {
        if (!open) return
        const outside = (event: MouseEvent) => { if (!wrap.current?.contains(event.target as Node)) setOpen(false) }
        document.addEventListener('mousedown', outside)
        return () => document.removeEventListener('mousedown', outside)
    }, [open])
    // The dialog is portalled to the body and sits outside this menu, so its keys never reach the menu's Escape handling.
    return <>
        <div className="accountMenuWrap" ref={wrap} onKeyDown={event => { if (event.key === 'Escape' && open) { event.stopPropagation(); close() } }}>
            <button ref={avatar} type="button" className="accountButton" aria-expanded={open} aria-controls={id} onClick={() => setOpen(value => !value)}>
                <span className="sr-only">{name}</span>{mark}
            </button>
            <div id={id} className="accountPop" hidden={!open}>
                <div className="accountPopHead">
                    <span className="accountAvatar small" aria-hidden="true">{mark}</span>
                    <div>
                        <p className="accountPopName">{name}</p>
                        {user.email && user.email !== name && <p className="fieldHelp">{user.email}</p>}
                        <span className="accountRole">{roleLabel(user.role)}</span>
                    </div>
                </div>
                <button type="button" className="accountMenuItem" onClick={() => { setOpen(false); setDialog(true) }}><MenuIcon><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7" /></MenuIcon>My Account</button>
                {/* Shelf order is set on the Library page, so this opens it there. */}
                <a className="accountMenuItem" href="/library" onClick={event => { setOpen(false); followLink(event) }}><MenuIcon><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></MenuIcon>Library Preferences</a>
                <div className="accountPopRule" aria-hidden="true" />
                <button type="button" className="accountMenuItem" onClick={onSignOut}><MenuIcon><path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4" /><path d="M16 17l5-5-5-5M21 12H9" /></MenuIcon>Sign Out</button>
            </div>
        </div>
        {dialog && createPortal(<AccountDialog session={session} onClose={() => { setDialog(false); avatar.current?.focus() }} />, document.body)}
    </>
}
