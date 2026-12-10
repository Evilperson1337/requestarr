import { useEffect, useState, type ReactNode } from 'react'
import { ApiError } from '../../api'
import { Button } from '../ui/Button'
import { Notice } from '../ui/Notice'

// Shared states (ticket 03, states-v3). Each view names what happened, what the
// person can do next, and never invents progress, times or success. Views that
// announce a failure use role="alert"; progress and status use role="status".

type Props = { title: string; children?: ReactNode; actions?: ReactNode; role?: 'alert' | 'status'; level?: 1 | 2 }

export function StateView({ title, children, actions, role = 'status', level = 2 }: Props) {
    const Heading = level === 1 ? 'h1' : 'h2'
    return <section className="stateView" role={role} aria-live={role === 'alert' ? 'assertive' : 'polite'}>
        <span className="stateIcon" aria-hidden="true">{role === 'alert' ? '!' : 'i'}</span>
        <Heading className="stateTitle">{title}</Heading>
        {children && <div className="stateBody">{children}</div>}
        {actions && <div className="stateActions">{actions}</div>}
    </section>
}

// After a retry that also failed, the view says so beside the button (states-v3, retry failure).
export function ConnectionFailure({ onRetry, retryFailed = false, level = 2 }: { onRetry?: () => void; retryFailed?: boolean; level?: 1 | 2 }) {
    return <StateView role="alert" level={level} title="Requestarr Can’t Be Reached" actions={onRetry && <Button onClick={onRetry}>Try Again</Button>}>
        <p>Check your connection to the server, then try again. Nothing has been changed.</p>
        {retryFailed && <Notice tone="warning"><p>Still unable to reach the server. Try again when the connection is restored.</p></Notice>}
    </StateView>
}

export function SessionExpired({ onSignIn }: { onSignIn?: () => void }) {
    return <StateView role="alert" title="Your Session Has Ended" actions={onSignIn && <Button onClick={onSignIn}>Sign In Again</Button>}>
        <p>Sign in again to continue. Anything you had not saved may need to be entered again.</p>
    </StateView>
}

export function Forbidden({ requiredRole }: { requiredRole?: string }) {
    return <StateView role="alert" title="You Don’t Have Access to This">
        <p>{requiredRole ? `This needs the ${requiredRole} role.` : 'Your account does not allow this action.'} Ask an administrator if you think you should have access.</p>
    </StateView>
}

export function NotFound({ what = 'This page' }: { what?: string }) {
    return <StateView role="alert" title="Not Found">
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
    return <StateView role="alert" title="Too Many Requests" actions={onRetry && <Button onClick={onRetry} disabled={waiting}>Try Again</Button>}>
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
    return <section className={compact ? 'stateView compact' : 'stateView'}>{!compact && <span className="stateIcon" aria-hidden="true">○</span>}<h2 className="stateTitle">{title}</h2>{children && <div className="stateBody">{children}</div>}</section>
}

// Shown above data the server authorised earlier but cannot confirm now.
export function StaleNotice({ updatedAt, children }: { updatedAt?: string; children?: ReactNode }) {
    return <Notice tone="warning" role="status">{children ?? <>Showing the last successfully retrieved results{updatedAt ? ` from ${new Date(updatedAt).toLocaleString()}` : ''}. Availability may have changed.</>}</Notice>
}

// Shown above data that loaded only in part.
export function PartialNotice({ what }: { what: string }) {
    return <Notice tone="warning" role="status">Some of {what} could not be loaded. The rest is shown.</Notice>
}

// After a write whose outcome is unknown (a timeout or a lost response). Reconcile
// with the server before resubmitting; never show success.
export function UncertainMutation({ onReconcile }: { onReconcile: () => void }) {
    return <StateView role="alert" title="Change Not Confirmed" actions={<Button onClick={onReconcile}>Check Current Status</Button>}>
        <p>The server did not confirm whether your change was saved. Check its current status before trying again, so it is not applied twice.</p>
    </StateView>
}

// Maps any failure from the API client to the view it deserves.
export function ErrorState({ error, onRetry, onSignIn, requiredRole, what, level = 2, retryFailed = false }: { error: unknown; onRetry?: () => void; onSignIn?: () => void; requiredRole?: string; what?: string; level?: 1 | 2; retryFailed?: boolean }) {
    if (!(error instanceof ApiError)) return <ConnectionFailure onRetry={onRetry} retryFailed={retryFailed} level={level} />
    switch (error.status) {
        case 401: return <SessionExpired onSignIn={onSignIn} />
        case 403: return <Forbidden requiredRole={requiredRole} />
        case 404: return <NotFound what={what} />
        case 429: return <RateLimited retryAfter={error.retryAfter} onRetry={onRetry} />
        default:
            if (error.status >= 500) return <StateView role="alert" title="Requestarr Had a Problem" actions={onRetry && <Button onClick={onRetry}>Try Again</Button>}><p>{error.message || 'The server could not complete this. Try again in a moment.'}</p></StateView>
            return <StateView role="alert" title="This Didn’t Work" actions={onRetry && <Button onClick={onRetry}>Try Again</Button>}><p>{error.message}</p></StateView>
    }
}
