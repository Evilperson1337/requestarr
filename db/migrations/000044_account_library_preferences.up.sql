-- Per-account Library preferences (ticket 05). The stored order is the person's
-- own choice of shelves; the shelves shown are derived from it and the enabled
-- libraries at read time, so a shelf that is disabled and re-enabled keeps its place.
CREATE TABLE account_library_preferences (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    shelf_order JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(shelf_order) = 'array'),
    updated_at TIMESTAMPTZ NOT NULL
);
