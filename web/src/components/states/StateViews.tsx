import { useEffect, useState, type ReactNode } from 'react'
import { ApiError } from '../../api'

// Shared states (ticket 03, states-v3). Each view names what happened, what the
// person can do next, and never invents progress, times or success. Views that
// announce a failure use role="alert"; progress and status use role="status".

type Props = { title: string; children?: ReactNode; actions?: ReactNode; role?: 'alert' | 'status'; level?: 1 | 2 }

export function StateView({ title, children, actions, role = 'status', level = 2 }: Props) {
    const Heading = level === 1 ? 'h1' : 'h2'
    return <section className="stateView" role={role} aria-live={role === 'alert' ? 'assertive' : 'polite'}>
        <Heading className="stateTitle">{title}</Heading>
        {children && <div className="stateBody">{children}</div>}
        {actions && <div className="stateActions">{actions}</div>}
    </section>
}

export function ConnectionFailure({ onRetry, level = 2 }: { onRetry?: () => void; level?: 1 | 2 }) {
    return <StateView role="alert" level={level} title="Requestarr can’t be reached" actions={onRetry && <button type="button" className="button" onClick={onRetry}>Try again</button>}>
        <p>Check your connection to the server, then try again. Nothing has been changed.</p>
    </StateView>
}

export function SessionExpired({ onSignIn }: { onSignIn?: () => void }) {
    return <StateView role="alert" title="Your session has ended" actions={onSignIn && <button type="button" className="button" onClick={onSignIn}>Sign in again</button>}>
        <p>Sign in again to continue. Anything you had not saved may need to be entered again.</p>
    </StateView>
}

export function Forbidden({ requiredRole }: { requiredRole?: string }) {
    return <StateView role="alert" title="You don’t have access to this">
        <p>{requiredRole ? `This needs the ${requiredRole} role.` : 'Your account does not allow this action.'} Ask an administrator if you think you should have access.</p>
    </StateView>
}

export function NotFound({ what = 'This page' }: { what?: string }) {
    return <StateView role="alert" title="Not found">
        <p>{what} doesn’t exist, or it has been removed.</p>
    </StateView>
}

// The countdown comes from the server's Retry-After. With no value the view says
// to wait, rather than inventing a time.
export function RateLimited({ retryAfter, onRetry }: { retryAfter: number; onRetry?: () => void }) {
    const [remaining, setRemaining] = useState(retryAfter)
    useEffect(() => {
        setRemaining(retryAfter)
        if (retryAfter <= 0) return
        const timer = window.setInterval(() => setRemaining(seconds => Math.max(0, seconds - 1)), 1000)
        return () => window.clearInterval(timer)
    }, [retryAfter])
    const waiting = remaining > 0
    return <StateView role="alert" title="Too many requests" actions={onRetry && <button type="button" className="button" onClick={onRetry} disabled={waiting}>Try again</button>}>
        <p>{retryAfter > 0 ? waiting ? `Wait ${remaining} ${remaining === 1 ? 'second' : 'seconds'}, then try again.` : 'You can try again now.' : 'Wait a moment, then try again.'}</p>
    </StateView>
}

export function Skeleton({ label }: { label: string }) {
    return <div className="skeleton" role="status" aria-busy="true" aria-label={label}>
        <span className="sr-only">{label}</span>
        <span className="skeletonBar" aria-hidden="true" />
        <span className="skeletonBar short" aria-hidden="true" />
        <span className="skeletonBar" aria-hidden="true" />
    </div>
}

// An empty list is not an announcement, so it carries no live-region role; the
// screen's own status message (search results, counts) keeps that job.
// compact is for an empty list inside a page section: no card, no outer margin.
export function EmptyState({ title, children, compact = false }: { title: string; children?: ReactNode; compact?: boolean }) {
    return <section className={compact ? 'stateView compact' : 'stateView'}><h2 className="stateTitle">{title}</h2>{children && <div className="stateBody">{children}</div>}</section>
}

// Shown above data the server authorised earlier but cannot confirm now.
export function StaleNotice({ updatedAt, children }: { updatedAt?: string; children?: ReactNode }) {
    return <p role="status" className="stateNotice">{children ?? <>Showing the last known state{updatedAt ? ` from ${new Date(updatedAt).toLocaleString()}` : ''}. It may be out of date.</>}</p>
}

// Shown above data that loaded only in part.
export function PartialNotice({ what }: { what: string }) {
    return <p role="status" className="stateNotice">Some of {what} could not be loaded. The rest is shown.</p>
}

// After a write whose outcome is unknown (a timeout or a lost response). Reconcile
// with the server before resubmitting; never show success.
export function UncertainMutation({ onReconcile }: { onReconcile: () => void }) {
    return <StateView role="alert" title="We couldn’t confirm the change" actions={<button type="button" className="button" onClick={onReconcile}>Check the current state</button>}>
        <p>The change may or may not have been saved. Check the current state before trying again, so it is not applied twice.</p>
    </StateView>
}

// Maps any failure from the API client to the view it deserves.
export function ErrorState({ error, onRetry, onSignIn, requiredRole, what, level = 2 }: { error: unknown; onRetry?: () => void; onSignIn?: () => void; requiredRole?: string; what?: string; level?: 1 | 2 }) {
    if (!(error instanceof ApiError)) return <ConnectionFailure onRetry={onRetry} level={level} />
    switch (error.status) {
        case 401: return <SessionExpired onSignIn={onSignIn} />
        case 403: return <Forbidden requiredRole={requiredRole} />
        case 404: return <NotFound what={what} />
        case 429: return <RateLimited retryAfter={error.retryAfter} onRetry={onRetry} />
        default:
            if (error.status >= 500) return <StateView role="alert" title="Requestarr had a problem" actions={onRetry && <button type="button" className="button" onClick={onRetry}>Try again</button>}><p>{error.message || 'The server could not complete this. Try again in a moment.'}</p></StateView>
            return <StateView role="alert" title="This didn’t work" actions={onRetry && <button type="button" className="button" onClick={onRetry}>Try again</button>}><p>{error.message}</p></StateView>
    }
}
