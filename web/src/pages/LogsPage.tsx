import { useCallback, useState } from 'react'
import { ApiError, type Session } from '../api'
import { DiagnosticsTokens } from '../components/DiagnosticsTokens'
import { ServerLogs } from '../components/ServerLogs'
import { navigate, useLocation } from '../navigation'

// Logs (D044): the server's own recent records for administrators and superusers.
// Diagnostics Tokens (D043) stay with the superuser, who alone may create them.
export function LogsPage({ session }: { session: Session }) {
    const [lost, setLost] = useState(false)
    const location = useLocation()
    const showTokens = session.capabilities.manageAccess && new URLSearchParams(location.split('?')[1] ?? '').get('tab') === 'tokens'
    const checkAuthorization = useCallback((error: unknown) => {
        if (error instanceof ApiError && (error.status === 401 || error.status === 403)) setLost(true)
    }, [])
    return <main className="shell logsPage"><h1>Logs</h1>
        {lost ? <p role="alert" className="error">Your access to the logs has changed. Refresh the page to continue.</p> : <>
            <p>Inspect server events and manage diagnostic access.</p>
            {session.capabilities.manageAccess && <div className="requestTabs" role="group" aria-label="Logs Sections"><button type="button" aria-pressed={!showTokens} onClick={() => navigate('/logs')}>Server Logs</button><button type="button" aria-pressed={showTokens} onClick={() => navigate('/logs?tab=tokens')}>Diagnostics Tokens</button></div>}
            {showTokens ? <DiagnosticsTokens csrfToken={session.csrfToken} onRequestError={checkAuthorization} /> : <ServerLogs onRequestError={checkAuthorization} />}
        </>}
    </main>
}
