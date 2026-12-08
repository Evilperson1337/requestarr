import { useEffect, useState } from 'react'
import { api, ApiError, type Session } from './api'
import { ErrorState, Forbidden, NotFound } from './components/states/StateViews'
import { HomePage } from './pages/HomePage'
import { RequestsPage } from './pages/RequestsPage'
import { NotificationsPage } from './pages/NotificationsPage'
import { LibraryPage } from './pages/LibraryPage'
import { IssuesPage } from './pages/IssuesPage'
import { SettingsPage } from './pages/SettingsPage'
import { GetStartedPage } from './pages/GetStartedPage'
import { SignInPage } from './pages/SignInPage'
import { ChangePasswordPage } from './pages/ChangePasswordPage'
import tmdbLogo from './assets/tmdb-attribution.svg'
import { navigate, useLocation } from './navigation'
import { SidebarNav, type Page } from './components/SidebarNav'
import { AccountMenu } from './components/AccountMenu'
import { LogsPage } from './pages/LogsPage'
import { AccountPage } from './pages/AccountPage'
import { AuthScreen } from './components/AuthScreen'

// The skip link moves focus to the page's own <main>, so a keyboard user passes the navigation. Pages render
// their own <main>, so it is found when the link is used. Without script the link is a plain anchor to the
// content wrapper (id="main"), which also tells the accessibility tools that the link has a target.
function skipToMain(event: { preventDefault: () => void }) {
    const main = document.querySelector<HTMLElement>('main')
    if (!main) return
    event.preventDefault()
    main.tabIndex = -1
    main.focus()
}

export function App() {
    const [session, setSession] = useState<Session | null>(null)
    const [checking, setChecking] = useState(true)
    const path = useLocation().split('?')[0].replace(/\/$/, '')
    const page: Page = path === '/get-started' ? 'get-started' : path === '/library' ? 'library' : path === '/issues' ? 'issues' : path === '/requests' ? 'requests' : path === '/notifications' ? 'notifications' : path === '/settings' ? 'settings' : path === '/logs' ? 'logs' : path === '/account' ? 'account' : 'home'
    // Anything that is not a known page (or the sign-in path) is not found, not the Home search.
    const knownRoute = page !== 'home' || path === '' || path === '/login'
    const [error, setError] = useState('')
    const [openIssues, setOpenIssues] = useState(0)
    // The Get Started checklist is offered to the superuser until it is done or dismissed (D038).
    const [checklistVisible, setChecklistVisible] = useState(false)
    const [awaitingApproval, setAwaitingApproval] = useState(0)
    // Only a 401 means "not signed in". Any other failure (no connection, a server
    // error) is kept as the reason and shown with a retry, never as the sign-in page.
    const [sessionFailure, setSessionFailure] = useState<unknown>(null)
    // A retry that fails again is said so on the connection view (states-v3). Only a press of Try Again counts as a retry.
    const [retryFailed, setRetryFailed] = useState(false)
    const refresh = async (retrying = false) => {
        setChecking(true)
        try {
            const current = await api<Session>('/auth/me', { cache: 'no-store' })
            setRetryFailed(false)
            setSessionFailure(null)
            setSession(current)
        } catch (failure) {
            if (failure instanceof ApiError && failure.status === 401) {
                setRetryFailed(false)
                setSessionFailure(null)
                setSession(null)
            } else {
                setRetryFailed(retrying)
                setSessionFailure(failure)
            }
        } finally { setChecking(false) }
    }
    useEffect(() => { void refresh() }, [])
    // Only administrators have a queue to work through, so only they get a count (D030).
    const countIssues = () => { if (session?.capabilities.manageRequests) api<{ open: number }>('/issues/summary', { cache: 'no-store' }).then(result => setOpenIssues(result.open)).catch(() => undefined) }
    useEffect(() => { countIssues() }, [session?.user.id, page])
    useEffect(() => {
        setChecklistVisible(false)
        if (session?.capabilities.manageAccess) api<{ visible: boolean }>('/admin/checklist', { cache: 'no-store' }).then(result => setChecklistVisible(result.visible)).catch(() => undefined)
    }, [session?.user.id, session?.user.role])
    // The same for requests still waiting for approval (D036); a creation or a decision refreshes it.
    const countAwaiting = () => { if (session?.capabilities.manageRequests) api<{ requested: number }>('/requests/summary', { cache: 'no-store' }).then(result => setAwaitingApproval(Number(result.requested) || 0)).catch(() => undefined) }
    useEffect(() => { countAwaiting() }, [session?.user.id, page])
    const [unread, setUnread] = useState(0)
    const countUnread = () => { if (session) api<{ unread: number }>('/notifications/summary', { cache: 'no-store' }).then(result => setUnread(Number(result.unread) || 0)).catch(() => undefined) }
    useEffect(() => { countUnread() }, [session?.user.id, page])
    async function logout() {
        try { await api<void>('/auth/logout', { method: 'POST' }, session?.csrfToken); setSession(null) }
        catch (e) { setError(e instanceof Error ? e.message : 'Could not sign out') }
    }
    // While a retry runs, the connection view stays mounted so its button keeps keyboard focus.
    if (checking && !sessionFailure) return <main className="shell narrowShell" aria-busy="true"><p role="status">{error || 'Checking your session…'}</p></main>
    if (sessionFailure) return <AuthScreen><ErrorState error={sessionFailure} onRetry={() => void refresh(sessionFailure !== null)} onSignIn={() => void refresh()} retryFailed={retryFailed} level={1} /></AuthScreen>
    // The local administrator must choose their own password first; the server refuses everything else.
    if (session?.mustChangePassword) return <ChangePasswordPage session={session} onChanged={() => void refresh()} onSignOut={() => void logout()} />
    // The local sign-in has its own address and is always served, whatever the identity-provider state.
    if (!session) return <SignInPage path={path} onSignedIn={() => void refresh()} error={error} />
    return <div className="appShell"><a className="skipLink" href="#main" onClick={skipToMain}>Skip to Main Content</a><SidebarNav session={session} page={page} counts={{ awaitingApproval, openIssues, unread }} checklistVisible={checklistVisible} /><div className={`appMain page-${page}`} id="main"><section className="appTopBar" aria-label="Account">{page === 'home' && <nav className="appBreadcrumb" aria-label="Breadcrumb"><ol><li><a href="/" onClick={event => { event.preventDefault(); navigate('/') }}>Home</a></li><li aria-current="page">Search</li></ol></nav>}<AccountMenu session={session} onSignOut={() => void logout()} /></section>{error && <p role="alert" className="shell error">{error}</p>}{!knownRoute ? <main className="shell"><NotFound /></main> : page === 'account' ? <AccountPage session={session} /> : page === 'get-started' ? session.capabilities.manageAccess ? <GetStartedPage session={session} onChanged={setChecklistVisible} /> : <main className="shell"><section className="card"><h1>Superuser Access Required</h1><p>Only a superuser can see the Get Started checklist.</p></section></main> : page === 'home' ? <HomePage session={session} onCreated={() => navigate('/requests')} /> : page === 'library' ? <LibraryPage key={`${session.user.id}:${session.user.role}`} session={session} /> : page === 'issues' ? <IssuesPage session={session} onChanged={countIssues} /> : page === 'requests' ? <RequestsPage user={session.user} canManage={session.capabilities.manageRequests} csrfToken={session.csrfToken} onChanged={countAwaiting} /> : page === 'settings' && session.capabilities.manageSystem ? <SettingsPage session={session} /> : page === 'logs' && session.capabilities.manageSystem ? <LogsPage session={session} /> : page === 'notifications' ? <NotificationsPage session={session} onChanged={countUnread} /> : <main className="shell"><Forbidden /></main>}<footer className="attribution"><a href="https://www.themoviedb.org/" target="_blank" rel="noreferrer"><img src={tmdbLogo} alt="The Movie Database (TMDB)" /></a><p>This application uses TMDB and the TMDB APIs but is not endorsed, certified, or otherwise approved by TMDB.</p></footer></div></div>
}
