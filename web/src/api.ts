export type User = { id: string; role: string; email: string; displayName: string }
// localAdministrator: this session is the built-in local administrator, the only account with a local password.
export type Capabilities = { request: boolean; manageRequests: boolean; manageSystem: boolean; manageAccess: boolean }
// capabilities: what the signed-in role may do, decided by the server. Never compare role names.
export type Session = { user: User; capabilities: Capabilities; csrfToken: string; mustChangePassword?: boolean; localAdministrator?: boolean; automaticApproval?: string[] }
export type SetupTarget = 'general' | 'authentication' | 'tmdb' | 'musicbrainz' | 'igdb' | 'library:jellyfin' | 'library:plex' | 'library:romm' | 'library:navidrome' | 'library:audiobookshelf' | 'notifications'
export type ChecklistItem = { key: 'libraries' | 'metadata' | 'notifications' | 'oidc' | 'people'; title: string; required: boolean; done: boolean; pending?: boolean; detail?: string }
export type Checklist = { items: ChecklistItem[]; dismissed: boolean; visible: boolean }
export type IgdbSettings = { clientId: string; fromEnvironment: boolean }
export type CatalogItem = { ID: string; MediaType: string; Provider: string; ProviderID: string; Title: string; Year: number; ArtworkURL: string; ArtworkKind: string; ExternalURL: string; Metadata?: Record<string, unknown> }
export type Selection = { tracks?: { id: string; position?: number; title: string }[]; seasons?: number[]; episodes?: { season: number; episode: number }[] }
export type Platform = { providerId: string; key: string; name: string }
export type MovieDetails = { overview?: string; runtime?: number; genres?: string[]; releaseDate?: string; releaseStatus?: string; score?: number; ratingCount?: number; backdropUrl?: string; directors?: string[]; cast?: { name: string; character?: string; profileUrl?: string }[]; detailsUnavailable?: boolean }
export type TVDetails = Omit<MovieDetails, 'runtime' | 'releaseDate' | 'releaseStatus' | 'directors'> & { episodeRuntime?: number; firstAirDate?: string; lastAirDate?: string; seriesStatus?: string; seasons?: number; episodes?: number; creators?: string[]; seasonList?: { number: number; name?: string; episodeCount?: number; airDate?: string; episodes?: { number: number; name?: string; airDate?: string }[] }[] }
export type GameDetails = { overview?: string; genres?: string[]; releaseDate?: string; developers?: string[]; score?: number; ratingCount?: number; backdropUrl?: string }
export type MusicDetails = { artists?: string[]; primaryType?: string; secondaryTypes?: string[]; releaseDate?: string; genres?: string[]; lengthSeconds?: number; appearsOn?: string[]; tracks?: { id: string; position: number; title: string; lengthSeconds?: number }[]; score?: number; ratingCount?: number }
export type MoviePreviewState = { availability: 'unknown' | 'available' | 'missing'; canRequest: boolean; canSubscribe: boolean; canExtend?: boolean; request?: { id: string; status: string; subscribed: boolean; selection?: Selection }; libraries?: { name: string; url?: string }[] }
export type ResolvedItem = { Item: CatalogItem; Platforms: Platform[]; Movie?: MovieDetails; TV?: TVDetails; Game?: GameDetails; Music?: MusicDetails; Preview?: MoviePreviewState }
export type RequestItem = { ID: string; CatalogItemID: string; Title: string; MediaType: string; ArtworkURL: string; ArtworkKind: string; CatalogPlatforms?: Platform[]; Status: string; Version: number; RequestedBy: string; madeOnBehalfBy?: string; madeOnBehalfByName?: string; Note: string; availability: 'unknown' | 'available' | 'missing'; availabilityObservedAt?: string | null; Platforms: { any: boolean; platformKeys?: string[] }; CreatedAt: string; subscribed: boolean; subscriptionSource: 'requester' | 'manual' | ''; selection?: Selection }
export type RecentLibraryItem = { id: string; title: string; year?: number; mediaType: 'movie' | 'tv' | 'album' | 'game' | 'audiobook'; detail?: string; source: string; addedAt: string; artworkUrl?: string }
export type IssueKindOption = { kind: string; label: string }
export type LibraryDetails = { synopsis?: string; rating?: number; contentRating?: string; genres?: string[]; runtimeMinutes?: number; authors?: string[]; narrators?: string[]; language?: string; abridged?: boolean; releaseYear?: number; chapters?: number }
export type LibraryCopy = { id: string; source: string; sourceKind: string; addedAt: string; detail?: string; artworkUrl?: string; link?: string; openIssues: number }
export type LibraryItem = { id: string; title: string; year?: number; mediaType: 'movie' | 'tv' | 'album' | 'game' | 'audiobook'; source: string; sourceKind: string; addedAt: string; detail?: string; artworkUrl?: string; link?: string; openIssues: number; issueKinds: IssueKindOption[]; copies?: LibraryCopy[]; details?: LibraryDetails; tracks?: { id: string; title: string; disc?: number; position?: number }[] }
export type LibraryPage = { items: LibraryItem[]; nextCursor: string | null; total: number }
export type IssueStatus = 'open' | 'in_progress' | 'resolved' | 'closed'
export type Issue = { id: string; libraryItemId: string; title: string; mediaType: string; source: string; kind: string; kindLabel: string; part: Selection; status: IssueStatus; description?: string; reporters: number; goneFromLibrary: boolean; artworkUrl?: string; link?: string; year?: number; sourceKind?: string; createdAt: string; updatedAt: string; resolvedAt?: string }
export type IssueDetail = { issue: Issue; events: { id: string; type: string; actorName: string; comment?: string; at: string }[]; reporters: { userId: string; name: string; note?: string; at: string; left: boolean }[]; youReported: boolean }
export type SearchLocal = { catalogId?: string; requestStatus?: 'requested' | 'approved' | 'denied' | 'available' | 'cancelled'; availability: 'unknown' | 'available' | 'missing' }
export type SearchResult = { mediaType: string; provider: string; providerId: string; ref: string; title: string; year?: number; subtitle?: string; artworkUrl?: string; artworkKind?: string; local?: SearchLocal }
export type SearchPage = { results: SearchResult[]; hasMore: boolean }
export type RequestPage = { items: RequestItem[]; nextCursor: string | null }
export type AdminUser = { id: string; email: string; displayName: string; role: 'superuser' | 'admin' | 'requester' | 'viewer'; builtin?: boolean; canRequest: boolean; roleFromGroups?: boolean; createdAt: string; roleChoices: AdminUser['role'][] }
export type PeopleSettings = { defaultRole: 'viewer' | 'requester' }
export type ApprovalSettings = { autoApproveTypes: string[] }
// Additive approval grants (D046). A subject is a role name or a person's user ID.
export type ApprovalGrantSubject = { subjectKind: 'role' | 'user'; subject: string; mediaTypes: string[] }
export type ApprovalGrantSettings = { revision: number; grantableRoles: AdminUser['role'][]; grants: ApprovalGrantSubject[] }
// Investigation evidence for one suggested match (ticket 13). Links and artwork are null when not stored safely.
export type MatchArtwork = { url: string; kind?: 'poster' | 'square' } | null
export type MatchEvidence = {
    suggestion: { id: string; status: string; confidence: 'title_year' | 'title_only'; reason: string; observedAt: string }
    // Null when the identifiers agree. An accept acknowledgement must echo this value.
    conflictFingerprint: string | null
    catalog: { id: string; mediaType: string; title: string; year: number; provider: string; providerId: string; externalUrl: string | null; artwork: MatchArtwork; synopsis: string | null }
    library: { id: string; title: string; year: number; platformKey: string; sourceName: string; sourceKind: string; sourceItemId: string; externalUrl: string | null; externalIds: Record<string, string>; artwork: MatchArtwork; synopsis: string | null; provenance: { firstSeenAt: string; lastSeenAt: string } }
    comparisons: { field: string; catalogValue: string; libraryValue: string; status: 'match' | 'conflict' | 'missing_catalog' | 'missing_library' }[]
    strongIdConflict: boolean
    affectedRequests: { id: string; status: string; requestedAt: string }[]
}
export type MatchSuggestion = { id: string; catalogItemId: string; catalogTitle: string; catalogYear: number; inventoryTitle: string; inventoryYear: number; mediaType: string; platformKey: string; sourceName: string; sourceItemId: string; confidence: 'title_year' | 'title_only'; reason: string; observedAt: string }

const base = '/api/v1'
export async function api<T>(path: string, init: RequestInit = {}, csrf?: string): Promise<T> {
    const headers = new Headers(init.headers)
    if (init.body) headers.set('Content-Type', 'application/json')
    if (csrf) headers.set('X-CSRF-Token', csrf)
    const response = await fetch(base + path, { ...init, headers, credentials: 'same-origin' })
    if (!response.ok) {
        throw await apiError(response)
    }
    if (response.status === 204) return undefined as T
    return response.json() as Promise<T>
}

// Errors use {error:{code,message,requestId}}; keep the code for branching and
// show the message plus request ID so a user can quote it when reporting a problem.
export class ApiError extends Error {
    constructor(message: string, readonly code = '', readonly status = 0, readonly retryAfter = 0) { super(message) }
}

async function apiError(response: Response): Promise<ApiError> {
    const body = await response.text()
    const wait = Number(response.headers.get('Retry-After'))
    const retryAfter = Number.isFinite(wait) && wait > 0 ? wait : 0
    try {
        const { error } = JSON.parse(body) as { error?: { code?: string; message?: string; requestId?: string } }
        if (error?.message) return new ApiError(error.requestId ? `${error.message} (request ${error.requestId})` : error.message, error.code, response.status, retryAfter)
    } catch { /* not the JSON envelope */ }
    return new ApiError(body.trim() || `Request failed (${response.status})`, '', response.status, retryAfter)
}

export type SecretStatus = {
    name: string; label: string; envVar: string; configured: boolean
    source: 'none' | 'environment' | 'stored' | 'stored (shadowed by environment)' | 'stored secret unreadable'
    unreadable: boolean; pendingRestart: boolean
}
export type LibraryConnection = { slug: string; name: string; url: string; urlFromEnvironment: boolean; urlEnv: string; saved: boolean; takesUsername: boolean; username: string; active: boolean; missing: string[]; credentials: { secret: string; label: string; configured: boolean; source: string; unreadable: boolean }[] }
export type ConnectionTest = { ok: boolean; code: string; message: string }
export type SecretsOverview = { enabled: boolean; secrets: SecretStatus[] }

export type JobRun = { id: string; sourceId: string; trigger: 'schedule' | 'manual'; status: 'running' | 'succeeded' | 'failed'; startedAt: string; finishedAt: string | null; error?: string }
export type OperationalStatus = {
    developmentLogsEnabled?: true
    providers: { key: string; name: string; configured: boolean; note?: string }[]
    sources: { slug: string; name: string; configured: boolean; lastRun: JobRun | null; lastSuccessAt: string | null; lastSnapshotAt: string | null; lastError: string; note?: string }[]
    recentErrors: { source: string; run: JobRun }[]
}
export type SourceRuns = { sourceId: string; name: string; runs: JobRun[] }

export type DevelopmentLogEntry = {
    seq: number; time: string; target: SetupTarget
    stage: 'check' | 'request' | 'oauth' | 'platforms'
    outcome: 'success' | 'failure' | 'skipped'
    code: 'connected' | 'connection_failed' | 'authentication_failed' | 'environment_required' | 'incomplete_settings' | 'disabled' | 'http_status' | 'network' | 'network_timeout' | 'network_dns' | 'content_type' | 'response_size' | 'malformed_response'
    httpStatus?: number; durationMs: number
}
export type DevelopmentLogs = { entries: DevelopmentLogEntry[]; capacity: number }
export type ServerLogEntry = { seq: number; time: string; level: 'DEBUG' | 'INFO' | 'WARN' | 'ERROR'; message: string; attrs: { key: string; value: string }[] }
export type ServerLogs = { entries: ServerLogEntry[]; capacity: number }

export type OIDCSettings = {
    enabled: boolean; providerName: string; issuer: string; clientId: string; scopes: string
    // Assign roles from groups: off until switched on; blank names save as their defaults.
    assignRolesFromGroups: boolean; groupsClaim: string; ownerGroup: string; adminGroup: string; userGroup: string; viewerGroup: string
}
export type AuthenticationState = {
    state: 'not_configured' | 'saved_only' | 'environment_only' | 'environment_overriding_saved' | 'environment_incomplete'
    missing: string[]; ignored: string[]; differing: string[]; saved: OIDCSettings | null; effective: OIDCSettings
    secretConfigured: boolean; secretUnreadable: boolean; canSaveSecret: boolean; readOnly: boolean
    redirectUri: string; working: boolean; problem: string
}
// canDisable is true only while another admin exists AND OIDC is working; the two flags say which is missing.
export type LocalAdministratorState = { exists: boolean; disabled: boolean; canDisable: boolean; otherAdminExists: boolean; oidcWorking: boolean }
export type CreatedLocalAdministrator = { username: string; password: string; mustChangePassword: true }

// Diagnostics tokens (D043). The value is in the creation response only.
export type DiagnosticsToken = { id: string; name: string; createdBy: string; createdAt: string; expiresAt: string; lastUsedAt: string | null; revokedAt: string | null }
export type DiagnosticsTokenList = { tokens: DiagnosticsToken[]; maxActive: number }
export type CreatedDiagnosticsToken = { value: string; token: DiagnosticsToken }
