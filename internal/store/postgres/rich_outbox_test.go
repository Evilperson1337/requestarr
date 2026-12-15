package postgres

import (
	"testing"

	"github.com/evilperson1337/requestarr/internal/domain"
	"github.com/evilperson1337/requestarr/internal/notifications"
)

func TestSynopsisFromMetadataReadsEachProviderKey(t *testing.T) {
	cases := []struct {
		name string
		meta map[string]any
		want string
	}{
		{"tmdb overview", map[string]any{"overview": "A film."}, "A film."},
		{"igdb summary", map[string]any{"summary": "A game."}, "A game."},
		{"audible synopsis", map[string]any{"synopsis": "A book."}, "A book."},
		{"nested movie", map[string]any{"movie": map[string]any{"overview": "Nested."}}, "Nested."},
		{"nested tv", map[string]any{"tv": map[string]any{"overview": "Series."}}, "Series."},
		{"empty stays empty", map[string]any{"overview": ""}, ""},
		{"absent stays empty", nil, ""},
	}
	for _, tc := range cases {
		if got := synopsisFromMetadata(tc.meta); got != tc.want {
			t.Errorf("%s: synopsisFromMetadata = %q, want %q", tc.name, got, tc.want)
		}
	}
}

func TestRichKindForTransitionCoversEveryAllowedStatus(t *testing.T) {
	want := map[domain.RequestStatus]notifications.RichKind{
		domain.RequestApproved:  notifications.RichRequestApproved,
		domain.RequestDenied:    notifications.RichRequestDeclined,
		domain.RequestCancelled: notifications.RichRequestCancelled,
	}
	for status, kind := range want {
		if got := richKindForTransition(status); got != kind || !got.Valid() {
			t.Errorf("richKindForTransition(%s) = %q, want %q", status, got, kind)
		}
	}
	if richKindForTransition(domain.RequestRequested).Valid() {
		t.Error("a status with no timeline form must not map to a valid kind")
	}
}

func TestIssueRichKindOmitsCommentsAndUnknownEvents(t *testing.T) {
	cases := map[string]notifications.RichKind{
		"reported":    notifications.RichIssueReported,
		"in_progress": notifications.RichIssueUpdated,
		"closed":      notifications.RichIssueUpdated,
		"resolved":    notifications.RichIssueResolved,
		"reopened":    notifications.RichIssueReopened,
	}
	for event, kind := range cases {
		if got, ok := issueRichKind(event); !ok || got != kind {
			t.Errorf("issueRichKind(%q) = %q,%v, want %q", event, got, ok, kind)
		}
	}
	if _, ok := issueRichKind("commented"); ok {
		t.Error("a comment must not produce a timeline event")
	}
}
