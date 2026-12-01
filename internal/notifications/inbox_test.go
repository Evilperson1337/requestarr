package notifications

import "testing"

// Each event key names one category. A request becoming available is availability; the other
// request events are requests; reports and their comments are issues; everything else is other.
func TestCategoryForGroupsEventKeys(t *testing.T) {
	cases := map[string]string{
		"request.available:4f1c2d3e-0000-4000-8000-000000000001":  CategoryAvailability,
		"request.approved:4f1c2d3e-0000-4000-8000-000000000001":   CategoryRequests,
		"issue.reported:4f1c2d3e-0000-4000-8000-000000000002":     CategoryIssues,
		"issue.commented:4f1c2d3e-0000-4000-8000-000000000002":    CategoryIssues,
		"user.first_sign_in:4f1c2d3e-0000-4000-8000-000000000003": CategoryOther,
		"":                   CategoryOther,
		"requestarr:unknown": CategoryOther,
	}
	for key, want := range cases {
		if got := CategoryFor(key); got != want {
			t.Errorf("CategoryFor(%q) = %q, want %q", key, got, want)
		}
	}
}
