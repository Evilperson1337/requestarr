import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Session } from '../api'
import { followLink } from '../navigation'
import { AccountDialog, initials, roleLabel } from './AccountDialog'

// The avatar in the top bar (reference account-v3). Its menu shows who is signed in, opens My account,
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
                <button type="button" className="accountMenuItem" onClick={() => { setOpen(false); setDialog(true) }}>My account</button>
                {/* Shelf order is set on the Library page, so this opens it there. */}
                <a className="accountMenuItem" href="/library" onClick={event => { setOpen(false); followLink(event) }}>Library preferences</a>
                <button type="button" className="accountMenuItem" onClick={onSignOut}>Sign out</button>
            </div>
        </div>
        {dialog && createPortal(<AccountDialog session={session} onClose={() => { setDialog(false); avatar.current?.focus() }} />, document.body)}
    </>
}
