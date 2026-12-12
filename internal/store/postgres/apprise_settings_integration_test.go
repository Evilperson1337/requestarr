//go:build integration

package postgres

import (
	"testing"

	"github.com/evilperson1337/requestarr/internal/secrets"
)

func TestAppriseSettingsAreAtomicAndAuditedIntegration(t *testing.T) {
	ctx, s, actor := integrationStore(t)
	fields := map[string]string{"apprise.url": "https://apprise.example.test", "apprise.username": "operator"}
	sealed := map[secrets.Name]secrets.Sealed{secrets.AppriseConfigKey: {Ciphertext: []byte("encrypted"), KeyID: "key-id"}}
	if err := s.SaveAppriseSettings(ctx, actor, fields, sealed, nil); err != nil {
		t.Fatal(err)
	}
	address, username, err := s.LoadAppriseSettings(ctx)
	if err != nil || address != fields["apprise.url"] || username != "operator" {
		t.Fatal("settings not persisted", err)
	}
	var audits int
	if err := s.pool.QueryRow(ctx, `SELECT count(*) FROM apprise_settings_audit_events WHERE actor_user_id=$1`, actor).Scan(&audits); err != nil || audits != 1 {
		t.Fatal("settings audit missing", err)
	}
	fields["apprise.url"] = "https://other.example.test"
	if err := s.SaveAppriseSettings(ctx, "00000000-0000-4000-8000-000000000000", fields, sealed, nil); err == nil {
		t.Fatal("invalid actor should roll back transaction")
	}
	address, _, err = s.LoadAppriseSettings(ctx)
	if err != nil || address != "https://apprise.example.test" {
		t.Fatal("failed update was not rolled back", err)
	}
	if err := s.SaveAppriseSettings(ctx, actor, nil, nil, []secrets.Name{secrets.AppriseConfigKey}); err != nil {
		t.Fatal(err)
	}
	rows, err := s.ListStoredSecrets(ctx)
	if err != nil {
		t.Fatal(err)
	}
	for _, row := range rows {
		if row.Name == secrets.AppriseConfigKey {
			t.Fatal("cleared credential still exists")
		}
	}
}

func TestAppriseDestinationChangesAreAuditedWithoutValuesIntegration(t *testing.T) {
	ctx, s, actor := integrationStore(t)
	if err := s.RecordAppriseDestinationChange(ctx, actor, "add"); err != nil {
		t.Fatal(err)
	}
	if err := s.RecordAppriseDestinationChange(ctx, actor, "remove"); err != nil {
		t.Fatal(err)
	}
	if err := s.RecordAppriseDestinationChange(ctx, actor, "rewrite"); err == nil {
		t.Fatal("an unknown action must be refused")
	}
	if err := s.RecordAppriseDestinationChange(ctx, "00000000-0000-4000-8000-000000000000", "add"); err == nil {
		t.Fatal("an unknown actor must be refused")
	}
	var rows int
	if err := s.pool.QueryRow(ctx, `SELECT count(*) FROM apprise_destination_audit_events WHERE actor_user_id=$1`, actor).Scan(&rows); err != nil || rows != 2 {
		t.Fatalf("audit rows = %d, %v", rows, err)
	}
}
