//go:build integration

package postgres

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/evilperson1337/requestarr/internal/domain"
)

// D046: a person who becomes a Viewer loses their approval grants in the same change, so no stale
// grant blocks later saves of the set, and the removal is audited.
func TestBecomingAViewerRemovesTheirGrantsAndAuditsIt(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	s, err := Open(ctx, testDatabaseURL(t))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	actor := grantUser(t, ctx, s, "superuser")
	person := grantUser(t, ctx, s, "requester")
	defer resetGrants(s, actor)

	before, err := s.ApprovalGrants(ctx)
	if err != nil {
		t.Fatal(err)
	}
	set, err := s.SetApprovalGrants(ctx, actor, before.Revision, "trusted", []domain.ApprovalGrant{{SubjectKind: domain.GrantByPerson, Subject: person, Media: domain.MediaMovie}})
	if err != nil {
		t.Fatal(err)
	}

	if err := s.ChangeUserRole(ctx, actor, person, "viewer", time.Now().UTC()); err != nil {
		t.Fatalf("role change: %v", err)
	}
	if ok, _ := s.ApprovalGrantAllows(ctx, domain.RoleRequester, person, domain.MediaMovie); ok {
		t.Fatal("a viewer's removed grant must not approve anything")
	}
	after, err := s.ApprovalGrants(ctx)
	if err != nil {
		t.Fatal(err)
	}
	for _, g := range after.Grants {
		if g.SubjectKind == domain.GrantByPerson && g.Subject == person {
			t.Fatalf("the grant of a viewer is still in the set: %+v", after.Grants)
		}
	}
	if after.Revision != set.Revision+1 {
		t.Fatalf("revision %d after the removal, want %d", after.Revision, set.Revision+1)
	}
	// A save made from the stale revision is refused, so an open editor reloads rather than re-adding the grant.
	if _, err := s.SetApprovalGrants(ctx, actor, set.Revision, "stale", []domain.ApprovalGrant{{SubjectKind: domain.GrantByPerson, Subject: person, Media: domain.MediaMovie}}); !errors.Is(err, ErrGrantRevisionConflict) {
		t.Fatalf("stale save err = %v, want ErrGrantRevisionConflict", err)
	}
	// A fresh save of the current set goes through; the viewer is not in it.
	if _, err := s.SetApprovalGrants(ctx, actor, after.Revision, "fresh", after.Grants); err != nil {
		t.Fatalf("fresh save: %v", err)
	}
	var audited int
	if err := s.pool.QueryRow(ctx, `SELECT count(*) FROM approval_grant_audit_events WHERE revision=$1 AND reason LIKE 'grants removed%'`, after.Revision).Scan(&audited); err != nil || audited != 1 {
		t.Fatalf("removal audit rows = %d, %v; want 1", audited, err)
	}
}
