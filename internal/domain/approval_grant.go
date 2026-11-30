package domain

import "slices"

// ApprovalGrant is one additive approval rule (D046): Requests made by the
// subject are approved on creation for Media. A subject is a role or one
// person; Viewers are never a valid subject.
type ApprovalGrant struct {
	SubjectKind GrantSubjectKind
	// Subject is the role name for a role grant, or the person's user ID.
	Subject string
	Media   MediaType
}

// GrantSubjectKind says what a grant names.
type GrantSubjectKind string

const (
	GrantByRole   GrantSubjectKind = "role"
	GrantByPerson GrantSubjectKind = "user"
)

// ApprovalGrantSet is the stored grants with the revision a save must quote.
type ApprovalGrantSet struct {
	Revision int64
	Grants   []ApprovalGrant
}

// GrantableRoles are the roles a grant may name, in the order the API lists them.
// Viewers are left out: they cannot make Requests (D041), so a grant to them would
// never apply.
var GrantableRoles = []Role{RoleRequester, RoleAdmin, RoleSuperuser}

// GrantableRole reports whether a role may be the subject of a grant.
func GrantableRole(r Role) bool {
	return slices.Contains(GrantableRoles, r)
}

// AllMediaTypes lists every media type Requestarr has, in the order the
// approval settings use.
var AllMediaTypes = []MediaType{MediaMovie, MediaTV, MediaAlbum, MediaSong, MediaGame, MediaAudiobook}
