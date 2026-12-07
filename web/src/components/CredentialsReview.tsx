import { useCallback, useEffect, useState } from 'react'
import { api, type SecretsOverview } from '../api'

function settingsTarget(name: string): string | null {
    if (/^(plex|jellyfin|romm|navidrome|audiobookshelf)_/.test(name)) return '/settings?tab=libraries#group-libraries'
    if (/^(tmdb|igdb)_/.test(name)) return '/settings?tab=metadata#group-metadata'
    if (name.startsWith('apprise_')) return '/settings?tab=notifications#group-notifications'
    return null
}

export function CredentialsReview({ onRequestError }: { onRequestError: (error: unknown) => void }) {
    const [overview, setOverview] = useState<SecretsOverview | null>(null)
    const [error, setError] = useState('')
    const [attentionOnly, setAttentionOnly] = useState(false)
    const load = useCallback(async () => {
        try {
            const result = await api<SecretsOverview>('/admin/secrets', { cache: 'no-store' })
            if (!result || !Array.isArray(result.secrets)) throw new Error('Unexpected response')
            setOverview(result); setError('')
        } catch (e) { onRequestError(e); setError('Stored credential status could not be loaded.') }
    }, [onRequestError])
    useEffect(() => { void load() }, [load])
    const needsAttention = (secret: SecretsOverview['secrets'][number]) => secret.unreadable || secret.pendingRestart || secret.source === 'stored (shadowed by environment)'
    const secrets = overview?.secrets ?? []
    const attention = secrets.filter(needsAttention).length
    return <section className="credentialsPage" aria-labelledby="credentials-title"><h2 id="credentials-title">Stored Credentials</h2><p>Inspect credential sources and resolve stored-value issues. Secret values are never displayed.</p>
        {error && <p role="alert" className="error">{error}</p>}
        {!overview && !error && <p role="status">Loading credentials…</p>}
        {overview && <><p className="credentialsNotice">{overview.enabled ? 'Encrypted credential storage enabled.' : 'Encrypted credential storage is not configured.'}</p>
            <div className="credentialsHeading"><h3>Integration Credentials</h3><button className="button secondary" type="button" onClick={() => void load()}>Refresh Status</button></div>
            <p>{secrets.length} registered · {attention} requiring attention</p>
            <div className="requestTabs" role="group" aria-label="Credential Filter"><button type="button" aria-pressed={!attentionOnly} onClick={() => setAttentionOnly(false)}>All Credentials</button><button type="button" aria-pressed={attentionOnly} onClick={() => setAttentionOnly(true)}>Needs Attention ({attention})</button></div>
            <div className="table-wrap" role="region" aria-label="Integration Credentials" tabIndex={0}><table><thead><tr><th scope="col">Credential</th><th scope="col">Source / Status</th><th scope="col">Application</th><th scope="col">Action</th></tr></thead><tbody>{secrets.filter(secret => !attentionOnly || needsAttention(secret)).map(secret => {
                const target = settingsTarget(secret.name)
                const sourceLabel = secret.unreadable ? 'Unreadable' : secret.source === 'none' ? 'Not Configured' : secret.source === 'stored (shadowed by environment)' ? 'Environment Override' : secret.source === 'stored' ? 'Stored' : 'Environment'
                const category = target?.includes('tab=libraries') ? 'Media Libraries' : target?.includes('tab=metadata') ? 'Metadata Providers' : target?.includes('tab=notifications') ? 'Notification Delivery' : ''
                return <tr key={secret.name}><th scope="row">{secret.label}{category && <small>{category}</small>}</th><td data-label="Source / Status">{sourceLabel}<details><summary>Environment Variable</summary><code>{secret.envVar}</code></details></td><td className={secret.pendingRestart ? '' : 'isEmpty'} data-label="Application">{secret.pendingRestart ? 'Restart Required' : '—'}</td><td data-label="Action">{target && <a href={target}>View Settings</a>}</td></tr>
            })}</tbody></table></div>
            {attentionOnly && attention === 0 && <p>No credentials need attention.</p>}
        </>}
    </section>
}
