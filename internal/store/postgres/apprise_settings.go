package postgres

import (
	"context"
	"fmt"

	"github.com/evilperson1337/requestarr/internal/secrets"
)

// SaveAppriseSettings stores the non-secret fields and sealed credentials in
// one transaction. Audit rows intentionally contain neither values nor URLs.
func (s *Store) SaveAppriseSettings(ctx context.Context, actorID string, fields map[string]string, sealed map[secrets.Name]secrets.Sealed, clear []secrets.Name) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin Apprise settings transaction: %w", err)
	}
	defer tx.Rollback(ctx)
	for name, value := range fields {
		if name != "apprise.url" && name != "apprise.username" {
			return fmt.Errorf("invalid Apprise setting")
		}
		if _, err := tx.Exec(ctx, `INSERT INTO app_settings(key,value,updated_at) VALUES($1,$2,now()) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value,updated_at=EXCLUDED.updated_at`, name, value); err != nil {
			return fmt.Errorf("save Apprise setting: %w", err)
		}
	}
	for name, value := range sealed {
		if name != secrets.AppriseConfigKey && name != secrets.ApprisePassword {
			return fmt.Errorf("invalid Apprise secret")
		}
		if err := putStoredSecretTx(ctx, tx, actorID, name, value); err != nil {
			return err
		}
	}
	for _, name := range clear {
		if name != secrets.AppriseConfigKey && name != secrets.ApprisePassword {
			return fmt.Errorf("invalid Apprise secret")
		}
		tag, err := tx.Exec(ctx, `DELETE FROM stored_secrets WHERE name=$1`, string(name))
		if err != nil {
			return fmt.Errorf("clear Apprise secret: %w", err)
		}
		if tag.RowsAffected() > 0 {
			if _, err := tx.Exec(ctx, `INSERT INTO secret_audit_events(actor_user_id,secret_name,action) VALUES($1,$2,'clear')`, actorID, string(name)); err != nil {
				return fmt.Errorf("audit Apprise secret: %w", err)
			}
		}
	}
	if len(fields) > 0 || len(sealed) > 0 || len(clear) > 0 {
		if _, err := tx.Exec(ctx, `INSERT INTO apprise_settings_audit_events(actor_user_id) VALUES($1)`, actorID); err != nil {
			return fmt.Errorf("audit Apprise settings: %w", err)
		}
	}
	return tx.Commit(ctx)
}

// RecordAppriseDestinationChange audits an attempt to add or remove a
// destination. The row names the actor and the action only: a destination URL
// can hold a credential, so it is never stored here.
func (s *Store) RecordAppriseDestinationChange(ctx context.Context, actorID, action string) error {
	if action != "add" && action != "remove" {
		return fmt.Errorf("invalid Apprise destination action")
	}
	if _, err := s.pool.Exec(ctx, `INSERT INTO apprise_destination_audit_events(actor_user_id,action) VALUES($1,$2)`, actorID, action); err != nil {
		return fmt.Errorf("audit Apprise destination change: %w", err)
	}
	return nil
}
