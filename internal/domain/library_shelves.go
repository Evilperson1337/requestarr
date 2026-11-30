package domain

import "slices"

// LibraryShelfOrder is the default order of the Library shelves (ticket 05). Music
// is the album shelf: a library that holds songs gets the same shelf.
var LibraryShelfOrder = []MediaType{MediaMovie, MediaTV, MediaGame, MediaAlbum, MediaAudiobook}

// ShelfForMediaType maps a media type a library holds to the shelf that shows it.
func ShelfForMediaType(media MediaType) (MediaType, bool) {
	if media == MediaSong {
		return MediaAlbum, true
	}
	return media, slices.Contains(LibraryShelfOrder, media)
}

// EnabledShelves returns the shelves that have an enabled library behind them, in
// the default order.
func EnabledShelves(held []MediaType) []MediaType {
	var out []MediaType
	for _, shelf := range LibraryShelfOrder {
		for _, media := range held {
			if mapped, ok := ShelfForMediaType(media); ok && mapped == shelf {
				out = append(out, shelf)
				break
			}
		}
	}
	return out
}

// EffectiveShelves is what a person sees: their own order for the enabled shelves,
// and any shelf newly enabled after they chose, appended in the default order. A
// shelf they chose but that is no longer enabled is left out, not removed from
// their choice.
func EffectiveShelves(chosen, enabled []MediaType) []MediaType {
	out := []MediaType{}
	for _, shelf := range chosen {
		if slices.Contains(enabled, shelf) && !slices.Contains(out, shelf) {
			out = append(out, shelf)
		}
	}
	for _, shelf := range enabled {
		if !slices.Contains(out, shelf) {
			out = append(out, shelf)
		}
	}
	return out
}

// ValidShelfOrder reports whether every entry is a known shelf and none repeats.
func ValidShelfOrder(order []MediaType) bool {
	seen := map[MediaType]bool{}
	for _, shelf := range order {
		if !slices.Contains(LibraryShelfOrder, shelf) || seen[shelf] {
			return false
		}
		seen[shelf] = true
	}
	return true
}
