-- Structured event snapshot for rich Apprise delivery. Rows written before this
-- migration, and rows for events with no rich form, keep NULL and send as plain text.
ALTER TABLE notification_outbox
    ADD COLUMN event_kind TEXT CHECK (event_kind IS NULL OR length(event_kind) BETWEEN 1 AND 64),
    ADD COLUMN rich JSONB CHECK (rich IS NULL OR jsonb_typeof(rich) = 'object');
