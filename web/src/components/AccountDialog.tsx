import { useId } from 'react'
import type { Session } from '../api'
import { followLink } from '../navigation'
import { Button } from './ui/Button'
import { Dialog } from './ui/Dialog'

const automaticNames: Record<string, string> = { movie: 'Movies', tv: 'TV shows', album: 'Albums', song: 'Songs', game: 'Games', audiobook: 'Audiobooks' }
const roleNames: Record<string, string> = { superuser: 'Superuser', admin: 'Admin', requester: 'Requester', viewer: 'Viewer' }
export const roleLabel = (role: string) => roleNames[role] ?? role

// Up to two initials from the name, else from the email: the avatar when there is no picture.
export function initials(name: string, email: string): string {
    const words = name.trim().split(/\s+/).filter(Boolean)
    const letters = words.length > 0 ? words.slice(0, 2).map(word => word[0]).join('') : email.trim()[0] ?? '?'
    return letters.toUpperCase()
}

// "My Account" (reference account-v3): who the person is, what their role allows, and how they sign in.
// Everything shown comes from the session the app already holds; nothing is fetched here.
export function AccountDialog({ session, onClose }: { session: Session; onClose: () => void }) {
    const headingId = useId()
    const { user, capabilities: caps } = session
    const name = user.displayName || user.email
    const permissions: [string, boolean][] = [
        ['Browse Library', true],
        ['Submit Requests', caps.request],
        ['Manage Requests & Issues', caps.manageRequests],
        ['Manage System', caps.manageSystem],
        ['Manage Access', caps.manageAccess],
    ]
    const local = session.localAdministrator === true
    const automatic = session.automaticApproval ?? []
    return <Dialog labelledBy={headingId} size="compact" className="accountDialog" onClose={onClose}>
        <h2 id={headingId}>My Account</h2>
        <div className="accountIdentity">
            <span className="accountAvatar" aria-hidden="true">{initials(user.displayName, user.email)}</span>
            <div>
                <p className="accountIdentityName">{name}</p>
                {user.email && user.email !== name && <p className="fieldHelp">{user.email}</p>}
                <span className="badge">{roleNames[user.role] ?? user.role}</span>
            </div>
        </div>
        <section aria-labelledby={`${headingId}-access`} className="accountSection">
            <h3 id={`${headingId}-access`}>Access &amp; Permissions</h3>
            <ul className="accountPermissions">{permissions.map(([label, allowed]) => <li key={label}>
                <span aria-hidden="true">{allowed ? '✓' : '–'}</span>
                <span>{label}<br /><small>{allowed ? 'Allowed' : 'Not Allowed'}</small></span>
            </li>)}</ul>
        </section>
        <section aria-labelledby={`${headingId}-approval`} className="accountSection">
            <h3 id={`${headingId}-approval`}>Automatic Approval</h3>
            {automatic.length > 0
                ? <p><strong>{automatic.map(type => automaticNames[type] ?? type).join(', ')}</strong></p>
                : <p>None. New requests wait for an administrator.</p>}
            <p className="fieldHelp">Requests of these types start approved. Other requests need an administrator.</p>
        </section>
        <section aria-labelledby={`${headingId}-auth`} className="accountSection">
            <h3 id={`${headingId}-auth`}>Authentication</h3>
            <p><strong>Sign-in method:</strong> {local ? 'Built-in local administrator' : 'Single sign-on'}</p>
            <p className="fieldHelp">{local ? 'This account signs in with its own username and password.' : 'Your identity is managed by your sign-in provider.'}</p>
        </section>
        <div className="accountFooter">
            <a className="navlink" href="/account" onClick={event => { onClose(); followLink(event) }}>Full Account Page</a>
            <Button onClick={onClose}>Done</Button>
        </div>
    </Dialog>
}
