package httpapi

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"

	"github.com/evilperson1337/requestarr/internal/domain"
)

// D046 over HTTP: admins read grants; only superusers change them, against the
// revision they read, with a reason, and never for a Viewer.

func TestApprovalGrantsReadIsAdminOnlyAndReturnsRevisionAndSubjects(t *testing.T) {
	b := &approvalBackend{grants: domain.ApprovalGrantSet{Revision: 3, Grants: []domain.ApprovalGrant{
		{SubjectKind: domain.GrantByRole, Subject: "requester", Media: domain.MediaMovie},
		{SubjectKind: domain.GrantByRole, Subject: "requester", Media: domain.MediaTV},
	}}}
	rec := approvalCall(t, b, "admin", http.MethodGet, "/admin/settings/approval-grants", "")
	if rec.Code != http.StatusOK {
		t.Fatalf("admin read %d: %s", rec.Code, rec.Body.String())
	}
	var got struct {
		Revision int64 `json:"revision"`
		Grants   []struct {
			SubjectKind string   `json:"subjectKind"`
			Subject     string   `json:"subject"`
			MediaTypes  []string `json:"mediaTypes"`
		} `json:"grants"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &got); err != nil {
		t.Fatal(err)
	}
	if got.Revision != 3 || len(got.Grants) != 1 || got.Grants[0].Subject != "requester" || len(got.Grants[0].MediaTypes) != 2 {
		t.Fatalf("grouped body %+v", got)
	}
	for _, role := range []string{"requester", "viewer"} {
		if rec := approvalCall(t, b, role, http.MethodGet, "/admin/settings/approval-grants", ""); rec.Code != http.StatusForbidden {
			t.Fatalf("%s read %d, want 403", role, rec.Code)
		}
	}
}

func TestApprovalGrantsWriteIsSuperuserOnly(t *testing.T) {
	b := &approvalBackend{}
	body := `{"expectedRevision":0,"reason":"trusted","grants":[]}`
	for _, role := range []string{"admin", "requester", "viewer"} {
		if rec := approvalCall(t, b, role, http.MethodPut, "/admin/settings/approval-grants", body); rec.Code != http.StatusForbidden {
			t.Fatalf("%s write %d, want 403", role, rec.Code)
		}
	}
	if rec := approvalCall(t, b, "superuser", http.MethodPut, "/admin/settings/approval-grants", body); rec.Code != http.StatusOK {
		t.Fatalf("superuser write %d: %s", rec.Code, rec.Body.String())
	}
}

func TestApprovalGrantsSaveRejectsStaleRevisionViewersUnknownPeopleAndBadInput(t *testing.T) {
	for _, tc := range []struct {
		name, body, code string
		status           int
		revision         int64
	}{
		{"stale revision", `{"expectedRevision":7,"reason":"r","grants":[]}`, "revision_conflict", http.StatusConflict, 2},
		{"viewer subject", `{"expectedRevision":0,"reason":"r","grants":[{"subjectKind":"role","subject":"viewer","mediaTypes":["movie"]}]}`, "invalid_grant_subject", http.StatusBadRequest, 0},
		{"unknown person", `{"expectedRevision":0,"reason":"r","grants":[{"subjectKind":"user","subject":"missing-person","mediaTypes":["movie"]}]}`, "invalid_grant_subject", http.StatusBadRequest, 0},
		{"unknown media type", `{"expectedRevision":0,"reason":"r","grants":[{"subjectKind":"role","subject":"requester","mediaTypes":["podcast"]}]}`, "invalid_media_type", http.StatusBadRequest, 0},
		{"empty reason", `{"expectedRevision":0,"reason":"  ","grants":[]}`, "invalid_grant", http.StatusBadRequest, 0},
		{"reason too long", `{"expectedRevision":0,"reason":"` + strings.Repeat("x", 501) + `","grants":[]}`, "invalid_grant", http.StatusBadRequest, 0},
		{"missing revision", `{"reason":"r","grants":[]}`, "invalid_grant", http.StatusBadRequest, 0},
		{"unknown field", `{"expectedRevision":0,"reason":"r","grants":[],"extra":1}`, "invalid_json", http.StatusBadRequest, 0},
	} {
		t.Run(tc.name, func(t *testing.T) {
			b := &approvalBackend{grants: domain.ApprovalGrantSet{Revision: tc.revision}}
			rec := approvalCall(t, b, "superuser", http.MethodPut, "/admin/settings/approval-grants", tc.body)
			if rec.Code != tc.status {
				t.Fatalf("status %d, want %d: %s", rec.Code, tc.status, rec.Body.String())
			}
			if tc.code != "" && !strings.Contains(rec.Body.String(), tc.code) {
				t.Fatalf("body %s, want code %s", rec.Body.String(), tc.code)
			}
			if b.grants.Revision != tc.revision {
				t.Fatalf("a refused save changed the revision to %d", b.grants.Revision)
			}
		})
	}
}

func TestApprovalGrantsSaveAdvancesTheRevisionAndRefusesAReplay(t *testing.T) {
	b := &approvalBackend{}
	body := `{"expectedRevision":0,"reason":"trusted requesters","grants":[{"subjectKind":"role","subject":"requester","mediaTypes":["movie","tv"]},{"subjectKind":"role","subject":"admin","mediaTypes":["game"]}]}`
	rec := approvalCall(t, b, "superuser", http.MethodPut, "/admin/settings/approval-grants", body)
	if rec.Code != http.StatusOK {
		t.Fatalf("status %d: %s", rec.Code, rec.Body.String())
	}
	if b.grants.Revision != 1 || len(b.grants.Grants) != 3 {
		t.Fatalf("revision %d, grants %v", b.grants.Revision, b.grants.Grants)
	}
	// A second save quoting the old revision is a conflict and changes nothing.
	if rec := approvalCall(t, b, "superuser", http.MethodPut, "/admin/settings/approval-grants", body); rec.Code != http.StatusConflict {
		t.Fatalf("replayed save %d, want 409", rec.Code)
	}
	if b.grants.Revision != 1 {
		t.Fatalf("replayed save changed the revision to %d", b.grants.Revision)
	}
}

// The reason limit counts characters, so a long Cyrillic reason within 500 characters is accepted.
func TestGrantReasonLimitCountsCharacters(t *testing.T) {
	ok := approvalCall(t, &approvalBackend{}, "superuser", http.MethodPut, "/admin/settings/approval-grants",
		`{"expectedRevision":0,"reason":"`+strings.Repeat("ж", 500)+`","grants":[]}`)
	if ok.Code != http.StatusOK {
		t.Fatalf("500 Cyrillic characters (1000 bytes) must be accepted: %d %s", ok.Code, ok.Body.String())
	}
	tooLong := approvalCall(t, &approvalBackend{}, "superuser", http.MethodPut, "/admin/settings/approval-grants",
		`{"expectedRevision":0,"reason":"`+strings.Repeat("ж", 501)+`","grants":[]}`)
	if tooLong.Code != http.StatusBadRequest {
		t.Fatalf("501 characters must be refused: %d", tooLong.Code)
	}
}

// A grant set naming many people is larger than the general 4 KiB settings limit and must still save.
func TestLargeGrantSetSaves(t *testing.T) {
	var grants []string
	for i := 0; i < 60; i++ {
		grants = append(grants, `{"subjectKind":"user","subject":"person-`+strings.Repeat("0", 3)+`-`+string(rune('a'+i%26))+strings.Repeat("x", i)+`","mediaTypes":["movie","tv","album","song","game","audiobook"]}`)
	}
	body := `{"expectedRevision":0,"reason":"many people","grants":[` + strings.Join(grants, ",") + `]}`
	if len(body) <= 4<<10 {
		t.Fatalf("fixture must exceed the general limit, is %d bytes", len(body))
	}
	if w := approvalCall(t, &approvalBackend{}, "superuser", http.MethodPut, "/admin/settings/approval-grants", body); w.Code != http.StatusOK {
		t.Fatalf("a large grant set must save: %d %s", w.Code, w.Body.String())
	}
}
