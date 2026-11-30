DELETE FROM match_suggestion_events WHERE event_type='match.conflict_acknowledged';
ALTER TABLE match_suggestion_events DROP CONSTRAINT match_suggestion_events_event_type_check;
ALTER TABLE match_suggestion_events ADD CONSTRAINT match_suggestion_events_event_type_check
    CHECK (event_type IN ('match.suggested','match.accepted','match.dismissed'));
