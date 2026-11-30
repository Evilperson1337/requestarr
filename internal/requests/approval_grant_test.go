package requests

import (
	"context"
	"errors"
	"testing"

	"github.com/evilperson1337/requestarr/internal/domain"
)

// D046: a grant approves a new Request by the recipient's role or person.

func TestGrantApprovesRequesterRequestAndRecordsGrantReason(t *testing.T) {
	repo := &fakeRepository{created: true, mediaType: domain.MediaMovie, grantAllow: true}
	got, err := New(repo).Create(context.Background(), CreateInput{Actor: Actor{ID: "user", Role: "requester"}, CatalogID: "item", Platforms: domain.PlatformSelection{Any: true}})
	if err != nil {
		t.Fatal(err)
	}
	if got.Request.Status != domain.RequestApproved || repo.request.AutoApprovedBy != "grant" {
		t.Fatalf("status %q, reason %q, want approved by grant", got.Request.Status, repo.request.AutoApprovedBy)
	}
	if len(repo.grantQueries) != 1 || repo.grantQueries[0] != "requester|user|movie" {
		t.Fatalf("grant queries %v, want the requester's role, ID and media type", repo.grantQueries)
	}
}

func TestNoGrantLeavesRequestWaiting(t *testing.T) {
	repo := &fakeRepository{created: true, mediaType: domain.MediaMovie}
	if _, err := New(repo).Create(context.Background(), CreateInput{Actor: Actor{ID: "user", Role: "requester"}, CatalogID: "item"}); err != nil {
		t.Fatal(err)
	}
	if repo.request.Status != domain.RequestRequested || repo.request.AutoApprovedBy != "" {
		t.Fatalf("status %q, reason %q, want requested without a reason", repo.request.Status, repo.request.AutoApprovedBy)
	}
}

func TestGlobalPolicyTakesPrecedenceOverGrants(t *testing.T) {
	repo := &fakeRepository{created: true, mediaType: domain.MediaMovie, autoTypes: []domain.MediaType{domain.MediaMovie}, grantAllow: true}
	if _, err := New(repo).Create(context.Background(), CreateInput{Actor: Actor{ID: "user", Role: "requester"}, CatalogID: "item"}); err != nil {
		t.Fatal(err)
	}
	if repo.request.AutoApprovedBy != "policy" {
		t.Fatalf("reason %q, want policy", repo.request.AutoApprovedBy)
	}
	if len(repo.grantQueries) != 0 {
		t.Fatalf("grants were read although the policy already approved: %v", repo.grantQueries)
	}
}

func TestGrantReadFailureFailsClosed(t *testing.T) {
	repo := &fakeRepository{created: true, mediaType: domain.MediaMovie, grantAllow: true, grantErr: errors.New("db down")}
	if _, err := New(repo).Create(context.Background(), CreateInput{Actor: Actor{ID: "user", Role: "requester"}, CatalogID: "item"}); err != nil {
		t.Fatal(err)
	}
	if repo.request.Status != domain.RequestRequested {
		t.Fatalf("status %q, want requested when grants cannot be read", repo.request.Status)
	}
}

func TestOnBehalfGrantUsesTheRecipientNotTheActor(t *testing.T) {
	repo := &fakeRepository{created: true, mediaType: domain.MediaMovie, grantAllow: true, userRoles: map[string]string{"person": "requester"}}
	if _, err := New(repo).Create(context.Background(), CreateInput{Actor: Actor{ID: "admin", Role: "admin"}, CatalogID: "item", OnBehalfOf: "person"}); err != nil {
		t.Fatal(err)
	}
	if repo.request.Status != domain.RequestApproved {
		t.Fatalf("status %q, want approved for the recipient's grant", repo.request.Status)
	}
	if len(repo.grantQueries) != 1 || repo.grantQueries[0] != "requester|person|movie" {
		t.Fatalf("grant queries %v, want the recipient's role and ID", repo.grantQueries)
	}
}
