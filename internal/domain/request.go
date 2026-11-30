package domain

import "time"

type RequestStatus string

const (
	RequestRequested RequestStatus = "requested"
	RequestApproved  RequestStatus = "approved"
	RequestDenied    RequestStatus = "denied"
	RequestAvailable RequestStatus = "available"
	RequestCancelled RequestStatus = "cancelled"
)

// IsOpen reports whether a Request is still awaiting availability: only open
// Requests become available or are cancelled when their last subscriber leaves.
func (s RequestStatus) IsOpen() bool { return s == RequestRequested || s == RequestApproved }

// CanTransition encodes the admin lifecycle (D016): approve/deny decide a
// requested Request; an open Request can be cancelled. Availability is
// projected from inventory (D014), never set through this path.
func CanTransition(from, to RequestStatus) bool {
	switch to {
	case RequestApproved, RequestDenied:
		return from == RequestRequested
	case RequestCancelled:
		return from.IsOpen()
	}
	return false
}

type PlatformSelection struct {
	Any          bool     `json:"any"`
	PlatformKeys []string `json:"platformKeys,omitempty"`
}

type Request struct {
	ID            string
	Version       int64
	CatalogItemID string
	Title         string
	MediaType     MediaType
	ArtworkURL    string
	ArtworkKind   ArtworkKind
	Status        RequestStatus
	// AutoApprovedBy is set only when a Request is created approved without a
	// person: "policy" for the global switches (D036), "grant" for an approval
	// grant (D046). It is not stored on the Request row; the audit event carries it.
	AutoApprovedBy string `json:"-"`
	RequestedBy    string
	// MadeOnBehalfBy is the administrator who made the request for RequestedBy;
	// empty when the requester made it themselves. MadeOnBehalfByName is the
	// display name, filled when a request is read.
	MadeOnBehalfBy         string `json:"madeOnBehalfBy,omitempty"`
	MadeOnBehalfByName     string `json:"madeOnBehalfByName,omitempty"`
	Note                   string
	Platforms              PlatformSelection
	Selection              Selection `json:"selection"`
	PlatformNames          []string
	CreatedAt              time.Time
	UpdatedAt              time.Time
	AvailableAt            *time.Time
	Availability           Availability       `json:"availability"`
	AvailabilityObservedAt *time.Time         `json:"availabilityObservedAt"`
	SubscriptionSource     SubscriptionSource `json:"subscriptionSource"`
	Subscribed             bool               `json:"subscribed"`
}

type SubscriptionSource string

const (
	SubscriptionRequester SubscriptionSource = "requester"
	SubscriptionManual    SubscriptionSource = "manual"
)

type RequestSubscription struct {
	RequestID string
	UserID    string
	Source    SubscriptionSource
	CreatedAt time.Time
}

// SatisfiedBy applies the V1 OR rule (D009): evidence of the game on any
// selected platform satisfies an explicit selection, and Any is satisfied by
// evidence on any platform at all. platformKeys are the platforms the game was
// observed on; "" means a Source that could not say which platform. Such
// evidence satisfies Any but never an explicit selection. A selection that is
// neither Any nor explicit (non-game Requests) behaves as Any. Game selections
// are checked by ValidatePlatformSelection when a Request is created, so Any
// combined with explicit keys never reaches here.
func (s PlatformSelection) SatisfiedBy(platformKeys []string) bool {
	if len(platformKeys) == 0 {
		return false
	}
	if s.Any || len(s.PlatformKeys) == 0 {
		return true
	}
	for _, observed := range platformKeys {
		if observed == "" {
			continue
		}
		for _, wanted := range s.PlatformKeys {
			if observed == wanted {
				return true
			}
		}
	}
	return false
}

// ValidatePlatformSelection encodes the V1 UX rule: Any is mutually exclusive
// with explicit selections, and an explicit selection requires at least one platform.
func ValidatePlatformSelection(s PlatformSelection) bool {
	if s.Any {
		return len(s.PlatformKeys) == 0
	}
	if len(s.PlatformKeys) == 0 {
		return false
	}
	seen := make(map[string]struct{}, len(s.PlatformKeys))
	for _, key := range s.PlatformKeys {
		if key == "" {
			return false
		}
		if _, ok := seen[key]; ok {
			return false
		}
		seen[key] = struct{}{}
	}
	return true
}
