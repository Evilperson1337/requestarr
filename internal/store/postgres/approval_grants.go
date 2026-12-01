package postgres

import (
	"context"
	"errors"
	"fmt"
	"slices"

	"github.com/jackc/pgx/v5"

	"github.com/evilperson1337/requestarr/internal/domain"
)

// Errors the approval grant store returns. The app layer maps them onto the
// transport sentinels so httpapi never names this package (as for D035).
var (
	// ErrGrantRevisionConflict means the save quoted a revision that is no
	// longer current; nothing was changed.
	ErrGrantRevisionConflict = errors.New("approval grants changed since they were read")
	// ErrInvalidGrantSubject is returned for a role that cannot be granted, an
	// unknown person, or a Viewer.
	ErrInvalidGrantSubject = errors.New("grant subject cannot receive an approval grant")
)

// ApprovalGrants returns the current grant set and its revision (D046).
func (s *Store) ApprovalGrants(ctx context.Context) (domain.ApprovalGrantSet, error) {
	var out domain.ApprovalGrantSet
	if err := s.pool.QueryRow(ctx, `SELECT revision FROM approval_grant_state WHERE singleton`).Scan(&out.Revision); err != nil {
		return domain.ApprovalGrantSet{}, fmt.Errorf("read approval grant revision: %w", err)
	}
	rows, err := s.pool.Query(ctx, `SELECT grant_role, COALESCE(grant_user_id::text,''), media_type FROM approval_grants ORDER BY (grant_role IS NULL), grant_role, grant_user_id, media_type`)
	if err != nil {
		return domain.ApprovalGrantSet{}, fmt.Errorf("list approval grants: %w", err)
	}
	defer rows.Close()
	out.Grants = []domain.ApprovalGrant{}
	for rows.Next() {
		var role *string
		var g domain.ApprovalGrant
		var user string
		if err := rows.Scan(&role, &user, &g.Media); err != nil {
			return domain.ApprovalGrantSet{}, fmt.Errorf("scan approval grant: %w", err)
		}
		if role != nil {
			g.SubjectKind, g.Subject = domain.GrantByRole, *role
		} else {
			g.SubjectKind, g.Subject = domain.GrantByPerson, user
		}
		out.Grants = append(out.Grants, g)
	}
	return out, rows.Err()
}

// SetApprovalGrants replaces the whole grant set if expectedRevision is still
// current, and audits the change with the actor and reason. Duplicate grants
// are collapsed. Applies to Requests created afterwards only.
func (s *Store) SetApprovalGrants(ctx context.Context, actorID string, expectedRevision int64, reason string, grants []domain.ApprovalGrant) (domain.ApprovalGrantSet, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return domain.ApprovalGrantSet{}, fmt.Errorf("begin approval grant save: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var current int64
	if err := tx.QueryRow(ctx, `SELECT revision FROM approval_grant_state WHERE singleton FOR UPDATE`).Scan(&current); err != nil {
		return domain.ApprovalGrantSet{}, fmt.Errorf("lock approval grant revision: %w", err)
	}
	if current != expectedRevision {
		return domain.ApprovalGrantSet{}, ErrGrantRevisionConflict
	}

	seen := map[string]bool{}
	var clean []domain.ApprovalGrant
	for _, g := range grants {
		if !slices.Contains(canonicalMediaTypes, g.Media) {
			return domain.ApprovalGrantSet{}, fmt.Errorf("%w: %q", ErrInvalidMediaType, g.Media)
		}
		switch g.SubjectKind {
		case domain.GrantByRole:
			if !domain.GrantableRole(domain.Role(g.Subject)) {
				return domain.ApprovalGrantSet{}, ErrInvalidGrantSubject
			}
		case domain.GrantByPerson:
			var stored string
			err := tx.QueryRow(ctx, `SELECT role FROM users WHERE id::text=$1`, g.Subject).Scan(&stored)
			if errors.Is(err, pgx.ErrNoRows) || (err == nil && !domain.GrantableRole(domain.Role(stored))) {
				return domain.ApprovalGrantSet{}, ErrInvalidGrantSubject
			}
			if err != nil && !errors.Is(err, pgx.ErrNoRows) {
				return domain.ApprovalGrantSet{}, fmt.Errorf("load grant subject: %w", err)
			}
		default:
			return domain.ApprovalGrantSet{}, ErrInvalidGrantSubject
		}
		key := string(g.SubjectKind) + "|" + g.Subject + "|" + string(g.Media)
		if seen[key] {
			continue
		}
		seen[key] = true
		clean = append(clean, g)
	}

	if _, err := tx.Exec(ctx, `DELETE FROM approval_grants`); err != nil {
		return domain.ApprovalGrantSet{}, fmt.Errorf("clear approval grants: %w", err)
	}
	for _, g := range clean {
		if g.SubjectKind == domain.GrantByRole {
			_, err = tx.Exec(ctx, `INSERT INTO approval_grants(grant_role,media_type,created_at) VALUES($1,$2,now())`, g.Subject, g.Media)
		} else {
			_, err = tx.Exec(ctx, `INSERT INTO approval_grants(grant_user_id,media_type,created_at) VALUES($1::uuid,$2,now())`, g.Subject, g.Media)
		}
		if err != nil {
			return domain.ApprovalGrantSet{}, fmt.Errorf("store approval grant: %w", err)
		}
	}
	var next int64
	if err := tx.QueryRow(ctx, `UPDATE approval_grant_state SET revision=revision+1 WHERE singleton RETURNING revision`).Scan(&next); err != nil {
		return domain.ApprovalGrantSet{}, fmt.Errorf("advance approval grant revision: %w", err)
	}
	snapshot := make([]map[string]string, 0, len(clean))
	for _, g := range clean {
		snapshot = append(snapshot, map[string]string{"subjectKind": string(g.SubjectKind), "subject": g.Subject, "mediaType": string(g.Media)})
	}
	if _, err := tx.Exec(ctx, `INSERT INTO approval_grant_audit_events(id,actor_user_id,revision,reason,grants,created_at) VALUES($1,NULLIF($2,'')::uuid,$3,$4,$5,now())`, newUUID(), actorID, next, reason, mustJSON(snapshot)); err != nil {
		return domain.ApprovalGrantSet{}, fmt.Errorf("audit approval grants: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return domain.ApprovalGrantSet{}, fmt.Errorf("commit approval grants: %w", err)
	}
	return domain.ApprovalGrantSet{Revision: next, Grants: clean}, nil
}

// ApprovalGrantAllows reports whether a grant covers a new Request by a person
// with this role and ID for this media type (D046). The role is the
// recipient's, so on-behalf Requests follow the person the Request is for.
func (s *Store) ApprovalGrantAllows(ctx context.Context, role domain.Role, userID string, media domain.MediaType) (bool, error) {
	var ok bool
	err := s.pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM approval_grants WHERE media_type=$3 AND (grant_role=$1 OR grant_user_id::text=$2))`, string(role), userID, string(media)).Scan(&ok)
	if err != nil {
		return false, fmt.Errorf("evaluate approval grants: %w", err)
	}
	return ok, nil
}

// AutomaticTypesFor lists the media types a person's new requests start approved for: every type the
// approval policy approves, plus any type granted to their role or to them. The list is in the order of
// the media types, so it reads the same wherever it is shown.
func (s *Store) AutomaticTypesFor(ctx context.Context, role domain.Role, userID string) ([]domain.MediaType, error) {
	policy, err := s.AutoApproveTypes(ctx)
	if err != nil {
		return nil, fmt.Errorf("automatic approval policy: %w", err)
	}
	rows, err := s.pool.Query(ctx, `SELECT DISTINCT media_type FROM approval_grants WHERE grant_role=$1 OR grant_user_id::text=$2`, string(role), userID)
	if err != nil {
		return nil, fmt.Errorf("automatic approval grants: %w", err)
	}
	defer rows.Close()
	chosen := map[domain.MediaType]bool{}
	for _, m := range policy {
		chosen[m] = true
	}
	for rows.Next() {
		var media string
		if err := rows.Scan(&media); err != nil {
			return nil, fmt.Errorf("scan automatic approval grant: %w", err)
		}
		chosen[domain.MediaType(media)] = true
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	out := []domain.MediaType{}
	for _, m := range []domain.MediaType{domain.MediaMovie, domain.MediaTV, domain.MediaAlbum, domain.MediaSong, domain.MediaGame, domain.MediaAudiobook} {
		if chosen[m] {
			out = append(out, m)
		}
	}
	return out, nil
}
