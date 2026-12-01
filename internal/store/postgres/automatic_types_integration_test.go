//go:build integration

package postgres

import (
	"reflect"
	"testing"

	"github.com/evilperson1337/requestarr/internal/domain"
)

// A person's automatic types are the policy's types plus what is granted to their role or to them.
func TestAutomaticTypesCombinePolicyAndGrants(t *testing.T) {
	ctx, s, _ := integrationStore(t)
	actor := grantUser(t, ctx, s, "superuser")
	withGrant := grantUser(t, ctx, s, "requester")
	withoutGrant := grantUser(t, ctx, s, "requester")
	defer resetGrants(s, actor)
	prior, err := s.AutoApproveTypes(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = s.SetAutoApproveTypes(ctx, prior) }()
	if err := s.SetAutoApproveTypes(ctx, []domain.MediaType{domain.MediaSong}); err != nil {
		t.Fatal(err)
	}
	start, err := s.ApprovalGrants(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.SetApprovalGrants(ctx, actor, start.Revision, "role and person", []domain.ApprovalGrant{
		{SubjectKind: domain.GrantByRole, Subject: "requester", Media: domain.MediaMovie},
		{SubjectKind: domain.GrantByPerson, Subject: withGrant, Media: domain.MediaAudiobook},
	}); err != nil {
		t.Fatal(err)
	}

	got, err := s.AutomaticTypesFor(ctx, domain.RoleRequester, withGrant)
	if err != nil {
		t.Fatal(err)
	}
	if want := []domain.MediaType{domain.MediaMovie, domain.MediaSong, domain.MediaAudiobook}; !reflect.DeepEqual(got, want) {
		t.Fatalf("with a person grant: %v, want %v", got, want)
	}
	got, err = s.AutomaticTypesFor(ctx, domain.RoleRequester, withoutGrant)
	if err != nil {
		t.Fatal(err)
	}
	if want := []domain.MediaType{domain.MediaMovie, domain.MediaSong}; !reflect.DeepEqual(got, want) {
		t.Fatalf("with only the role grant and the policy: %v, want %v", got, want)
	}
}
