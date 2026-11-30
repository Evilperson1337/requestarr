//go:build integration

package postgres

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/evilperson1337/requestarr/internal/domain"
)

// D046 in PostgreSQL: the revision lock, the Viewer refusal, the audit row and
// the evaluation query that approval uses at creation.

func grantUser(t *testing.T, ctx context.Context, s *Store, role string) string {
	t.Helper()
	id := newUUID()
	if _, err := s.pool.Exec(ctx, `INSERT INTO users(id,oidc_subject,display_name,role,created_at,updated_at) VALUES($1,$2,'Grant',$3,now(),now())`, id, "grant:"+id, role); err != nil {
		t.Fatal(err)
	}
	return id
}

func TestApprovalGrantsReplaceWithRevisionAndAudit(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	s, err := Open(ctx, testDatabaseURL(t))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	actor := grantUser(t, ctx, s, "superuser")
	person := grantUser(t, ctx, s, "requester")
	viewer := grantUser(t, ctx, s, "viewer")
	defer resetGrants(s, actor)

	start, err := s.ApprovalGrants(ctx)
	if err != nil {
		t.Fatal(err)
	}
	set, err := s.SetApprovalGrants(ctx, actor, start.Revision, "trusted requesters", []domain.ApprovalGrant{
		{SubjectKind: domain.GrantByRole, Subject: "requester", Media: domain.MediaMovie},
		{SubjectKind: domain.GrantByRole, Subject: "requester", Media: domain.MediaMovie},
		{SubjectKind: domain.GrantByPerson, Subject: person, Media: domain.MediaAudiobook},
	})
	if err != nil {
		t.Fatal(err)
	}
	if set.Revision != start.Revision+1 || len(set.Grants) != 2 {
		t.Fatalf("saved revision %d with %d grants; want %d with 2 (duplicates collapsed)", set.Revision, len(set.Grants), start.Revision+1)
	}

	if _, err := s.SetApprovalGrants(ctx, actor, start.Revision, "stale", nil); !errors.Is(err, ErrGrantRevisionConflict) {
		t.Fatalf("stale save err = %v, want ErrGrantRevisionConflict", err)
	}
	if _, err := s.SetApprovalGrants(ctx, actor, set.Revision, "viewer", []domain.ApprovalGrant{{SubjectKind: domain.GrantByPerson, Subject: viewer, Media: domain.MediaMovie}}); !errors.Is(err, ErrInvalidGrantSubject) {
		t.Fatalf("viewer grant err = %v, want ErrInvalidGrantSubject", err)
	}
	if _, err := s.SetApprovalGrants(ctx, actor, set.Revision, "role", []domain.ApprovalGrant{{SubjectKind: domain.GrantByRole, Subject: "viewer", Media: domain.MediaMovie}}); !errors.Is(err, ErrInvalidGrantSubject) {
		t.Fatalf("viewer role err = %v, want ErrInvalidGrantSubject", err)
	}
	if _, err := s.SetApprovalGrants(ctx, actor, set.Revision, "missing", []domain.ApprovalGrant{{SubjectKind: domain.GrantByPerson, Subject: newUUID(), Media: domain.MediaMovie}}); !errors.Is(err, ErrInvalidGrantSubject) {
		t.Fatalf("unknown person err = %v, want ErrInvalidGrantSubject", err)
	}
	if got, _ := s.ApprovalGrants(ctx); got.Revision != set.Revision || len(got.Grants) != 2 {
		t.Fatalf("refused saves changed the set: revision %d, %d grants", got.Revision, len(got.Grants))
	}

	var audits int
	if err := s.pool.QueryRow(ctx, `SELECT count(*) FROM approval_grant_audit_events WHERE actor_user_id=$1 AND reason='trusted requesters' AND revision=$2`, actor, set.Revision).Scan(&audits); err != nil {
		t.Fatal(err)
	}
	if audits != 1 {
		t.Fatalf("audit rows for the change = %d, want 1", audits)
	}
}

func TestApprovalGrantAllowsMatchesRoleOrPersonAndMediaOnly(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	s, err := Open(ctx, testDatabaseURL(t))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	actor := grantUser(t, ctx, s, "superuser")
	person := grantUser(t, ctx, s, "requester")
	other := grantUser(t, ctx, s, "requester")
	start, _ := s.ApprovalGrants(ctx)
	defer resetGrants(s, actor)
	if _, err := s.SetApprovalGrants(ctx, actor, start.Revision, "scoped", []domain.ApprovalGrant{
		{SubjectKind: domain.GrantByRole, Subject: "requester", Media: domain.MediaMovie},
		{SubjectKind: domain.GrantByPerson, Subject: person, Media: domain.MediaGame},
	}); err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		name  string
		role  domain.Role
		user  string
		media domain.MediaType
		want  bool
	}{
		{"role grant covers its media", domain.RoleRequester, other, domain.MediaMovie, true},
		{"role grant does not cover another media type", domain.RoleRequester, other, domain.MediaTV, false},
		{"role grant does not cover another role", domain.RoleAdmin, other, domain.MediaMovie, false},
		{"person grant covers that person", domain.RoleRequester, person, domain.MediaGame, true},
		{"person grant is not shared by role", domain.RoleRequester, other, domain.MediaGame, false},
	} {
		got, err := s.ApprovalGrantAllows(ctx, tc.role, tc.user, tc.media)
		if err != nil || got != tc.want {
			t.Errorf("%s: allowed=%v err=%v, want %v", tc.name, got, err, tc.want)
		}
	}

	// Revocation: once the grants are saved without the role, the next evaluation
	// no longer approves that role's Requests.
	now, _ := s.ApprovalGrants(ctx)
	if _, err := s.SetApprovalGrants(ctx, actor, now.Revision, "revoke", nil); err != nil {
		t.Fatal(err)
	}
	if got, err := s.ApprovalGrantAllows(ctx, domain.RoleRequester, other, domain.MediaMovie); err != nil || got {
		t.Fatalf("after revocation allowed=%v err=%v, want false", got, err)
	}
}

// resetGrants clears the grant set so later tests see no grants. It is deferred
// after the pool is opened, so it runs before the pool closes.
func resetGrants(s *Store, actor string) {
	set, err := s.ApprovalGrants(context.Background())
	if err != nil {
		return
	}
	_, _ = s.SetApprovalGrants(context.Background(), actor, set.Revision, "test cleanup", nil)
}
