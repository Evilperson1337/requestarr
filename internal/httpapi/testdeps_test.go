package httpapi

import (
	"context"
	"errors"
	"github.com/evilperson1337/requestarr/internal/inventory"
	"github.com/evilperson1337/requestarr/internal/issues"
	"github.com/evilperson1337/requestarr/internal/sources"
	"log/slog"
	"net/http"
	"time"

	"github.com/evilperson1337/requestarr/internal/auth"
	"github.com/evilperson1337/requestarr/internal/buildinfo"
	"github.com/evilperson1337/requestarr/internal/checklist"
	"github.com/evilperson1337/requestarr/internal/devlogs"
	"github.com/evilperson1337/requestarr/internal/domain"
	"github.com/evilperson1337/requestarr/internal/jobs"
	"github.com/evilperson1337/requestarr/internal/notifications"
	"github.com/evilperson1337/requestarr/internal/opstatus"
	"github.com/evilperson1337/requestarr/internal/providers/metadata"
	"github.com/evilperson1337/requestarr/internal/requests"
	"github.com/evilperson1337/requestarr/internal/secrets"
	"github.com/evilperson1337/requestarr/internal/store/postgres"
)

// Production code takes explicit Deps. These constructors let a test hand over
// one fake "backend" that implements only the capabilities the test cares
// about; every other dependency is an absent stub that fails when used. The
// type assertions live here, in test code, and nowhere in the router.

var errAbsent = errors.New("dependency absent in this test")

type absentApprise struct{}

func (absentApprise) GetAppriseSettings(context.Context) (AppriseSettings, error) {
	return AppriseSettings{}, errAbsent
}
func (absentApprise) SaveAppriseSettings(context.Context, string, AppriseSettingsInput) (AppriseSettings, error) {
	return AppriseSettings{}, errAbsent
}

func (absentApprise) AppriseDestinations(context.Context) (AppriseDestinations, error) {
	return AppriseDestinations{}, errAbsent
}
func (absentApprise) AddAppriseDestination(context.Context, string, string, string) (AppriseDestinations, error) {
	return AppriseDestinations{}, errAbsent
}
func (absentApprise) RemoveAppriseDestination(context.Context, string, string, string) (AppriseDestinations, error) {
	return AppriseDestinations{}, errAbsent
}
func (absentApprise) SendAppriseTest(context.Context) (AppriseTestResult, error) {
	return AppriseTestResult{}, errAbsent
}

type absentRepo struct{}

func (absentRepo) CreateOrGet(context.Context, domain.Request, domain.RequestSubscription) (domain.Request, bool, error) {
	return domain.Request{}, false, errAbsent
}
func (absentRepo) MergeSelection(context.Context, string, string, domain.Selection) (domain.Request, bool, error) {
	return domain.Request{}, false, errAbsent
}
func (absentRepo) List(context.Context, string, requests.ListQuery) (requests.Page, error) {
	return requests.Page{}, errAbsent
}
func (absentRepo) AutoApproveTypes(context.Context) ([]domain.MediaType, error) {
	return nil, errAbsent
}
func (absentRepo) AwaitingApprovalCount(context.Context) (int, error) { return 0, errAbsent }
func (absentRepo) ApprovalGrantAllows(context.Context, domain.Role, string, domain.MediaType) (bool, error) {
	return false, errAbsent
}
func (absentRepo) CatalogMediaType(context.Context, string) (domain.MediaType, error) {
	return "", errAbsent
}
func (absentRepo) ValidatePlatforms(context.Context, string, domain.PlatformSelection) error {
	return errAbsent
}
func (absentRepo) CatalogPlatforms(context.Context, string) ([]domain.Platform, error) {
	return nil, errAbsent
}
func (absentRepo) Transition(context.Context, requests.TransitionInput) (domain.Request, bool, error) {
	return domain.Request{}, false, errAbsent
}
func (absentRepo) UserRole(context.Context, string) (string, bool, error) {
	return "", false, errAbsent
}
func (absentRepo) Subscribe(context.Context, string, string) (bool, error) { return false, errAbsent }
func (absentRepo) Unsubscribe(context.Context, string, string, bool) (bool, bool, error) {
	return false, false, errAbsent
}

type absentInbox struct{}

func (absentInbox) ListInbox(context.Context, string) ([]notifications.InboxItem, error) {
	return nil, errAbsent
}
func (absentInbox) MarkInboxRead(context.Context, string, string) (bool, error) {
	return false, errAbsent
}

func (absentInbox) CountUnreadInbox(context.Context, string) (int, error) { return 0, errAbsent }
func (absentInbox) ListUnreadInbox(context.Context, string) ([]notifications.InboxItem, error) {
	return nil, errAbsent
}
func (absentInbox) MarkAllInboxRead(context.Context, string, time.Time) (int64, error) {
	return 0, errAbsent
}

type absentMatchReview struct{}

func (absentMatchReview) ListMatchSuggestions(context.Context) ([]domain.MatchSuggestion, error) {
	return nil, errAbsent
}
func (absentMatchReview) ReviewMatchSuggestionWith(context.Context, string, string, string, string) error {
	return errAbsent
}
func (absentMatchReview) MatchEvidence(context.Context, string) (domain.MatchEvidence, error) {
	return domain.MatchEvidence{}, errAbsent
}

type absentJobRuns struct{}

func (absentJobRuns) RecentRunsBySource(context.Context, int) ([]jobs.SourceRuns, error) {
	return nil, errAbsent
}

type testStatus struct {
	fn func(context.Context) (opstatus.Overview, error)
}

func (s testStatus) Overview(ctx context.Context) (opstatus.Overview, error) {
	if s.fn == nil {
		return opstatus.Overview{}, errAbsent
	}
	return s.fn(ctx)
}

type testUsers struct {
	list   func(context.Context) ([]postgres.AdminUser, error)
	change func(context.Context, string, string, string, time.Time) error
}

func (u testUsers) ListAdminUsers(ctx context.Context) ([]postgres.AdminUser, error) {
	if u.list == nil {
		return nil, errAbsent
	}
	return u.list(ctx)
}
func (u testUsers) ChangeUserRole(ctx context.Context, a, b, c string, at time.Time) error {
	if u.change == nil {
		return errAbsent
	}
	return u.change(ctx, a, b, c, at)
}

type absentSyncer struct{}

func (absentSyncer) SyncNow(context.Context, string) (jobs.Run, error) { return jobs.Run{}, errAbsent }

type absentResolver struct{}

func (absentResolver) ResolveAndUpsert(context.Context, string) (domain.ResolvedItem, error) {
	return domain.ResolvedItem{}, errAbsent
}

// noSessionRepo never has a session, so every protected request is a 401.
type noSessionRepo struct{ statusAuthRepo }

func (noSessionRepo) GetSession(context.Context, []byte, time.Time) (auth.User, []byte, time.Time, error) {
	return auth.User{}, nil, time.Time{}, errors.New("no session")
}

// testDeps fills Deps from a single fake backend by capability.
func testDeps(logger *slog.Logger, info buildinfo.Info, readiness ReadinessChecker, resolver Resolver, syncer SourceSyncer, extra any, authHandlers ...*auth.Handler) Deps {
	d := Deps{Logger: logger, Build: info, Readiness: readiness, Resolver: resolver, Syncer: syncer}
	d.MoviePreview = emptyMoviePreview{}
	if len(authHandlers) > 0 && authHandlers[0] != nil {
		d.Auth = authHandlers[0]
	} else {
		d.Auth = &auth.Handler{Repo: noSessionRepo{}, Secret: "test-secret"}
	}
	if d.Resolver == nil {
		d.Resolver = absentResolver{}
	}
	if d.Syncer == nil {
		d.Syncer = absentSyncer{}
	}
	if repo, ok := readiness.(requests.Repository); ok {
		d.Requests = requests.New(repo)
	} else {
		d.Requests = requests.New(absentRepo{})
	}
	if v, ok := readiness.(notifications.InboxRepository); ok {
		d.Inbox = v
	} else {
		d.Inbox = absentInbox{}
	}
	if v, ok := readiness.(MatchReviewStore); ok {
		d.MatchReview = v
	} else {
		d.MatchReview = absentMatchReview{}
	}
	if v, ok := readiness.(JobRuns); ok {
		d.JobRuns = v
	} else {
		d.JobRuns = absentJobRuns{}
	}
	if v, ok := readiness.(interface {
		OperationalStatus(context.Context) (opstatus.Overview, error)
	}); ok {
		d.Status = testStatus{fn: v.OperationalStatus}
	} else {
		d.Status = testStatus{}
	}
	users := testUsers{}
	if v, ok := readiness.(interface {
		ListAdminUsers(context.Context) ([]postgres.AdminUser, error)
	}); ok {
		users.list = v.ListAdminUsers
	}
	if v, ok := readiness.(interface {
		ChangeUserRole(context.Context, string, string, string, time.Time) error
	}); ok {
		users.change = v.ChangeUserRole
	}
	d.Users = users
	if v, ok := readiness.(PeoplePolicy); ok {
		d.People = v
	} else {
		d.People = absentPeople{}
	}
	if v, ok := readiness.(ApprovalPolicy); ok {
		d.Approvals = v
	} else {
		d.Approvals = absentApprovals{}
	}
	if v, ok := extra.(SecretsService); ok {
		d.Secrets = v
	} else {
		d.Secrets = absentSecrets{}
	}
	if v, ok := readiness.(ChecklistService); ok {
		d.Checklist = v
	} else {
		d.Checklist = absentChecklist{}
	}
	if v, ok := readiness.(IGDBSettings); ok {
		d.IGDB = v
	} else {
		d.IGDB = absentChecklist{}
	}
	if v, ok := readiness.(AppriseSettingsService); ok {
		d.Apprise = v
	} else {
		d.Apprise = absentApprise{}
	}
	if v, ok := readiness.(IssueService); ok {
		d.Issues = v
	} else {
		d.Issues = absentIssues{}
	}
	if v, ok := readiness.(SearchService); ok {
		d.Search = v
	} else {
		d.Search = absentSearch{}
	}
	if v, ok := readiness.(LibraryReader); ok {
		d.Library = v
	} else {
		d.Library = absentLibrary{}
	}
	if v, ok := readiness.(AccountPreferences); ok {
		d.Preferences = v
	} else {
		d.Preferences = absentPreferences{}
	}
	if v, ok := readiness.(ConnectionsService); ok {
		d.Connections = v
	} else {
		d.Connections = absentConnections{}
	}
	if v, ok := readiness.(DevelopmentLogsSource); ok {
		d.DevelopmentLogs = v.DevelopmentLogs()
	}
	d.Authentication = authenticationFake{}
	d.LocalAdmin = matrixLocalManagement{}
	if b, ok := readiness.(*matrixBackend); ok {
		d.Authentication = matrixAuthentication{b}
		d.LocalAdmin = matrixLocalManagement{b}
	}
	return d
}

type emptyMoviePreview struct{}

func (emptyMoviePreview) MoviePreview(context.Context, string, string) (domain.MoviePreview, error) {
	return domain.MoviePreview{Availability: domain.AvailabilityUnknown}, nil
}

// DevelopmentLogsSource lets a fake backend supply the development recorder.
type DevelopmentLogsSource interface{ DevelopmentLogs() *devlogs.Recorder }

func mustRouter(d Deps) http.Handler {
	handler, _, err := buildRouter(d)
	if err != nil {
		panic(err)
	}
	return handler
}

func New(logger *slog.Logger, info buildinfo.Info, readiness ReadinessChecker, authHandlers ...*auth.Handler) http.Handler {
	return mustRouter(testDeps(logger, info, readiness, nil, nil, nil, authHandlers...))
}

func NewWithMetadata(logger *slog.Logger, info buildinfo.Info, readiness ReadinessChecker, resolver Resolver, authHandlers ...*auth.Handler) http.Handler {
	return mustRouter(testDeps(logger, info, readiness, resolver, nil, nil, authHandlers...))
}

func NewWithSync(logger *slog.Logger, info buildinfo.Info, readiness ReadinessChecker, resolver Resolver, syncer SourceSyncer, authHandlers ...*auth.Handler) http.Handler {
	return mustRouter(testDeps(logger, info, readiness, resolver, syncer, nil, authHandlers...))
}

func NewWithBackend(logger *slog.Logger, info buildinfo.Info, readiness ReadinessChecker, resolver Resolver, syncer SourceSyncer, extra any, authHandlers ...*auth.Handler) http.Handler {
	return mustRouter(testDeps(logger, info, readiness, resolver, syncer, extra, authHandlers...))
}

// newRouter returns the handler and its route table for the policy tests.
func newRouter(logger *slog.Logger, info buildinfo.Info, readiness ReadinessChecker, resolver Resolver, syncer SourceSyncer, extra any, authHandlers ...*auth.Handler) (http.Handler, *routeTable) {
	h, rt, err := buildRouter(testDeps(logger, info, readiness, resolver, syncer, extra, authHandlers...))
	if err != nil {
		panic(err)
	}
	return h, rt
}

type absentChecklist struct{}

func (absentChecklist) Get(context.Context) (checklist.Result, error) {
	return checklist.Result{}, errAbsent
}
func (absentChecklist) Dismiss(context.Context) error { return errAbsent }
func (absentChecklist) IGDBClientID(context.Context) (string, bool, error) {
	return "", false, errAbsent
}
func (absentChecklist) SetIGDBClientID(context.Context, string) error { return errAbsent }

type absentSecrets struct{}

func (absentSecrets) Status(context.Context) ([]secrets.Status, bool, error) {
	return nil, false, errAbsent
}
func (absentSecrets) Set(context.Context, string, secrets.Name, string) error { return errAbsent }
func (absentSecrets) Clear(context.Context, string, secrets.Name) error       { return errAbsent }

type absentConnections struct{}

func (absentConnections) ListConnections(context.Context) ([]Connection, error) {
	return nil, errAbsent
}
func (absentConnections) SaveConnection(context.Context, string, sources.Connection, map[secrets.Name]string) (Connection, error) {
	return Connection{}, errAbsent
}
func (absentConnections) RemoveConnection(context.Context, string) (Connection, error) {
	return Connection{}, errAbsent
}
func (absentConnections) TestConnection(context.Context, string) (ConnectionTest, error) {
	return ConnectionTest{}, errAbsent
}

type absentSearch struct{}

func (absentSearch) Types() []string { return nil }
func (absentSearch) Search(context.Context, string, string, int, metadata.SearchOptions) (domain.SearchPage, error) {
	return domain.SearchPage{}, errAbsent
}

type absentLibrary struct{}

func (absentLibrary) RecentlyAdded(context.Context, int, []domain.MediaType) ([]domain.RecentLibraryItem, error) {
	return nil, errAbsent
}
func (absentLibrary) Artwork(context.Context, string) (inventory.Artwork, error) {
	return inventory.Artwork{}, errAbsent
}

func (absentLibrary) Browse(context.Context, domain.LibraryQuery) (domain.LibraryPage, error) {
	return domain.LibraryPage{}, errAbsent
}
func (absentLibrary) Item(context.Context, string) (domain.LibraryItem, error) {
	return domain.LibraryItem{}, errAbsent
}

type absentIssues struct{}

func (absentIssues) ReportIssue(context.Context, issues.ReportInput) (issues.ReportResult, error) {
	return issues.ReportResult{}, errAbsent
}
func (absentIssues) ListIssues(context.Context, issues.Actor, domain.IssueQuery) (domain.IssuePage, error) {
	return domain.IssuePage{}, errAbsent
}
func (absentIssues) IssueDetail(context.Context, issues.Actor, string) (domain.IssueDetail, error) {
	return domain.IssueDetail{}, errAbsent
}
func (absentIssues) CommentOnIssue(context.Context, issues.Actor, string, string) error {
	return errAbsent
}
func (absentIssues) TransitionIssue(context.Context, issues.Actor, string, domain.IssueStatus, string) (domain.Issue, error) {
	return domain.Issue{}, errAbsent
}
func (absentIssues) LeaveIssue(context.Context, issues.Actor, string) error    { return errAbsent }
func (absentIssues) OpenIssueCount(context.Context, issues.Actor) (int, error) { return 0, errAbsent }

type absentApprovals struct{}

func (absentApprovals) AutoApproveTypes(context.Context) ([]domain.MediaType, error) {
	return nil, errAbsent
}
func (absentApprovals) SetAutoApproveTypes(context.Context, []domain.MediaType) error {
	return errAbsent
}
func (absentApprovals) ApprovalGrants(context.Context) (domain.ApprovalGrantSet, error) {
	return domain.ApprovalGrantSet{}, errAbsent
}
func (absentApprovals) SetApprovalGrants(context.Context, string, int64, string, []domain.ApprovalGrant) (domain.ApprovalGrantSet, error) {
	return domain.ApprovalGrantSet{}, errAbsent
}

type absentPeople struct{}

func (absentPeople) DefaultFirstSignInRole(context.Context) (domain.Role, error) {
	return "", errAbsent
}
func (absentPeople) SetDefaultFirstSignInRole(context.Context, domain.Role) error { return errAbsent }

type absentPreferences struct{}

func (absentPreferences) LibraryShelves(context.Context, string) ([]domain.MediaType, error) {
	return nil, errAbsent
}
func (absentPreferences) SetLibraryShelves(context.Context, string, []domain.MediaType) ([]domain.MediaType, error) {
	return nil, errAbsent
}
