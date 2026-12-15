package app

import (
	"context"
	"encoding/json"
	"errors"
	"github.com/evilperson1337/requestarr/internal/notifications"
	"github.com/evilperson1337/requestarr/internal/notifications/apprise"
	"strings"
	"testing"
	"time"

	"github.com/evilperson1337/requestarr/internal/config"
	"github.com/evilperson1337/requestarr/internal/httpapi"
	"github.com/evilperson1337/requestarr/internal/secrets"
)

type fakeAppriseSettingsStore struct {
	address, username string
	rows              map[secrets.Name]secrets.Stored
	audits            []string
}

func (s *fakeAppriseSettingsStore) RecordAppriseDestinationChange(_ context.Context, actor, action string) error {
	s.audits = append(s.audits, "destination:"+action+":"+actor)
	return nil
}
func (s *fakeAppriseSettingsStore) LoadAppriseSettings(context.Context) (string, string, error) {
	return s.address, s.username, nil
}
func (s *fakeAppriseSettingsStore) ListStoredSecrets(context.Context) ([]secrets.Stored, error) {
	var out []secrets.Stored
	for _, row := range s.rows {
		out = append(out, row)
	}
	return out, nil
}
func (s *fakeAppriseSettingsStore) PutStoredSecret(context.Context, string, secrets.Name, secrets.Sealed) error {
	return errors.New("unexpected standalone secret write")
}
func (s *fakeAppriseSettingsStore) DeleteStoredSecret(context.Context, string, secrets.Name) error {
	return errors.New("unexpected standalone secret deletion")
}
func (s *fakeAppriseSettingsStore) SaveAppriseSettings(_ context.Context, actor string, fields map[string]string, sealed map[secrets.Name]secrets.Sealed, clear []secrets.Name) error {
	if v, ok := fields["apprise.url"]; ok {
		s.address = v
	}
	if v, ok := fields["apprise.username"]; ok {
		s.username = v
	}
	for name, box := range sealed {
		s.rows[name] = secrets.Stored{Name: name, Sealed: box, UpdatedAt: time.Now()}
	}
	for _, name := range clear {
		delete(s.rows, name)
	}
	s.audits = append(s.audits, actor)
	return nil
}

type fakeAppriseReloader struct {
	err   error
	count int
}

func (r *fakeAppriseReloader) Reload(context.Context) error { r.count++; return r.err }
func textPointer(s string) *string                          { return &s }

func TestAppriseSettingsSaveAppliesWithoutReturningSecrets(t *testing.T) {
	repo := &fakeAppriseSettingsStore{rows: map[secrets.Name]secrets.Stored{}}
	key, _ := secrets.ParseMasterKey(hexKeyA)
	sealer, _ := secrets.NewAESGCM(key)
	secretService := secrets.NewService(repo, sealer, nil)
	if _, err := secretService.Boot(context.Background()); err != nil {
		t.Fatal(err)
	}
	reloader := &fakeAppriseReloader{}
	svc := appriseSettingsService{store: repo, secrets: secretService, providers: reloader}
	result, err := svc.SaveAppriseSettings(context.Background(), "actor", httpapi.AppriseSettingsInput{URL: textPointer("http://192.168.1.20:8000"), Username: textPointer("operator"), Key: textPointer("config-key-canary"), Password: textPointer("password-canary")})
	if err != nil {
		t.Fatal(err)
	}
	if !result.Configured || result.URL != "http://192.168.1.20:8000" || result.Username != "operator" || reloader.count != 1 || len(repo.audits) != 1 {
		t.Fatalf("save result: %+v, reloads=%d", result, reloader.count)
	}
	encoded, _ := json.Marshal(result)
	if strings.Contains(string(encoded), "config-key-canary") || strings.Contains(string(encoded), "password-canary") {
		t.Fatal("settings response leaked credentials")
	}
	resolved, err := secretService.Resolve(context.Background(), secrets.ApprisePassword)
	if err != nil || resolved.Value != "password-canary" {
		t.Fatal("saved password was not readable through encrypted storage")
	}
}

func TestAppriseSettingsEnvironmentOverrideRejectsEdits(t *testing.T) {
	repo := &fakeAppriseSettingsStore{rows: map[secrets.Name]secrets.Stored{}}
	secretService := secrets.NewService(repo, nil, map[secrets.Name]string{secrets.AppriseConfigKey: "env-key"})
	svc := appriseSettingsService{store: repo, env: config.Config{AppriseURL: "https://apprise.example", AppriseConfigKey: "env-key"}, secrets: secretService, providers: &fakeAppriseReloader{}}
	result, err := svc.GetAppriseSettings(context.Background())
	if err != nil || !result.URLFromEnvironment || !result.KeyFromEnvironment || !result.Configured {
		t.Fatalf("environment settings: %+v, %v", result, err)
	}
	_, err = svc.SaveAppriseSettings(context.Background(), "actor", httpapi.AppriseSettingsInput{URL: textPointer("https://other.example")})
	if !errors.Is(err, httpapi.ErrSetByEnvironment) || len(repo.audits) != 0 {
		t.Fatal("environment address must be immutable and nothing saved")
	}
}

type sendFunc func(context.Context, notifications.Message) error

func (f sendFunc) Send(ctx context.Context, m notifications.Message) error { return f(ctx, m) }

func TestAppriseTestReportsEachOutcomeAndSendsOnce(t *testing.T) {
	for _, tc := range []struct {
		name    string
		sendErr error
		want    string
		wantErr error
	}{
		{"accepted", nil, httpapi.AppriseTestDelivered, nil},
		{"refused by Apprise", apprise.ErrDeliveryRejected, httpapi.AppriseTestRejected, nil},
		{"some destinations failed", apprise.ErrDeliveryUncertain, httpapi.AppriseTestUncertain, nil},
		{"timed out", context.DeadlineExceeded, httpapi.AppriseTestUncertain, nil},
		{"not configured", notifications.ErrNotConfigured, "", httpapi.ErrAppriseNotConfigured},
	} {
		t.Run(tc.name, func(t *testing.T) {
			sends := 0
			service := appriseSettingsService{sender: sendFunc(func(context.Context, notifications.Message) error { sends++; return tc.sendErr })}
			got, err := service.SendAppriseTest(context.Background())
			if !errors.Is(err, tc.wantErr) || got.Outcome != tc.want {
				t.Fatalf("got %q, %v; want %q, %v", got.Outcome, err, tc.want, tc.wantErr)
			}
			if sends != 1 {
				t.Fatalf("sent %d times, want exactly one", sends)
			}
		})
	}
}

func (r *fakeAppriseSettingsStore) LoadAppriseRichSettings(context.Context) (notifications.RichSettings, error) {
	return notifications.RichSettings{}, nil
}

func (s *fakeAppriseSettingsStore) SaveAppriseRichSettings(context.Context, string, notifications.RichSettings) error {
	return nil
}
