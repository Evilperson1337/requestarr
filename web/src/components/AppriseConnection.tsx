import { useEffect, useId, useState, type FormEvent } from 'react'
import { api, ApiError } from '../api'

type Settings = {
    url: string; username: string; urlFromEnvironment: boolean; usernameFromEnvironment: boolean
    keyFromEnvironment: boolean; passwordFromEnvironment: boolean; keyConfigured: boolean; passwordConfigured: boolean
    keyUnreadable: boolean; passwordUnreadable: boolean; secretsEnabled: boolean; configured: boolean
}

export function AppriseConnection({ csrfToken, onRequestError, onChanged, onDraftChange }: { csrfToken: string; onRequestError: (error: unknown) => void; onChanged?: () => void; onDraftChange: (dirty: boolean) => void }) {
    const id = useId()
    const [saved, setSaved] = useState<Settings | null>(null)
    const [url, setURL] = useState('')
    const [username, setUsername] = useState('')
    const [key, setKey] = useState('')
    const [password, setPassword] = useState('')
    const [clearKey, setClearKey] = useState(false)
    const [clearPassword, setClearPassword] = useState(false)
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState('')
    const [notice, setNotice] = useState('')
    useEffect(() => {
        const controller = new AbortController()
        api<Settings>('/admin/settings/apprise', { cache: 'no-store', signal: controller.signal }).then(result => {
            if (controller.signal.aborted) return
            if (!result || typeof result.url !== 'string' || typeof result.username !== 'string') throw new Error('invalid response')
            setSaved(result); setURL(result.url); setUsername(result.username)
        }).catch(e => { if (!controller.signal.aborted) { onRequestError(e); setError('Apprise settings could not be loaded.') } })
        return () => controller.abort()
    }, [onRequestError])
    const dirty = !!saved && (url !== saved.url || username !== saved.username || !!key || !!password || clearKey || clearPassword)
    function change<T>(setter: (value: T) => void, value: T) { setter(value); onDraftChange(true); setNotice('') }
    async function save(event: FormEvent) {
        event.preventDefault()
        if (!saved || !dirty || busy) return
        const body: { url?: string; username?: string; key?: string; password?: string } = {}
        if (!saved.urlFromEnvironment && url !== saved.url) body.url = url.trim()
        if (!saved.usernameFromEnvironment && username !== saved.username) body.username = username.trim()
        if (!saved.keyFromEnvironment && (key || clearKey)) body.key = clearKey ? '' : key
        if (!saved.passwordFromEnvironment && (password || clearPassword)) body.password = clearPassword ? '' : password
        setBusy(true); setError(''); setNotice('')
        setKey(''); setPassword(''); setClearKey(false); setClearPassword(false)
        try {
            const result = await api<Settings>('/admin/settings/apprise', { method: 'PUT', body: JSON.stringify(body) }, csrfToken)
            setSaved(result); setURL(result.url); setUsername(result.username); onDraftChange(false); onChanged?.()
            setNotice('Apprise settings saved and applied.')
        } catch (e) {
            onRequestError(e)
            setError(e instanceof ApiError && e.code === 'settings_not_applied' ? 'Settings were saved but could not be applied. The previous configuration remains in use.' : e instanceof Error ? e.message : 'Apprise settings could not be saved.')
        } finally { setBusy(false) }
    }
    if (!saved) return <p role={error ? 'alert' : 'status'}>{error || 'Loading Apprise settings…'}</p>
    return <form onSubmit={event => void save(event)}>
        <label htmlFor={`${id}-url`}>Apprise API address</label>
        <input id={`${id}-url`} type="url" maxLength={2048} value={url} disabled={busy || saved.urlFromEnvironment} onChange={event => change(setURL, event.target.value)} />
        <p className="fieldHelp">{saved.urlFromEnvironment ? 'Set by REQUESTARR_APPRISE_URL on the server.' : 'Use HTTPS, or HTTP for an allowed private network.'}</p>
        <label htmlFor={`${id}-key`}>Apprise configuration key</label>
        <input id={`${id}-key`} type="password" autoComplete="off" maxLength={256} value={key} disabled={busy || saved.keyFromEnvironment || !saved.secretsEnabled || clearKey} placeholder={saved.keyConfigured ? 'Stored; enter a replacement' : ''} onChange={event => change(setKey, event.target.value)} />
        {saved.keyFromEnvironment ? <p className="fieldHelp">Set by REQUESTARR_APPRISE_CONFIG_KEY on the server.</p> : saved.keyConfigured && <label className="check"><input type="checkbox" checked={clearKey} disabled={busy} onChange={event => change(setClearKey, event.target.checked)} /> Clear Stored Key</label>}
        {saved.keyUnreadable && <p role="alert">The stored key cannot be read. Enter it again or restore the master key.</p>}
        <label htmlFor={`${id}-username`}>API username (optional)</label>
        <input id={`${id}-username`} type="text" autoComplete="off" maxLength={256} value={username} disabled={busy || saved.usernameFromEnvironment} onChange={event => change(setUsername, event.target.value)} />
        {saved.usernameFromEnvironment && <p className="fieldHelp">Set by REQUESTARR_APPRISE_USERNAME on the server.</p>}
        <label htmlFor={`${id}-password`}>API password (optional)</label>
        <input id={`${id}-password`} type="password" autoComplete="new-password" maxLength={4096} value={password} disabled={busy || saved.passwordFromEnvironment || !saved.secretsEnabled || clearPassword} placeholder={saved.passwordConfigured ? 'Stored; enter a replacement' : ''} onChange={event => change(setPassword, event.target.value)} />
        {saved.passwordFromEnvironment ? <p className="fieldHelp">Set by REQUESTARR_APPRISE_PASSWORD on the server.</p> : saved.passwordConfigured && <label className="check"><input type="checkbox" checked={clearPassword} disabled={busy} onChange={event => change(setClearPassword, event.target.checked)} /> Clear Stored Password</label>}
        {saved.passwordUnreadable && <p role="alert">The stored password cannot be read. Enter it again or restore the master key.</p>}
        {!saved.secretsEnabled && <p>Set REQUESTARR_SECRETS_KEY on the server to save credentials.</p>}
        <button className="button" type="submit" disabled={!dirty || busy}>{busy ? 'Saving…' : 'Save and Apply'}</button>
        {notice && <p role="status">{notice}</p>}{error && <p role="alert">{error}</p>}
    </form>
}
