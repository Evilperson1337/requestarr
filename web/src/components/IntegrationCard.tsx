import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { ProviderLogo } from './ProviderLogo'
import { Dialog } from './ui/Dialog'
import { useLocation } from '../navigation'

export type Tone = 'on' | 'off' | 'warn'

// One service Requestarr talks to: its mark and name, whether it is working, what
// it last did, and (folded away until wanted) how it is configured.
export function IntegrationCard({ slug, name, status, tone, meta, actions, defaultOpen = false, configurable = true, setUp = false, hidden = false, panelId, modalEditor = false, isDirty = false, onEditorClose, kinds, primary, alwaysOpen = false, children }: {
    slug: string; name: string; kinds?: string; primary?: ReactNode; alwaysOpen?: boolean; status: string; tone: Tone; meta?: ReactNode; actions?: ReactNode; defaultOpen?: boolean; configurable?: boolean; setUp?: boolean; hidden?: boolean; panelId?: string; modalEditor?: boolean; isDirty?: boolean; onEditorClose?: () => void; children?: ReactNode
}) {
    const id = useId()
    const [open, setOpen] = useState(defaultOpen)
    const [confirmDiscard, setConfirmDiscard] = useState(false)
    const keepEditing = useRef<HTMLButtonElement>(null)
    const location = useLocation()
    const previousLocation = useRef(location)
    const closeEditor = useCallback(() => {
        if (isDirty) { setConfirmDiscard(true); return }
        onEditorClose?.()
        setOpen(false)
    }, [isDirty, onEditorClose])
    const discardEditor = useCallback(() => {
        onEditorClose?.()
        setConfirmDiscard(false)
        setOpen(false)
    }, [onEditorClose])
    useEffect(() => {
        if (previousLocation.current === location) return
        previousLocation.current = location
        if (modalEditor && open) {
            onEditorClose?.()
            setConfirmDiscard(false)
            setOpen(false)
        }
    }, [location, modalEditor, open, onEditorClose])
    useEffect(() => { if (confirmDiscard) keepEditing.current?.focus() }, [confirmDiscard])
    return <li className="integration" id={panelId} aria-labelledby={`${id}-name`} hidden={hidden}>
        <div className="integrationHead">
            <ProviderLogo slug={slug} />
            <div className="integrationTitle">
                <h3 id={`${id}-name`}>{name}</h3>{kinds && <span className="integrationKinds">{kinds}</span>}
                <span className={`integrationState ${tone}`}>{status}</span>
            </div>
            <div className="integrationActions">
                {actions}
                {configurable && !alwaysOpen && <button type="button" className={setUp ? 'button' : 'button secondary'} aria-expanded={open} aria-controls={!modalEditor || open ? `${id}-body` : undefined} onClick={() => setOpen(!open)}>{open ? 'Hide Settings' : setUp ? 'Set Up' : 'Configure'}</button>}
            </div>
        </div>
        {meta && <p className="integrationMeta">{meta}</p>}
        {configurable && (modalEditor ? open && <Dialog labelledBy={`${id}-editor-title`} size="compact" className="integrationDialog" onClose={closeEditor}><div className="integrationDialogHeader"><ProviderLogo slug={slug} /><div><h2 id={`${id}-editor-title`}>Configure {name}</h2>{kinds && <span className="integrationKinds">{kinds}</span>}</div></div><div id={`${id}-body`} className="integrationDialogBody">{children}<div className="integrationDialogFooter"><button className="button secondary" type="button" onClick={closeEditor}>Cancel</button>{primary}</div>{confirmDiscard && <div className="integrationDiscard" role="alertdialog" aria-labelledby={`${id}-discard-title`} aria-describedby={`${id}-discard-copy`} onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); setConfirmDiscard(false); keepEditing.current?.focus() } }}><h3 id={`${id}-discard-title`}>Discard Unsaved Changes?</h3><p id={`${id}-discard-copy`}>Your changes have not been applied.</p><div><button ref={keepEditing} className="button secondary" type="button" onClick={() => setConfirmDiscard(false)}>Keep Editing</button><button className="button secondary" type="button" onClick={discardEditor}>Discard Changes</button></div></div>}</div></Dialog> : <div id={`${id}-body`} className="integrationBody" hidden={!open && !alwaysOpen}>{children}</div>)}
    </li>
}
