import { useId, useState, type FormEvent } from 'react'
import { api, ApiError, type Session } from '../api'
import { PASSWORD_MAX, PASSWORD_MIN, tooManyAttemptsMessage, validateNewPassword } from '../passwordRules'
import { AuthScreen } from '../components/AuthScreen'

// Shown to the local administrator until they choose their own password (D040). The server
// refuses every other route meanwhile, so this is the only screen.
export function ChangePasswordPage({ session, onChanged, onSignOut }: { session: Session; onChanged: () => void; onSignOut: () => void }) {
    const [current, setCurrent] = useState('')
    const [next, setNext] = useState('')
    const [confirm, setConfirm] = useState('')
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState('')

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        if (busy) return
        const problem = validateNewPassword(current, next, confirm)
        if (problem) { setError(problem); return }
        setError('')
        setBusy(true)
        try {
            await api<void>('/auth/local/password', { method: 'POST', body: JSON.stringify({ currentPassword: current, newPassword: next }), cache: 'no-store' }, session.csrfToken)
            setCurrent(''); setNext(''); setConfirm('')
            onChanged()
        } catch (e) {
            if (e instanceof ApiError && e.status === 429) setError(tooManyAttemptsMessage(e))
            else setError(e instanceof Error ? e.message : 'Could not change the password. Try again.')
        } finally { setBusy(false) }
    }

    return <AuthScreen start>
        <div className="passwordCard">
            <p className="authEyebrow">Administrator Account · Required Setup</p>
            <h1>Choose a New Password</h1>
            <p>You signed in with a one-time password. Set your own password to continue to Requestarr.</p>
            <form className="setupForm" onSubmit={submit}>
                <PasswordField label="Current Password" autoComplete="current-password" autoFocus value={current} onChange={setCurrent} />
                <PasswordField label="New Password" autoComplete="new-password" value={next} onChange={setNext} hint={`${PASSWORD_MIN} to ${PASSWORD_MAX} characters. A passphrase works well.`} />
                <PasswordField label="Confirm New Password" autoComplete="new-password" value={confirm} onChange={setConfirm} />
                {error && <p role="alert" className="errorBox">{error}</p>}
                <p className="passwordNotice"><span aria-hidden="true">⛨</span>Changing your password ends other sessions of this administrator account.</p>
                <button className="button" disabled={busy}>{busy ? 'Changing…' : 'Change Password'}</button>
            </form>
            <button type="button" className="linkButton" onClick={onSignOut}>Sign Out</button>
        </div>
    </AuthScreen>
}

// A password input with a Show button that reveals what was typed.
function PasswordField({ label, value, onChange, autoComplete, autoFocus, hint }: { label: string; value: string; onChange: (value: string) => void; autoComplete: string; autoFocus?: boolean; hint?: string }) {
    const [shown, setShown] = useState(false)
    const id = useId()
    return <div className="field">
        <label htmlFor={id}>{label}</label>
        <span className="passwordField">
            <input id={id} required type={shown ? 'text' : 'password'} maxLength={1024} autoComplete={autoComplete} autoFocus={autoFocus} spellCheck={false} aria-describedby={hint ? `${id}-hint` : undefined} value={value} onChange={e => onChange(e.target.value)} />
            <button type="button" className="revealButton" aria-pressed={shown} aria-label={`${shown ? 'Hide' : 'Show'} ${label}`} onClick={() => setShown(value => !value)}>{shown ? 'Hide' : 'Show'}</button>
        </span>
        {hint && <p id={`${id}-hint`} className="fieldHelp">{hint}</p>}
    </div>
}
