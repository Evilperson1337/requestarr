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

// MergeShelfOrder applies a new order for the enabled shelves to a saved order, keeping every
// shelf that is not enabled at its saved place (ticket 05; openapi: a disabled shelf keeps its place).
// The enabled shelves take the new order, in the slots they already occupy. A shelf in order that is
// not enabled is ignored. An enabled shelf the new order leaves out drops from the choice. A new shelf
// is appended at the end.
func MergeShelfOrder(stored, enabled, order []MediaType) []MediaType {
	var wanted []MediaType
	for _, shelf := range order {
		if slices.Contains(enabled, shelf) && !slices.Contains(wanted, shelf) {
			wanted = append(wanted, shelf)
		}
	}
	out := []MediaType{}
	next := 0
	for _, shelf := range stored {
		if !slices.Contains(enabled, shelf) {
			if !slices.Contains(out, shelf) {
				out = append(out, shelf)
			}
			continue
		}
		if next < len(wanted) {
			out = append(out, wanted[next])
			next++
		}
	}
	for ; next < len(wanted); next++ {
		if !slices.Contains(out, wanted[next]) {
			out = append(out, wanted[next])
		}
	}
	return out
}
