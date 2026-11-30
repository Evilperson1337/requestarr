package domain

import (
	"reflect"
	"testing"
)

func TestEffectiveShelvesKeepsChosenOrderAndAppendsNewlyEnabled(t *testing.T) {
	enabled := []MediaType{MediaMovie, MediaTV, MediaAudiobook}
	got := EffectiveShelves([]MediaType{MediaAudiobook, MediaMovie}, enabled)
	want := []MediaType{MediaAudiobook, MediaMovie, MediaTV}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %v, want %v: chosen order first, then newly enabled shelves in default order", got, want)
	}
}

func TestDisabledShelfIsHiddenButKeepsItsPlaceInTheChoice(t *testing.T) {
	chosen := []MediaType{MediaGame, MediaMovie, MediaTV}
	shown := EffectiveShelves(chosen, []MediaType{MediaMovie, MediaTV})
	if !reflect.DeepEqual(shown, []MediaType{MediaMovie, MediaTV}) {
		t.Fatalf("shown %v, want the enabled shelves only", shown)
	}
	// Re-enabling the game shelf puts it back where the person chose, not at the end.
	back := EffectiveShelves(chosen, []MediaType{MediaGame, MediaMovie, MediaTV})
	if !reflect.DeepEqual(back, []MediaType{MediaGame, MediaMovie, MediaTV}) {
		t.Fatalf("after re-enabling %v, want the chosen place restored", back)
	}
}

func TestSongsLibraryGetsTheAlbumShelf(t *testing.T) {
	if got := EnabledShelves([]MediaType{MediaSong}); !reflect.DeepEqual(got, []MediaType{MediaAlbum}) {
		t.Fatalf("songs enabled gave %v, want the album shelf", got)
	}
	if got := EnabledShelves([]MediaType{MediaAudiobook, MediaMovie}); !reflect.DeepEqual(got, []MediaType{MediaMovie, MediaAudiobook}) {
		t.Fatalf("got %v, want default order", got)
	}
}

func TestValidShelfOrderRejectsUnknownAndRepeatedShelves(t *testing.T) {
	if !ValidShelfOrder([]MediaType{MediaTV, MediaMovie}) {
		t.Fatal("a known list with no repeats must be valid")
	}
	for _, bad := range [][]MediaType{{MediaSong}, {MediaMovie, MediaMovie}, {"podcast"}} {
		if ValidShelfOrder(bad) {
			t.Fatalf("%v must be refused", bad)
		}
	}
	if !ValidShelfOrder([]MediaType{}) {
		t.Fatal("an empty order is valid: it means the default")
	}
}

// A save made while a shelf is disabled keeps that shelf's saved place (the review's example).
func TestMergeShelfOrderKeepsDisabledShelvesInPlace(t *testing.T) {
	stored := []MediaType{MediaGame, MediaMovie, MediaTV}
	enabled := []MediaType{MediaMovie, MediaTV}
	got := MergeShelfOrder(stored, enabled, []MediaType{MediaTV, MediaMovie})
	want := []MediaType{MediaGame, MediaTV, MediaMovie}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("merged %v, want %v: the game shelf keeps its first place", got, want)
	}
}

func TestMergeShelfOrderWithNoSavedChoiceTakesTheNewOrder(t *testing.T) {
	got := MergeShelfOrder(nil, []MediaType{MediaMovie, MediaTV}, []MediaType{MediaTV, MediaMovie})
	if !reflect.DeepEqual(got, []MediaType{MediaTV, MediaMovie}) {
		t.Fatalf("got %v", got)
	}
}

func TestMergeShelfOrderAppendsNewShelvesAndIgnoresDisabledOnes(t *testing.T) {
	stored := []MediaType{MediaMovie}
	enabled := []MediaType{MediaMovie, MediaAlbum}
	got := MergeShelfOrder(stored, enabled, []MediaType{MediaAlbum, MediaGame, MediaMovie})
	if !reflect.DeepEqual(got, []MediaType{MediaAlbum, MediaMovie}) {
		t.Fatalf("got %v: a disabled game is ignored and the new album shelf takes the first slot", got)
	}
}
