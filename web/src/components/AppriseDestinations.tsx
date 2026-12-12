import { useCallback, useEffect, useId, useState, type FormEvent } from 'react'
import { api, ApiError } from '../api'

type Destination = { id: string; scheme: string; tags: string[]; position: number }
type Route = { editable: boolean; revision: string; destinations: Destination[] }

const failures: Record<string, string> = {
    apprise_route_changed: 'The route changed in Apprise since it was loaded. It has been reloaded; check it and try again.',
    apprise_route_unsupported: 'This route is in a form Requestarr cannot edit without losing information. Change it in Apprise.',
    invalid_destination: 'Enter one Apprise service URL, such as discord://id/token, with no spaces.',
    destination_exists: 'That destination is already on the route.',
    destination_not_found: 'That destination is no longer on the route. It has been reloaded.',
    apprise_authentication_failed: 'Apprise rejected the saved API username and password. Nothing was changed.',
    apprise_unavailable: 'Apprise could not be reached or answered with an error. Nothing was changed.',
    apprise_stored_configuration_unavailable: 'This Apprise server does not offer stored configuration, which is needed to edit destinations.',
    apprise_route_refused: 'Apprise refused the change and kept the route as it was.',
    apprise_save_uncertain: 'The save may or may not have applied. The route has been reloaded; check what Apprise kept.',
    apprise_save_not_verified: 'Apprise kept a different route than the one saved, so the previous route was written back.',
}
const reloadCodes = new Set(['apprise_route_changed', 'destination_not_found', 'apprise_save_uncertain', 'apprise_save_not_verified'])

export function AppriseDestinations({ csrfToken, onRequestError }: { csrfToken: string; onRequestError: (error: unknown) => void }) {
    const id = useId()
    const [route, setRoute] = useState<Route | null>(null)
    const [url, setURL] = useState('')
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState('')
    const [notice, setNotice] = useState('')
    const load = useCallback(async (signal?: AbortSignal) => {
        const result = await api<Route>('/admin/settings/apprise/destinations', { cache: 'no-store', signal })
        if (signal?.aborted) return
        if (!result || typeof result.revision !== 'string' || !Array.isArray(result.destinations)) throw new Error('invalid response')
        setRoute(result)
    }, [])
    useEffect(() => {
        const controller = new AbortController()
        load(controller.signal).catch(e => { if (!controller.signal.aborted) { onRequestError(e); setError(failureText(e, 'The destinations could not be loaded.')) } })
        return () => controller.abort()
    }, [load, onRequestError])
    function failureText(e: unknown, fallback: string) { return e instanceof ApiError && failures[e.code] ? failures[e.code] : fallback }
    async function change(run: () => Promise<Route>, done: string) {
        if (busy) return
        setBusy(true); setError(''); setNotice('')
        try {
            setRoute(await run()); setNotice(done); return true
        } catch (e) {
            onRequestError(e)
            setError(failureText(e, 'The route could not be changed.'))
            if (e instanceof ApiError && reloadCodes.has(e.code)) await load().catch(() => undefined)
            return false
        } finally { setBusy(false) }
    }
    async function add(event: FormEvent) {
        event.preventDefault()
        if (!route || !url.trim()) return
        const ok = await change(() => api<Route>('/admin/settings/apprise/destinations', { method: 'POST', body: JSON.stringify({ revision: route.revision, url: url.trim() }) }, csrfToken), 'Destination added.')
        if (ok) setURL('')
    }
    function remove(destination: Destination) {
        if (!route) return
        void change(() => api<Route>(`/admin/settings/apprise/destinations/${encodeURIComponent(destination.id)}?revision=${encodeURIComponent(route.revision)}`, { method: 'DELETE' }, csrfToken), 'Destination removed.')
    }
    if (!route) return <p role={error ? 'alert' : 'status'}>{error || 'Loading destinations…'}</p>
    return <section aria-labelledby={`${id}-heading`}>
        <h3 id={`${id}-heading`}>Destinations</h3>
        <p className="fieldHelp">Where Apprise sends notifications. Service URLs usually contain tokens, so only the service type is shown.</p>
        {!route.editable ? <p role="status">This route is not a plain list of service URLs, so Requestarr cannot edit it without losing information. Change it in Apprise.</p> : <>
            {route.destinations.length === 0 ? <p>No destinations yet.</p> : <ul>
                {route.destinations.map(d => <li key={d.id}>
                    <span>{d.scheme}{d.tags.length > 0 && ` (tags: ${d.tags.join(', ')})`}</span>{' '}
                    <button className="button secondary" type="button" disabled={busy} aria-label={`Remove ${d.scheme} destination ${d.position + 1}`} onClick={() => remove(d)}>Remove</button>
                </li>)}
            </ul>}
            <form onSubmit={event => void add(event)}>
                <label htmlFor={`${id}-url`}>Add destination (Apprise service URL)</label>
                <input id={`${id}-url`} type="password" autoComplete="off" maxLength={2048} value={url} disabled={busy} onChange={event => { setURL(event.target.value); setNotice('') }} />
                <button className="button" type="submit" disabled={busy || !url.trim()}>{busy ? 'Saving…' : 'Add Destination'}</button>
            </form>
            <p className="fieldHelp">Changes are checked against the route you see, but the check and the save are not atomic, so an edit made in Apprise at the same moment can be overwritten.</p>
        </>}
        {notice && <p role="status">{notice}</p>}{error && <p role="alert">{error}</p>}
    </section>
}
