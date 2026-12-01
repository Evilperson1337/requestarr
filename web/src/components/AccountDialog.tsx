import { useId } from 'react'
import type { Session } from '../api'
import { followLink } from '../navigation'
import { Button } from './ui/Button'
import { Dialog } from './ui/Dialog'

const roleNames: Record<string, string> = { superuser: 'Superuser', admin: 'Admin', requester: 'Requester', viewer: 'Viewer' }
export const roleLabel = (role: string) => roleNames[role] ?? role

// Up to two initials from the name, else from the email: the avatar when there is no picture.
export function initials(name: string, email: string): string {
    const words = name.trim().split(/\s+/).filter(Boolean)
    const letters = words.length > 0 ? words.slice(0, 2).map(word => word[0]).join('') : email.trim()[0] ?? '?'
    return letters.toUpperCase()
}

// "My account" (reference account-v3): who the person is, what their role allows, and how they sign in.
// Everything shown comes from the session the app already holds; nothing is fetched here.
export function AccountDialog({ session, onClose }: { session: Session; onClose: () => void }) {
    const headingId = useId()
    const { user, capabilities: caps } = session
    const name = user.displayName || user.email
    const permissions: [string, boolean][] = [
        ['Browse library', true],
        ['Submit requests', caps.request],
        ['Manage requests & issues', caps.manageRequests],
        ['Manage system', caps.manageSystem],
        ['Manage access', caps.manageAccess],
    ]
    const local = session.localAdministrator === true
    return <Dialog labelledBy={headingId} size="compact" onClose={onClose}>
        <h2 id={headingId}>My account</h2>
        <div className="accountIdentity">
            <span className="accountAvatar" aria-hidden="true">{initials(user.displayName, user.email)}</span>
            <div>
                <p className="accountIdentityName">{name}</p>
                {user.email && user.email !== name && <p className="fieldHelp">{user.email}</p>}
                <span className="badge">{roleNames[user.role] ?? user.role}</span>
            </div>
        </div>
        <section aria-labelledby={`${headingId}-access`} className="accountSection">
            <h3 id={`${headingId}-access`}>Access and permissions</h3>
            <ul className="accountPermissions">{permissions.map(([label, allowed]) => <li key={label}>
                <span aria-hidden="true">{allowed ? '✓' : '–'}</span>
                <span>{label}<br /><small>{allowed ? 'Allowed' : 'Not allowed'}</small></span>
            </li>)}</ul>
        </section>
        <section aria-labelledby={`${headingId}-auth`} className="accountSection">
            <h3 id={`${headingId}-auth`}>Authentication</h3>
            <p><strong>Sign-in method:</strong> {local ? 'Built-in local administrator' : 'Single sign-on'}</p>
            <p className="fieldHelp">{local ? 'This account signs in with its own username and password.' : 'Your identity is managed by your sign-in provider.'}</p>
        </section>
        <div className="accountFooter">
            <a className="navlink" href="/account" onClick={event => { onClose(); followLink(event) }}>Full account page</a>
            <Button onClick={onClose}>Done</Button>
        </div>
    </Dialog>
}
