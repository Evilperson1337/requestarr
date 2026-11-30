-- Approval grants (D046): additive rules that approve a new Request when its
-- creator's role, or that one person, has a grant for its media type. They add
-- to the global auto-approve switches (D036). A grant never targets a Viewer,
-- and a change never touches an existing Request.
CREATE TABLE approval_grants (
    grant_role TEXT CHECK (grant_role IN ('admin','superuser','requester')),
    grant_user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    media_type TEXT NOT NULL CHECK (media_type IN ('movie','tv','album','song','game','audiobook')),
    created_at TIMESTAMPTZ NOT NULL,
    CHECK ((grant_role IS NULL) <> (grant_user_id IS NULL))
);
CREATE UNIQUE INDEX approval_grants_role_media_idx ON approval_grants (grant_role, media_type) WHERE grant_role IS NOT NULL;
CREATE UNIQUE INDEX approval_grants_user_media_idx ON approval_grants (grant_user_id, media_type) WHERE grant_user_id IS NOT NULL;

-- The grant set is replaced as a whole. The revision lets a save against a
-- stale copy fail with a conflict instead of overwriting another change.
CREATE TABLE approval_grant_state (
    singleton BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (singleton),
    revision BIGINT NOT NULL DEFAULT 0 CHECK (revision >= 0)
);
INSERT INTO approval_grant_state (singleton, revision) VALUES (TRUE, 0);

-- Each change is audited with its actor, reason and the set it saved. The
-- reason is required and no secret or provider data is stored here.
CREATE TABLE approval_grant_audit_events (
    id UUID PRIMARY KEY,
    actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    revision BIGINT NOT NULL CHECK (revision > 0),
    reason TEXT NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 500),
    grants JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL
);
