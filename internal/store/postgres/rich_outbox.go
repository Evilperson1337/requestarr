package postgres

import (
	"context"
	"encoding/json"
	"fmt"

	"github.com/jackc/pgx/v5"

	"github.com/evilperson1337/requestarr/internal/domain"
	"github.com/evilperson1337/requestarr/internal/notifications"
)

// enqueueRichGlobalEvent is enqueueGlobalAppriseEvent plus the structured
// snapshot the Discord timeline needs. The plain title and body are still
// written, so a plain-text route keeps working unchanged.
func enqueueRichGlobalEvent(ctx context.Context, tx pgx.Tx, eventKey, title, body string, rich notifications.RichEvent) error {
	if !rich.Kind.Valid() {
		return fmt.Errorf("invalid notification event kind")
	}
	raw, err := json.Marshal(rich)
	if err != nil {
		return fmt.Errorf("encode notification snapshot: %w", err)
	}
	_, err = tx.Exec(ctx, `INSERT INTO notification_outbox(event_key,title,body,event_kind,rich) VALUES($1,$2,$3,$4,$5) ON CONFLICT(event_key) DO NOTHING`, eventKey, title, body, string(rich.Kind), raw)
	if err != nil {
		return fmt.Errorf("enqueue Apprise event: %w", err)
	}
	return nil
}

// richKindForTransition maps the lifecycle status a person set to its timeline
// event. Statuses with no approved form return an empty kind, which the
// enqueue rejects; CanTransition allows only the three handled here.
func richKindForTransition(to domain.RequestStatus) notifications.RichKind {
	switch to {
	case domain.RequestApproved:
		return notifications.RichRequestApproved
	case domain.RequestDenied:
		return notifications.RichRequestDeclined
	case domain.RequestCancelled:
		return notifications.RichRequestCancelled
	}
	return ""
}

// requestRichEvent snapshots a Request at the moment of the event. Actor is the
// person who acted, or empty for an automatic approval.
func requestRichEvent(ctx context.Context, tx pgx.Tx, requestID string, kind notifications.RichKind, actorID string) (notifications.RichEvent, error) {
	var (
		title, artworkURL, externalURL, requester, approver string
		year                                                *int
		mediaType                                           string
		metadataRaw, selectionRaw                           []byte
	)
	err := tx.QueryRow(ctx, `SELECT c.title,c.year,c.media_type,COALESCE(c.artwork_url,''),COALESCE(c.external_url,''),c.metadata,r.selection,COALESCE(u.display_name,''),COALESCE(a.display_name,'')
		FROM requests r JOIN catalog_items c ON c.id=r.catalog_item_id LEFT JOIN users u ON u.id=r.requested_by LEFT JOIN users a ON a.id=r.reviewed_by WHERE r.id=$1`, requestID).
		Scan(&title, &year, &mediaType, &artworkURL, &externalURL, &metadataRaw, &selectionRaw, &requester, &approver)
	if err != nil {
		return notifications.RichEvent{}, fmt.Errorf("read request for notification: %w", err)
	}
	var metadata map[string]any
	if len(metadataRaw) > 0 {
		if err := json.Unmarshal(metadataRaw, &metadata); err != nil {
			return notifications.RichEvent{}, fmt.Errorf("read catalog metadata: %w", err)
		}
	}
	var selection domain.Selection
	if len(selectionRaw) > 0 {
		if err := json.Unmarshal(selectionRaw, &selection); err != nil {
			return notifications.RichEvent{}, fmt.Errorf("read request selection: %w", err)
		}
	}
	ev := notifications.RichEvent{
		Kind:        kind,
		Title:       title,
		MediaType:   mediaType,
		Synopsis:    synopsisFromMetadata(metadata),
		PosterURL:   artworkURL,
		ExternalURL: externalURL,
		RequestID:   requestID,
		Requester:   requester,
		Approver:    approver,
		Seasons:     selection.Seasons,
	}
	if year != nil {
		ev.Year = *year
	}
	if actorID != "" {
		if err := tx.QueryRow(ctx, `SELECT COALESCE(display_name,'') FROM users WHERE id=$1`, actorID).Scan(&ev.Actor); err != nil {
			return notifications.RichEvent{}, fmt.Errorf("read notification actor: %w", err)
		}
	}
	return ev, nil
}

// synopsisFromMetadata returns the stored description. Providers store it under
// different keys, and TMDB nests it under movie or tv. Missing data is empty.
func synopsisFromMetadata(meta map[string]any) string {
	for _, key := range []string{"overview", "summary", "synopsis"} {
		if s, ok := meta[key].(string); ok && s != "" {
			return s
		}
	}
	for _, nest := range []string{"movie", "tv"} {
		if inner, ok := meta[nest].(map[string]any); ok {
			if s, ok := inner["overview"].(string); ok && s != "" {
				return s
			}
		}
	}
	return ""
}

// issueRichKind maps an issue event to its timeline form. The second result is
// false for events the Apprise route does not hear about, such as a comment.
func issueRichKind(eventType string) (notifications.RichKind, bool) {
	switch eventType {
	case "reported":
		return notifications.RichIssueReported, true
	case "in_progress", "closed":
		return notifications.RichIssueUpdated, true
	case "resolved":
		return notifications.RichIssueResolved, true
	case "reopened":
		return notifications.RichIssueReopened, true
	}
	return "", false
}

// issueRichEvent snapshots an issue event. It carries the item title and the
// acting person only. It deliberately omits the library source name and the
// comment text, since the shared channel should not show either.
func issueRichEvent(ctx context.Context, tx pgx.Tx, issueID, eventType, actorID string) (notifications.RichEvent, error) {
	kind, ok := issueRichKind(eventType)
	if !ok {
		return notifications.RichEvent{}, fmt.Errorf("issue event %q has no timeline form", eventType)
	}
	ev := notifications.RichEvent{Kind: kind}
	if err := tx.QueryRow(ctx, `SELECT i.title FROM issues iss JOIN inventory_items i ON i.id=iss.inventory_item_id WHERE iss.id=$1`, issueID).Scan(&ev.Title); err != nil {
		return notifications.RichEvent{}, fmt.Errorf("read issue for notification: %w", err)
	}
	if err := tx.QueryRow(ctx, `SELECT COALESCE(display_name,'') FROM users WHERE id=$1`, actorID).Scan(&ev.Actor); err != nil {
		return notifications.RichEvent{}, fmt.Errorf("read notification actor: %w", err)
	}
	return ev, nil
}
