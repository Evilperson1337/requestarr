package password

import (
	"strings"
	"testing"
)

// Ticket 14: the local administrator's password is 12 to 128 characters (D040), counted in
// characters rather than bytes, with no other rule.
func TestValidLengthBoundaries(t *testing.T) {
	for _, tc := range []struct {
		name string
		pw   string
		want bool
	}{
		{"11 characters refused", strings.Repeat("a", 11), false},
		{"12 characters accepted", strings.Repeat("a", 12), true},
		{"128 characters accepted", strings.Repeat("a", 128), true},
		{"129 characters refused", strings.Repeat("a", 129), false},
		{"12 multi-byte characters accepted", strings.Repeat("é", 12), true},
		{"11 multi-byte characters refused", strings.Repeat("é", 11), false},
		{"invalid UTF-8 refused", "\xff" + strings.Repeat("a", 20), false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if got := ValidLength(tc.pw); got != tc.want {
				t.Fatalf("ValidLength = %v, want %v", got, tc.want)
			}
		})
	}
}
