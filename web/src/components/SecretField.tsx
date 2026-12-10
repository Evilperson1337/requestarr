import { useCallback, useEffect, useId, useState } from 'react'
import { api, ApiError, type SecretStatus, type SecretsOverview } from '../api'

// Write-only entry for one stored secret (D024). The value lives only in this
// input until submit, is cleared whether or not the save succeeds, and is never
// put in browser storage, the URL, or the setup draft.
//
// With `entry` the field sits inside a larger form: the form owns the typed value
// and submits it together with its other fields, so this field has no Save button
// of its own (it keeps "Clear Stored Credential").
// The server saved the value but could not rebuild the running providers from it.
function notApplied(e: unknown) { return e instanceof ApiError && e.code === 'settings_not_applied' }

// Credential names are sentence case as field labels; on a button they are Title Case.
const titleCase = (words: string) => words.replace(/\b[a-z]/g, first => first.toUpperCase())

export type SecretEntry = { value: string; onChange: (value: string) => void; disabled?: boolean }

export function SecretField({ name, label, csrfToken, onRequestError, appliesImmediately, onChanged, onDraftChange, entry }: { name: string; label: string; csrfToken: string; onRequestError?: (error: unknown) => void; appliesImmediately?: boolean; onChanged?: () => void; onDraftChange?: (dirty: boolean) => void; entry?: SecretEntry }) {
    const id = useId()
    const [overview, setOverview] = useState<SecretsOverview | null>(null)
    const [ownValue, setValue] = useState('')
    const value = entry ? entry.value : ownValue
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState('')
    const [notice, setNotice] = useState('')
    const [shown, setShown] = useState(false)

    const refresh = useCallback(async () => {
        try {
            const result = await api<SecretsOverview>('/admin/secrets', { cache: 'no-store' })
            if (!result || typeof result.enabled !== 'boolean' || !Array.isArray(result.secrets)) throw new Error('unexpected response')
            setOverview(result)
        } catch (e) {
            onRequestError?.(e)
            setOverview(null); setError('Stored secret status could not be loaded.')
        }
    }, [onRequestError])
    useEffect(() => { void refresh() }, [refresh])

    const status: SecretStatus | undefined = overview?.secrets.find(item => item.name === name)

    async function save() {
        if (!value || busy) return
        setBusy(true); setError(''); setNotice('')
        const submitted = value
        setValue(''); setShown(false) // never keep the secret in the page after submit
        onDraftChange?.(false)
        try {
            await api<void>(`/admin/secrets/${name}`, { method: 'PUT', body: JSON.stringify({ value: submitted }) }, csrfToken)
            setNotice(appliesImmediately ? `${label} saved and applied.` : `${label} saved. It applies after Requestarr restarts.`)
            await refresh(); onChanged?.()
        } catch (e) {
            onRequestError?.(e)
            setError(notApplied(e) ? `${label} was saved but could not be applied. The previous configuration is still in use.` : `${label} could not be saved.`)
        } finally { setBusy(false) }
    }
    async function clear() {
        // Clearing a stored value is not undoable from here, so it needs a confirmation (ticket 10).
        if (busy || !window.confirm(`Clear the stored ${label}? The value cannot be shown again.`)) return
        setBusy(true); setError(''); setNotice('')
        try {
            await api<void>(`/admin/secrets/${name}`, { method: 'DELETE' }, csrfToken)
            setNotice(appliesImmediately ? `Stored ${label} cleared and applied.` : `Stored ${label} cleared. This applies after Requestarr restarts.`)
            await refresh(); onChanged?.()
        } catch (e) {
            onRequestError?.(e)
            setError(notApplied(e) ? `${label} was cleared but the change could not be applied. The previous configuration is still in use.` : `${label} could not be cleared.`)
        } finally { setBusy(false) }
    }

    const disabled = !overview || !overview.enabled
    return <div className="secretField">
        <div className="secretLabelRow"><label htmlFor={id}>{label}</label>{status?.configured && status.source === 'stored' && <span className="secretStored"><span aria-hidden="true">✓ </span>Stored credential</span>}</div>
        <span className="passwordField"><input id={id} type={shown ? 'text' : 'password'} autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} maxLength={4096}
            value={value} disabled={disabled || busy || !!entry?.disabled} aria-describedby={`${id}-help`}
            placeholder={status?.configured ? 'Saved. Enter a new value to replace it' : ''}
            onChange={event => { if (entry) entry.onChange(event.target.value); else { setValue(event.target.value); onDraftChange?.(event.target.value !== '') } }}
            onKeyDown={event => { if (!entry && event.key === 'Enter') { event.preventDefault(); void save() } }} /><button type="button" className="revealButton" aria-pressed={shown} aria-label={shown ? "Hide Typed Value" : "Show Typed Value"} aria-controls={id} disabled={!value} onClick={() => setShown(current => !current)}>{shown ? 'Hide' : 'Show'}</button></span>
        {!entry && <div className="draftActions"><button className="button secondary" type="button" disabled={disabled || busy || !value} onClick={() => void save()}>Save {titleCase(label)}</button></div>}
        {status && (status.source !== 'none' && status.source !== 'environment') && <p className="secretClear"><button className="linkButton" type="button" disabled={busy || !!entry?.disabled} onClick={() => void clear()}>Clear Stored Credential</button></p>}
        <p id={`${id}-help`}>
            {name === 'tmdb_read_token' && <>Use the API Read Access Token from TMDB API settings, not the v3 API key. Paste only the token, without a Bearer prefix. </>}
            {overview && !overview.enabled
                ? <>Saving secrets here is turned off. Set <code>REQUESTARR_SECRETS_KEY</code> (32 bytes as 64 hex characters or base64) on the server and restart, or set <code>{status?.envVar ?? 'the environment variable'}</code> there instead.</>
                : <>The value is stored encrypted and never shown again, and {appliesImmediately ? 'applies at once' : 'applies after a restart'}. An environment value always wins.</>}
        </p>
        {status && <p>Status: {status.unreadable ? 'Stored Secret Unreadable. Enter It Again or Restore REQUESTARR_SECRETS_KEY' : status.configured ? 'Configured' : 'Not Configured'} · Source: {status.source === 'environment' ? 'Environment' : status.source === 'stored' ? 'Stored' : status.source === 'stored (shadowed by environment)' ? 'Environment Override' : status.source === 'stored secret unreadable' ? 'Unreadable' : 'None'}{status.pendingRestart ? ' · Saved, Pending Restart' : ''}</p>}
        <div aria-live="polite">{notice && <p role="status">{notice}</p>}</div>
        {error && <p role="alert" className="error">{error}</p>}
    </div>
}
