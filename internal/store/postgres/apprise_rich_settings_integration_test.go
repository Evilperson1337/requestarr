//go:build integration

package postgres

import (
	"context"
	"testing"
	"time"

	"github.com/evilperson1337/requestarr/internal/notifications"
)

// The rich choices round-trip through app_settings. Nothing saved reads as off
// with every event on.
func TestAppriseRichSettingsRoundTripIntegration(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	s, err := Open(ctx, testDatabaseURL(t))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	actor := integrationUser(t, ctx, s)
	t.Cleanup(func() {
		_, _ = s.pool.Exec(context.Background(), `DELETE FROM app_settings WHERE key IN ('apprise.rich_discord','apprise.disabled_events')`)
	})
	want := notifications.RichSettings{Enabled: true, DisabledEvents: []notifications.RichKind{notifications.RichIssueUpdated, notifications.RichRequestCancelled}}
	if err := s.SaveAppriseRichSettings(ctx, actor, want); err != nil {
		t.Fatal(err)
	}
	got, err := s.LoadAppriseRichSettings(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if !got.Enabled || len(got.DisabledEvents) != 2 || !got.Disabled(notifications.RichIssueUpdated) || got.Disabled(notifications.RichRequestApproved) {
		t.Fatalf("loaded = %+v, want %+v", got, want)
	}
	bad := notifications.RichSettings{DisabledEvents: []notifications.RichKind{"bogus"}}
	if err := s.SaveAppriseRichSettings(ctx, actor, bad); err == nil {
		t.Fatal("an unknown event must not be saved")
	}
}
