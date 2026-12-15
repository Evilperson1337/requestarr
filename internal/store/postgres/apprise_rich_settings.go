package postgres

import (
	"context"
	"fmt"
	"strings"

	"github.com/evilperson1337/requestarr/internal/notifications"
)

const (
	appriseRichKey     = "apprise.rich_discord"
	appriseDisabledKey = "apprise.disabled_events"
)

// LoadAppriseRichSettings reads the saved Discord timeline choices. Nothing saved
// means rich delivery is off and every event is on.
func (s *Store) LoadAppriseRichSettings(ctx context.Context) (notifications.RichSettings, error) {
	rows, err := s.pool.Query(ctx, `SELECT key,value FROM app_settings WHERE key IN ($1,$2)`, appriseRichKey, appriseDisabledKey)
	if err != nil {
		return notifications.RichSettings{}, fmt.Errorf("read Apprise rich settings: %w", err)
	}
	defer rows.Close()
	var out notifications.RichSettings
	for rows.Next() {
		var key, value string
		if err := rows.Scan(&key, &value); err != nil {
			return notifications.RichSettings{}, fmt.Errorf("read Apprise rich settings: %w", err)
		}
		switch key {
		case appriseRichKey:
			out.Enabled = value == "true"
		case appriseDisabledKey:
			for _, k := range strings.Split(value, ",") {
				if k = strings.TrimSpace(k); k != "" {
					out.DisabledEvents = append(out.DisabledEvents, notifications.RichKind(k))
				}
			}
		}
	}
	if err := rows.Err(); err != nil {
		return notifications.RichSettings{}, fmt.Errorf("read Apprise rich settings: %w", err)
	}
	return out, nil
}

// SaveAppriseRichSettings stores the choices and audits the change. The audit row
// names the actor only, never the settings' values.
func (s *Store) SaveAppriseRichSettings(ctx context.Context, actorID string, rs notifications.RichSettings) error {
	if err := rs.Validate(); err != nil {
		return err
	}
	names := make([]string, 0, len(rs.DisabledEvents))
	for _, k := range rs.DisabledEvents {
		names = append(names, string(k))
	}
	enabled := "false"
	if rs.Enabled {
		enabled = "true"
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin Apprise rich settings: %w", err)
	}
	defer tx.Rollback(ctx)
	for key, value := range map[string]string{appriseRichKey: enabled, appriseDisabledKey: strings.Join(names, ",")} {
		if _, err := tx.Exec(ctx, `INSERT INTO app_settings(key,value,updated_at) VALUES($1,$2,now()) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value,updated_at=EXCLUDED.updated_at`, key, value); err != nil {
			return fmt.Errorf("save Apprise rich setting: %w", err)
		}
	}
	if _, err := tx.Exec(ctx, `INSERT INTO apprise_settings_audit_events(actor_user_id) VALUES($1)`, actorID); err != nil {
		return fmt.Errorf("audit Apprise rich settings: %w", err)
	}
	return tx.Commit(ctx)
}
