import { useEffect, useId, useState, type FormEvent } from 'react'
import { api, ApiError } from '../api'
import { AppriseDestinations } from './AppriseDestinations'
import { AppriseTimeline } from './AppriseTimeline'

type Settings = {
    url: string; username: string; urlFromEnvironment: boolean; usernameFromEnvironment: boolean
    keyFromEnvironment: boolean; passwordFromEnvironment: boolean; keyConfigured: boolean; passwordConfigured: boolean
    keyUnreadable: boolean; passwordUnreadable: boolean; secretsEnabled: boolean; configured: boolean
}

const testMessages = {
    delivered: 'Apprise accepted the test notification. Check your destinations to confirm it arrived.',
    rejected: 'Apprise refused the test, so nothing was sent. Check the address, configuration key and credentials.',
    uncertain: 'The result is uncertain. The test may still arrive, so check your destinations before trying again.',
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
    const [testing, setTesting] = useState(false)
    const [testResult, setTestResult] = useState('')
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
    function change<T>(setter: (value: T) => void, value: T) { setter(value); onDraftChange(true); setNotice(''); setTestResult('') }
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
    async function sendTest() {
        if (testing) return
        setTesting(true); setTestResult(''); setError('')
        try {
            const result = await api<{ outcome: 'delivered' | 'rejected' | 'uncertain' }>('/admin/settings/apprise/test', { method: 'POST' }, csrfToken)
            setTestResult(testMessages[result.outcome] ?? testMessages.uncertain)
        } catch (e) {
            onRequestError(e)
            setError(e instanceof ApiError && e.code === 'apprise_not_configured' ? 'Save the Apprise address and configuration key before sending a test.' : 'The test notification could not be sent.')
        } finally { setTesting(false) }
    }
    if (!saved) return <p role={error ? 'alert' : 'status'}>{error || 'Loading Apprise settings…'}</p>
    return <><form onSubmit={event => void save(event)}>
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
        <h3>Test</h3>
        <p className="fieldHelp">Sends one real message to every destination on the saved route. It is not repeated automatically.</p>
        <button className="button secondary" type="button" disabled={!saved.configured || dirty || busy || testing} onClick={() => void sendTest()}>{testing ? 'Sending…' : 'Send Test Notification'}</button>
        {dirty && saved.configured && <p className="fieldHelp">Save your changes first. The test uses the saved settings.</p>}
        {testResult && <p role="status">{testResult}</p>}
    </form>
    {saved.configured && !dirty && <AppriseDestinations csrfToken={csrfToken} onRequestError={onRequestError} />}
    {saved.configured && !dirty && <AppriseTimeline csrfToken={csrfToken} onRequestError={onRequestError} />}
    </>
}
