package domain

import "testing"

func fieldStatus(fields []EvidenceField, name string) string {
	for _, f := range fields {
		if f.Field == name {
			return f.Status
		}
	}
	return ""
}

func TestCompareSeparatesMatchConflictAndMissing(t *testing.T) {
	fields := CompareMatchEvidence("Arrival", 2016, map[string]string{"tmdb": "329865"}, "arrival", 2016, "plex", map[string]string{"tmdb": "329865"})
	if fieldStatus(fields, "title") != EvidenceMatch || fieldStatus(fields, "year") != EvidenceMatch {
		t.Fatalf("title/year should match after normalising: %+v", fields)
	}
	if fieldStatus(fields, "externalId:tmdb") != EvidenceMatch || StrongIDConflict(fields) {
		t.Fatalf("the shared tmdb id must match: %+v", fields)
	}
	if fieldStatus(fields, "platform") != EvidenceMissingCatalog {
		t.Fatalf("a platform the catalog cannot show is missing, not a conflict: %+v", fields)
	}
}

func TestStrongIDConflictIsOnlyAnIDDisagreement(t *testing.T) {
	fields := CompareMatchEvidence("Dune", 2021, map[string]string{"tmdb": "1"}, "Dune", 2020, "", map[string]string{"tmdb": "2"})
	if !StrongIDConflict(fields) {
		t.Fatalf("different tmdb ids must be a strong conflict: %+v", fields)
	}
	if fieldStatus(fields, "year") != EvidenceConflict {
		t.Fatalf("a year difference is a conflict but not a strong one: %+v", fields)
	}
	plain := CompareMatchEvidence("Dune", 2021, map[string]string{"tmdb": "1"}, "Dune", 2020, "", nil)
	if StrongIDConflict(plain) {
		t.Fatalf("a missing library id is not a conflict: %+v", plain)
	}
	if fieldStatus(plain, "externalId:tmdb") != EvidenceMissingLibrary {
		t.Fatalf("a catalog id the library lacks is missing_library: %+v", plain)
	}
}

func TestMissingIdentifiersAreNeverConflicts(t *testing.T) {
	fields := CompareMatchEvidence("Dune", 0, nil, "Dune", 0, "", map[string]string{"imdb": "tt1"})
	if fieldStatus(fields, "externalId:imdb") != EvidenceMissingCatalog || StrongIDConflict(fields) {
		t.Fatalf("an id only the library has is missing_catalog: %+v", fields)
	}
	if fieldStatus(fields, "year") != "" {
		t.Fatalf("a year neither side has is omitted: %+v", fields)
	}
}

func TestTitlesCompareWithoutCaseOrPunctuation(t *testing.T) {
	if NormalizeTitle("Spider-Man: Homecoming") != NormalizeTitle("spider man  homecoming") {
		t.Fatal("punctuation and case must not matter")
	}
	if NormalizeTitle("Blade Runner") == NormalizeTitle("Blade Runner 2049") {
		t.Fatal("different titles must stay different")
	}
}

func TestSafeWebURLKeepsOnlyHTTPSLinks(t *testing.T) {
	for raw, want := range map[string]string{
		"https://plex.example/web#!/x": "https://plex.example/web#!/x",
		"http://plex.example/x":        "",
		"javascript:alert(1)":          "",
		"https:///nohost":              "",
		"  https://tmdb.example/m/1 ":  "https://tmdb.example/m/1",
		"":                             "",
	} {
		if got := SafeWebURL(raw); got != want {
			t.Errorf("SafeWebURL(%q) = %q, want %q", raw, got, want)
		}
	}
}

// Plex files a MusicBrainz ID under "mbid"; it must meet the catalog's musicbrainz identifier, not show as two gaps.
func TestPlexMBIDMeetsTheCatalogMusicBrainzID(t *testing.T) {
	fields := CompareMatchEvidence("Kid A", 2000, map[string]string{"musicbrainz": "abc"}, "Kid A", 2000, "", map[string]string{"mbid": "xyz"})
	if !StrongIDConflict(fields) {
		t.Fatalf("a different MusicBrainz ID under mbid must be a strong conflict: %+v", fields)
	}
	same := CompareMatchEvidence("Kid A", 2000, map[string]string{"musicbrainz": "abc"}, "Kid A", 2000, "", map[string]string{"mbid": "abc"})
	if StrongIDConflict(same) || fieldStatus(same, "externalId:musicbrainz") != EvidenceMatch {
		t.Fatalf("the same ID under mbid must match: %+v", same)
	}
}

// A library item named by a catalog alias agrees with the catalog item.
func TestAliasMatchesTheCatalogItem(t *testing.T) {
	fields := CompareMatchEvidence("Dune", 2021, map[string]string{"tmdb": "1", "imdb": "tt9"}, "Dune", 2021, "", map[string]string{"imdb": "tt9"})
	if fieldStatus(fields, "externalId:imdb") != EvidenceMatch || StrongIDConflict(fields) {
		t.Fatalf("an alias the library shares must match: %+v", fields)
	}
}
