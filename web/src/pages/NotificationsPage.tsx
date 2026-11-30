import { useCallback, useEffect, useRef, useState } from 'react'
import { api, type Session } from '../api'
import { EmptyState, Skeleton } from '../components/states/StateViews'
import { Button } from '../components/ui/Button'

type InboxItem = { id: string; title: string; body: string; link?: string | null; createdAt: string; readAt?: string | null }
type Filter = 'all' | 'unread'

// Ticket 09: the inbox, newest first, with All and Unread views. The unread view is
// the server's full unread list, not just the newest page. Links open only inside the app.
export function NotificationsPage({ session, onChanged }: { session: Session; onChanged?: () => void }) {
    const [filter, setFilter] = useState<Filter>('all')
    const [items, setItems] = useState<InboxItem[] | null>(null)
    const [error, setError] = useState('')
    const [notice, setNotice] = useState('')
    const [busy, setBusy] = useState(false)
    // The server time of the latest listing. Mark all read is bounded by it, so an entry that arrives
    // after the list was shown stays unread.
    const listedAt = useRef<string | null>(null)
    const load = useCallback((which: Filter) => {
        setItems(null); setError('')
        return api<{ items: InboxItem[]; asOf: string }>(`/notifications?filter=${which}`, { cache: 'no-store' })
            .then(result => { listedAt.current = result.asOf; setItems(result.items) })
            .catch(() => { setItems([]); setError('Could not load notifications') })
    }, [])
    useEffect(() => { void load(filter) }, [filter, load])
    const unreadShown = !!items?.some(item => !item.readAt)
    async function markRead(id: string) {
        try {
            await api<void>(`/notifications/${id}/read`, { method: 'POST' }, session.csrfToken)
            // In the unread view a read entry leaves the list; in All it stays, marked read.
            setItems(current => current && (filter === 'unread' ? current.filter(item => item.id !== id) : current.map(item => item.id === id ? { ...item, readAt: new Date().toISOString() } : item)))
            onChanged?.()
        } catch { setError('Could not update notification') }
    }
    async function markAll() {
        setBusy(true); setError(''); setNotice('')
        try {
            const result = await api<{ marked: number }>('/notifications/read-all', { method: 'POST', body: JSON.stringify(listedAt.current ? { asOf: listedAt.current } : {}) }, session.csrfToken)
            setNotice(result.marked === 0 ? 'Nothing was unread.' : `${result.marked} marked read.`)
            setItems(current => current && (filter === 'unread' ? [] : current.map(item => ({ ...item, readAt: item.readAt ?? new Date().toISOString() }))))
            onChanged?.()
        } catch { setError('Could not mark notifications read') }
        finally { setBusy(false) }
    }
    return <main className="shell"><section className="feed">
        <h1>Notifications</h1>
        <div className="row" role="group" aria-label="Show">
            <Button variant={filter === 'all' ? 'primary' : 'secondary'} aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>All</Button>
            <Button variant={filter === 'unread' ? 'primary' : 'secondary'} aria-pressed={filter === 'unread'} onClick={() => setFilter('unread')}>Unread</Button>
            <Button variant="secondary" onClick={() => void markAll()} disabled={busy || items === null || !unreadShown}>Mark all read</Button>
        </div>
        {error && <p role="alert" className="error">{error}</p>}
        {notice && <p role="status">{notice}</p>}
        {items === null && <Skeleton label="Loading notifications" />}
        {items !== null && items.length === 0 && !error && (filter === 'unread' ? <EmptyState title="No unread notifications." /> : <EmptyState title="No notifications yet." />)}
        {items !== null && items.length > 0 && <ul className="feedList">{items.map(item => <li key={item.id} className={item.readAt ? 'read' : 'unread'}>
            <div>
                <strong>{item.title}</strong>
                <p>{item.body}</p>
                {item.link && item.link.startsWith('/') && !item.link.startsWith('//') && <p><a href={item.link} aria-label={`Open: ${item.title}`}>Open</a></p>}
                <time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString()}</time>
            </div>
            {!item.readAt && <Button variant="secondary" onClick={() => void markRead(item.id)}>Mark read</Button>}
        </li>)}</ul>}
    </section></main>
}
