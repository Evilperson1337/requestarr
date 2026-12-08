import { useId, useMemo, useState } from 'react'
import { api, type AdminUser } from '../api'
import { Button } from './ui/Button'
import { Dialog } from './ui/Dialog'
import { Notice } from './ui/Notice'
import { SettingsSection } from './SettingsSection'

const roleLabels: Partial<Record<AdminUser['role'], string>> = { superuser: 'Superuser', admin: 'Admin' }
const roleName = (role: string) => roleLabels[role as AdminUser['role']] ?? role

type Props = {
    users: AdminUser[]
    rolesFromGroups: boolean
    csrfToken: string
    currentUserId: string
    onRoleChanged: (userId: string, role: AdminUser['role']) => void
    onRequestError: (error: unknown) => void
}

// The User management section (ticket 11, reference users-v3). A role change is
// confirmed in a dialog that names the current and new role and says sessions end.
export function UserManagement({ users, rolesFromGroups, csrfToken, currentUserId, onRoleChanged, onRequestError }: Props) {
    const [query, setQuery] = useState('')
    const [roleFilter, setRoleFilter] = useState('')
    const [target, setTarget] = useState<AdminUser | null>(null)
    const [newRole, setNewRole] = useState<AdminUser['role']>('viewer')
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState('')
    const searchId = useId()
    const filterId = useId()
    const roleId = useId()

    const shown = useMemo(() => {
        const q = query.trim().toLowerCase()
        return users.filter(user => (!roleFilter || user.role === roleFilter) && (!q || `${user.displayName} ${user.email}`.toLowerCase().includes(q)))
    }, [users, query, roleFilter])
    const roles = useMemo(() => [...new Set(users.map(user => user.role))], [users])

    function open(user: AdminUser) {
        setTarget(user); setNewRole(user.role); setError('')
    }
    function close() {
        if (!busy) setTarget(null)
    }
    async function confirm() {
        if (!target || newRole === target.role) return
        setBusy(true); setError('')
        try {
            await api<void>(`/admin/users/${target.id}/role`, { method: 'PUT', body: JSON.stringify({ role: newRole }) }, csrfToken)
            onRoleChanged(target.id, newRole)
            setTarget(null)
        } catch (e) {
            onRequestError(e)
            setError(e instanceof Error ? e.message : 'Could not change user role')
        } finally { setBusy(false) }
    }

    return <SettingsSection title="User Management" description="Changing a role revokes that user’s active sessions. Your own role cannot be changed here.">
        {rolesFromGroups && <p role="note" className="fieldHelp">Roles are assigned from groups. At each sign-in, a person whose groups match a mapped group gets that group’s role, so a change made here is overridden at their next sign-in.</p>}
        {users.length === 0 ? <p role="status">Loading users…</p> : <>
            <div className="row">
                <label htmlFor={searchId}>Search Name or Email</label>
                <input id={searchId} type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search name or email…" maxLength={100} />
                <label htmlFor={filterId}>Role</label>
                <select id={filterId} value={roleFilter} onChange={event => setRoleFilter(event.target.value)}>
                    <option value="">All Roles</option>
                    {roles.map(role => <option key={role} value={role}>{roleName(role)}</option>)}
                </select>
            </div>
            <p role="status" className="fieldHelp">Showing {shown.length} of {users.length} people</p>
            <div className="table-wrap" role="region" aria-label="Users" tabIndex={0}><table><thead><tr><th scope="col">User</th><th scope="col">Role</th><th scope="col">Action</th></tr></thead><tbody>
                {shown.map(user => <tr key={user.id}>
                    <td><span className="userAvatar" aria-hidden="true">{(user.displayName || user.email || '?').trim().charAt(0).toUpperCase()}</span>{user.displayName || user.email || user.id}{user.builtin && <> <span className="badge">Local Administrator</span></>}<br /><small>{user.email}</small></td>
                    <td>{roleLabels[user.role] ? <span className="badge">{roleLabels[user.role]}</span> : user.role}{user.roleFromGroups && <> <span className="badge" title="Set by this person’s groups at their last sign-in">Set by Groups at Last Sign-In</span></>}</td>
                    <td>{user.builtin ? 'Always a superuser' : user.id === currentUserId ? 'Current user' : user.roleChoices.length === 0 ? 'Only a superuser can change this role' : <Button variant="secondary" aria-label={`Change role for ${user.displayName || user.email || user.id}`} onClick={() => open(user)}>Change role</Button>}</td>
                </tr>)}
            </tbody></table></div>
        </>}
        {target && <Dialog labelledBy={roleId} size="compact" onClose={close}>
            <h2 id={roleId}>Change User Role</h2>
            <p className="fieldHelp">{target.displayName || target.email} · {target.email}</p>
            <p>Current role: <strong>{roleName(target.role)}</strong></p>
            <div className="field">
                <label htmlFor={`${roleId}-select`}>New Role</label>
                <select id={`${roleId}-select`} value={newRole} onChange={event => setNewRole(event.target.value as AdminUser['role'])}>
                    {target.roleChoices.map(choice => <option key={choice} value={choice}>{roleName(choice)}</option>)}
                </select>
            </div>
            <Notice tone="warning">Changing this role revokes the user’s active sessions. Matching mapped OIDC groups can override a manual assignment at the next sign-in.</Notice>
            {error && <p role="alert" className="error">{error}</p>}
            <div className="draftActions">
                <Button variant="secondary" onClick={close} disabled={busy}>Cancel</Button>
                <Button onClick={() => void confirm()} disabled={busy || newRole === target.role}>{busy ? 'Changing…' : 'Change role'}</Button>
            </div>
        </Dialog>}
    </SettingsSection>
}
