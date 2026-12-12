package apprise

import (
	"errors"
	"strings"
	"testing"
)

const secretLine = "discord://webhook-id-canary/webhook-token-canary"

func TestDestinationsShowOnlySchemeAndTags(t *testing.T) {
	route := Route{Format: "text", Config: "# household\r\nfamily, urgent=" + secretLine + "\r\n\r\nmailto://user:password-canary@example.test\r\n"}
	got, err := route.Destinations()
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 2 || got[0].Scheme != "discord" || strings.Join(got[0].Tags, "|") != "family|urgent" || got[1].Scheme != "mailto" || len(got[1].Tags) != 0 || got[1].Position != 2 {
		t.Fatalf("unexpected destinations: %+v", got)
	}
	for _, d := range got {
		for _, field := range append([]string{d.ID, d.Scheme}, d.Tags...) {
			if strings.Contains(field, "canary") {
				t.Fatalf("a credential reached the browser-visible fields: %+v", d)
			}
		}
	}
}

func TestAddAndRemovePreserveEveryOtherLineExactly(t *testing.T) {
	original := "# household\r\nfamily=" + secretLine + "\r\n\r\n# spare\r\nmailto://user:pw@example.test"
	route := Route{Format: "text", Config: original}
	added, err := route.WithDestination("  json://notify.example.test/hook  ")
	if err != nil {
		t.Fatal(err)
	}
	want := original + "\r\njson://notify.example.test/hook\r\n"
	if added.Config != want {
		t.Fatalf("added config = %q, want %q", added.Config, want)
	}
	dests, _ := added.Destinations()
	removed, err := added.WithoutDestination(dests[2].ID)
	if err != nil {
		t.Fatal(err)
	}
	if removed.Config != original+"\r\n" {
		t.Fatalf("removing the new destination did not restore the rest: %q", removed.Config)
	}
}

func TestAnEmptyRouteTakesItsFirstDestination(t *testing.T) {
	added, err := Route{}.WithDestination("json://notify.example.test/hook")
	if err != nil || added.Config != "json://notify.example.test/hook\n" || added.Format != "text" {
		t.Fatalf("got %+v, %v", added, err)
	}
}

func TestRoutesThatCannotBeEditedSafelyAreRefused(t *testing.T) {
	for name, route := range map[string]Route{
		"yaml":              {Format: "yaml", Config: "urls:\n  - json://x.example.test\n"},
		"a directive":       {Format: "text", Config: "include https://elsewhere.example.test/cfg\n" + secretLine + "\n"},
		"an unreadable row": {Format: "text", Config: secretLine + "\nnot a destination\n"},
	} {
		t.Run(name, func(t *testing.T) {
			if route.Editable() {
				t.Fatal("route should not be editable")
			}
			if _, err := route.Destinations(); !errors.Is(err, ErrRouteUnsupported) {
				t.Fatalf("Destinations: %v", err)
			}
			if _, err := route.WithDestination("json://a.example.test"); !errors.Is(err, ErrRouteUnsupported) {
				t.Fatalf("WithDestination: %v", err)
			}
			if _, err := route.WithoutDestination("x.0"); !errors.Is(err, ErrRouteUnsupported) {
				t.Fatalf("WithoutDestination: %v", err)
			}
		})
	}
}

func TestInvalidAndDuplicateDestinationsAreRefused(t *testing.T) {
	route := Route{Format: "text", Config: secretLine + "\n"}
	for _, bad := range []string{"", "   ", "no scheme here", "json://a b", "json://a.example.test\nmailto://b.example.test", "json://x\x00y", "://missing", strings.Repeat("a", 3000) + "://x"} {
		if _, err := route.WithDestination(bad); !errors.Is(err, ErrInvalidDestination) {
			t.Fatalf("%q: %v", bad, err)
		}
	}
	if _, err := route.WithDestination(secretLine); !errors.Is(err, ErrDestinationExists) {
		t.Fatalf("duplicate: %v", err)
	}
}

func TestRemovingAnUnknownDestinationFails(t *testing.T) {
	if _, err := (Route{Format: "text", Config: secretLine + "\n"}).WithoutDestination("0000.0"); !errors.Is(err, ErrDestinationNotFound) {
		t.Fatal(err)
	}
}

func TestIdenticalLinesGetDistinctIDsAndRevisionChangesWithTheText(t *testing.T) {
	a := Route{Format: "text", Config: "json://a.example.test\njson://a.example.test\n"}
	dests, _ := a.Destinations()
	if dests[0].ID == dests[1].ID {
		t.Fatal("duplicate lines must still be addressable one at a time")
	}
	b := Route{Format: "text", Config: a.Config + "# note\n"}
	if a.Revision() == b.Revision() || a.Revision() != (Route{Format: "text", Config: a.Config}).Revision() {
		t.Fatal("revision must follow the stored text exactly")
	}
}
