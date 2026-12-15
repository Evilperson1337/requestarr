package notifications

import "fmt"

// RichKind names one of the fourteen approved Discord timeline events. Each value
// matches an "event" in references/requestarr-notification-handoff/event-catalog.json.
type RichKind string

const (
	RichRequestCreated      RichKind = "request_created"
	RichRequestAutoApproved RichKind = "request_auto_approved"
	RichRequestApproved     RichKind = "request_approved"
	RichRequestProcessing   RichKind = "request_processing"
	RichRequestPartial      RichKind = "request_partial"
	RichRequestAvailable    RichKind = "request_available"
	RichRequestDeclined     RichKind = "request_declined"
	RichRequestFailed       RichKind = "request_failed"
	RichRequestCancelled    RichKind = "request_cancelled"
	RichIssueReported       RichKind = "issue_reported"
	RichIssueUpdated        RichKind = "issue_updated"
	RichIssueResolved       RichKind = "issue_resolved"
	RichIssueReopened       RichKind = "issue_reopened"
	RichTest                RichKind = "test"
)

// Valid reports whether k is one of the approved events.
func (k RichKind) Valid() bool {
	switch k {
	case RichRequestCreated, RichRequestAutoApproved, RichRequestApproved, RichRequestProcessing,
		RichRequestPartial, RichRequestAvailable, RichRequestDeclined, RichRequestFailed,
		RichRequestCancelled, RichIssueReported, RichIssueUpdated, RichIssueResolved,
		RichIssueReopened, RichTest:
		return true
	}
	return false
}

// RichEvent is the snapshot taken when an event happens. Optional fields are
// empty when the data is absent; nothing is invented. Actor is empty for an
// automatic approval. RequestID is empty for issue events.
type RichEvent struct {
	Kind      RichKind `json:"kind"`
	Title     string   `json:"title"`
	Year      int      `json:"year,omitempty"`
	MediaType string   `json:"mediaType,omitempty"`
	Synopsis  string   `json:"synopsis,omitempty"`
	PosterURL string   `json:"posterUrl,omitempty"`
	// ExternalURL is the catalog provider page (TMDB, IGDB and so on).
	ExternalURL string `json:"externalUrl,omitempty"`
	RequestID   string `json:"requestId,omitempty"`
	Requester   string `json:"requester,omitempty"`
	Actor       string `json:"actor,omitempty"`
	// Approver is the person who last reviewed the request. Empty when no one did.
	Approver string `json:"approver,omitempty"`
	// Seasons are the requested season numbers, for TV requests; empty means
	// no season breakdown is shown.
	Seasons []int `json:"seasons,omitempty"`
}

// RichSettings are the saved choices for Discord timeline messages. Enabled turns
// rich delivery on where the Apprise server has the templates. DisabledEvents
// lists events that should not reach the Apprise route at all.
type RichSettings struct {
	Enabled        bool       `json:"enabled"`
	DisabledEvents []RichKind `json:"disabledEvents"`
}

// Validate refuses unknown events, the connection test, and repeats.
func (s RichSettings) Validate() error {
	seen := map[RichKind]bool{}
	for _, k := range s.DisabledEvents {
		if !k.Valid() || k == RichTest {
			return fmt.Errorf("unknown notification event %q", k)
		}
		if seen[k] {
			return fmt.Errorf("duplicate notification event %q", k)
		}
		seen[k] = true
	}
	return nil
}

// Disabled reports whether an event is switched off.
func (s RichSettings) Disabled(k RichKind) bool {
	for _, d := range s.DisabledEvents {
		if d == k {
			return true
		}
	}
	return false
}
