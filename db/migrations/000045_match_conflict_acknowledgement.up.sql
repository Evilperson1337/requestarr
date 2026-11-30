-- Accepting a match whose stable identifiers disagree needs an explicit acknowledgement
-- (ticket 13). The acknowledgement is audited as its own event, before the acceptance.
ALTER TABLE match_suggestion_events DROP CONSTRAINT match_suggestion_events_event_type_check;
ALTER TABLE match_suggestion_events ADD CONSTRAINT match_suggestion_events_event_type_check
    CHECK (event_type IN ('match.suggested','match.accepted','match.dismissed','match.conflict_acknowledged'));
