package app

import (
	"context"
	"errors"
	"testing"

	"github.com/evilperson1337/requestarr/internal/config"
	"github.com/evilperson1337/requestarr/internal/httpapi"
	"github.com/evilperson1337/requestarr/internal/notifications"
)

// richStore keeps the rich choices in memory so the save rules can be read back.
type richStore struct {
	fakeAppriseSettingsStore
	saved    notifications.RichSettings
	savedAny bool
}

func (s *richStore) LoadAppriseRichSettings(context.Context) (notifications.RichSettings, error) {
	return s.saved, nil
}

func (s *richStore) SaveAppriseRichSettings(_ context.Context, _ string, rs notifications.RichSettings) error {
	s.saved, s.savedAny = rs, true
	return nil
}

func TestRichEnablingNeedsTheTemplatesMounted(t *testing.T) {
	store := &richStore{}
	svc := appriseSettingsService{store: store, env: config.Config{}}
	on := true
	err := svc.saveRich(context.Background(), "actor", httpapi.AppriseSettingsInput{RichEnabled: &on})
	if !errors.Is(err, httpapi.ErrInvalidAppriseSettings) || store.savedAny {
		t.Fatalf("enabling without templates: err=%v saved=%v", err, store.savedAny)
	}
}

func TestRichSettingsRefuseUnknownAndDuplicateEvents(t *testing.T) {
	store := &richStore{}
	svc := appriseSettingsService{store: store, env: config.Config{AppriseRichTemplateDir: "/templates/requestarr"}}
	for _, bad := range [][]string{{"not_an_event"}, {"test"}, {"request_approved", "request_approved"}} {
		list := bad
		err := svc.saveRich(context.Background(), "actor", httpapi.AppriseSettingsInput{DisabledEvents: &list})
		if !errors.Is(err, httpapi.ErrInvalidAppriseSettings) {
			t.Fatalf("%v: err=%v, want invalid", bad, err)
		}
	}
	if store.savedAny {
		t.Fatal("a refused choice must not be saved")
	}
}

func TestRichSettingsSaveTheChosenEventsAndSwitch(t *testing.T) {
	store := &richStore{}
	svc := appriseSettingsService{store: store, env: config.Config{AppriseRichTemplateDir: "/templates/requestarr"}}
	on := true
	off := []string{"issue_updated", "request_cancelled"}
	if err := svc.saveRich(context.Background(), "actor", httpapi.AppriseSettingsInput{RichEnabled: &on, DisabledEvents: &off}); err != nil {
		t.Fatal(err)
	}
	if !store.saved.Enabled || len(store.saved.DisabledEvents) != 2 || !store.saved.Disabled("issue_updated") || store.saved.Disabled("request_approved") {
		t.Fatalf("saved = %+v", store.saved)
	}
}
