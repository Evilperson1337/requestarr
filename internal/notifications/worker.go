package notifications

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"
)

// ErrNotConfigured is what a sender returns when it was switched off between
// the worker's Configured check and the send (an Apprise key cleared at
// runtime). The worker releases the claim instead of counting an attempt.
var ErrNotConfigured = errors.New("notifications are not configured")

type Delivery struct {
	ID, UserID, Target, Title, Body, LeaseToken string
	Attempts                                    int
}
type Outbox interface {
	ClaimGlobalApprise(context.Context, time.Duration) (Claim, error)
	CompleteGlobalApprise(context.Context, string, string, bool, time.Duration) error
	// ReleaseGlobalApprise gives a claimed event back unsent: it is pending
	// again with the attempt count it had before the claim.
	ReleaseGlobalApprise(ctx context.Context, id, token string) error
}

// RunWorker polls the durable outbox, using leases for cross-process exclusion
// and capped exponential retries. Apprise is a single operator-configured target.
// A sender that also has Configured() bool is asked before each claim, so an
// Apprise key cleared at runtime leaves events pending rather than failing them.
func RunWorker(ctx context.Context, outbox Outbox, sender interface {
	Send(context.Context, Message) error
}) error {
	ticker := time.NewTicker(time.Second)
	defer ticker.Stop()
	for {
		// A sender that is switched off (its credential was cleared at runtime)
		// leaves events pending in the outbox instead of failing and retrying them.
		if g, ok := sender.(interface{ Configured() bool }); ok && !g.Configured() {
			select {
			case <-ctx.Done():
				return ctx.Err()
			case <-ticker.C:
			}
			continue
		}
		claim, err := outbox.ClaimGlobalApprise(ctx, 30*time.Second)
		if err != nil {
			return fmt.Errorf("claim notification delivery: %w", err)
		}
		if claim.ID != "" {
			deliverCtx, cancel := context.WithTimeout(ctx, 15*time.Second)
			err = sender.Send(deliverCtx, Message{Title: claim.Title, Body: claim.Body, Rich: richFromSnapshot(claim.Rich)})
			cancel()
			if errors.Is(err, ErrNotConfigured) {
				// The sender was switched off after the claim. Nothing was sent, so
				// this is not a failed attempt: hand the event back untouched.
				if releaseErr := outbox.ReleaseGlobalApprise(ctx, claim.ID, claim.Token); releaseErr != nil {
					return fmt.Errorf("release notification delivery: %w", releaseErr)
				}
				continue
			}
			delay := retryDelay(claim.Attempts)
			if completeErr := outbox.CompleteGlobalApprise(ctx, claim.ID, claim.Token, err == nil, delay); completeErr != nil {
				return fmt.Errorf("complete notification delivery: %w", completeErr)
			}
			continue
		}
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-ticker.C:
		}
	}
}

func retryDelay(attempts int) time.Duration {
	if attempts < 0 {
		attempts = 0
	}
	if attempts > 12 {
		return time.Hour
	}
	return time.Second * time.Duration(1<<attempts)
}

// Claim is one leased outbox event. ID is empty when nothing was due. Rich is the
// stored structured snapshot, or nil for an event that only has plain text.
type Claim struct {
	ID, Title, Body, Token string
	Attempts               int
	Rich                   []byte
}

// richFromSnapshot decodes a stored snapshot. A snapshot that does not decode, or
// names an unknown event, is dropped so the event is sent as plain text.
func richFromSnapshot(raw []byte) *RichEvent {
	if len(raw) == 0 {
		return nil
	}
	var ev RichEvent
	if err := json.Unmarshal(raw, &ev); err != nil || !ev.Kind.Valid() {
		return nil
	}
	return &ev
}
