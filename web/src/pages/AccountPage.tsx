import { useEffect, useState } from 'react'
import { api, type Session } from '../api'
import { followLink } from '../navigation'
import { Notice } from '../components/ui/Notice'

const roleNames: Record<string, string> = { viewer: 'Viewer', requester: 'Requester', admin: 'Admin', superuser: 'Superuser' }
const shelfNames: Record<string, string> = { movie: 'Movies', tv: 'TV', game: 'Games', album: 'Music', audiobook: 'Audiobooks' }

// Ticket 14: the signed-in person's identity and what their role allows, all read-only. The
// Library shelf order is the same saved choice the Library uses; it is changed there.
export function AccountPage({ session }: { session: Session }) {
    const [shelves, setShelves] = useState<string[] | null>(null)
    const [shelvesError, setShelvesError] = useState(false)
    useEffect(() => {
        const controller = new AbortController()
        api<{ libraryShelves: string[] }>('/account/preferences', { cache: 'no-store', signal: controller.signal })
            .then(result => setShelves(result.libraryShelves))
            .catch(() => { if (!controller.signal.aborted) setShelvesError(true) })
        return () => controller.abort()
    }, [])
    const caps = session.capabilities
    const granted = [
        caps.request && 'Request titles, and follow requests you made',
        caps.manageRequests && 'Approve, deny and cancel requests, and make requests for others',
        caps.manageSystem && 'Manage the system: Settings, Activity, Matches and Logs',
        caps.manageAccess && 'Manage access: sign-in, roles, approval grants and diagnostics tokens',
    ].filter(Boolean) as string[]
    return <main className="shell">
        <h1>Account</h1>
        <section aria-labelledby="account-identity" className="accountSection">
            <h2 id="account-identity">Your Account</h2>
            <dl>
                <dt>Name</dt><dd>{session.user.displayName || 'Not set'}</dd>
                <dt>Email</dt><dd>{session.user.email || 'Not set'}</dd>
                <dt>Role</dt><dd>{roleNames[session.user.role] ?? session.user.role}</dd>
                {session.localAdministrator && <><dt>Sign-In</dt><dd>Local administrator password</dd></>}
            </dl>
        </section>
        <section aria-labelledby="account-capabilities" className="accountSection">
            <h2 id="account-capabilities">What Your Role Allows</h2>
            {granted.length === 0 ? <p>Browse the library and follow requests others made.</p> : <ul>{granted.map(text => <li key={text}>{text}</li>)}</ul>}
            <p className="fieldHelp">Your role is set by an administrator or by your sign-in groups. It cannot be changed here.</p>
        </section>
        <section aria-labelledby="account-shelves" className="accountSection">
            <h2 id="account-shelves">Library Shelves</h2>
            {shelvesError && <Notice tone="error" role="alert">Could not load your shelf order.</Notice>}
            {!shelvesError && shelves === null && <p role="status">Loading your shelves…</p>}
            {shelves && <p>Your shelves appear in this order: {shelves.map(s => shelfNames[s] ?? s).join(', ') || 'none are enabled'}.</p>}
            <p><a href="/library" onClick={followLink}>Change the order in Library</a></p>
        </section>
    </main>
}
