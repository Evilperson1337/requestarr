// Package notifications contains persistence-independent notification types
// and delivery contracts.
package notifications

import (
	"context"
	"strings"
	"time"
)

type InboxItem struct {
	ID    string `json:"id"`
	Title string `json:"title"`
	Body  string `json:"body"`
	// Link is an application path to open for this notice, when it has one.
	Link *string `json:"link"`
	// Category groups the notice for the reader's filters; see CategoryFor.
	Category string `json:"category"`
	// Artwork is the cover of the item the notice is about, when one is stored and safe to show.
	Artwork   *InboxArtwork `json:"artwork"`
	CreatedAt time.Time     `json:"createdAt"`
	ReadAt    *time.Time    `json:"readAt,omitempty"`
}

// InboxArtwork is one cover for a notice: a path into the application or a safe https address, and its shape.
type InboxArtwork struct {
	URL  string `json:"url"`
	Kind string `json:"kind"`
}

// The categories a notice can belong to (api/openapi.yaml, Notification.category).
const (
	CategoryAvailability = "availability"
	CategoryRequests     = "requests"
	CategoryIssues       = "issues"
	CategoryOther        = "other"
)

// CategoryFor names the category of a notice from its event key, which is "<event>:<id>". A request
// becoming available is availability, other request events are requests, and reports and their
// comments are issues. Anything else, such as a first sign-in, is other.
func CategoryFor(eventKey string) string {
	switch {
	case strings.HasPrefix(eventKey, "request.available:"):
		return CategoryAvailability
	case strings.HasPrefix(eventKey, "request."):
		return CategoryRequests
	case strings.HasPrefix(eventKey, "issue."):
		return CategoryIssues
	default:
		return CategoryOther
	}
}

// InboxRepository is implemented by the persistence adapter; user scoping is
// explicit in each operation to prevent cross-account access.
type InboxRepository interface {
	ListInbox(context.Context, string) ([]InboxItem, error)
	MarkInboxRead(context.Context, string, string) (bool, error)
	// CountUnreadInbox is a cheap count for one person's unread inbox entries.
	CountUnreadInbox(context.Context, string) (int, error)
	// ListUnreadInbox is the unread entries of one person, newest first, up to the same limit as ListInbox.
	ListUnreadInbox(context.Context, string) ([]InboxItem, error)
	// MarkAllInboxRead marks the unread entries of one person read that were created at or before
	// asOf (every unread entry when asOf is zero), and reports how many changed. A second call changes nothing.
	MarkAllInboxRead(context.Context, string, time.Time) (int64, error)
}
