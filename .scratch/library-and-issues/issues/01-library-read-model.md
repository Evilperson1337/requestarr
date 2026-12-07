# Library read model and API

Status: resolved
Blocked by:

Browse Library items by media type with search, Source filter and newest-added order; songs only under their album.

- `GET /library/items?type=&q=&source=&cursor=`, cursor pagination like `/requests`.
- `GET /library/items/{id}`: title, year, Sources, added date, cover URL, Source links, and open Issue counts per copy.
- Albums list their tracks. Copies from multiple Sources appear in one canonical entry under D050; Issue actions retain each copy's inventory ID.
- OpenAPI, role matrix row not needed (GET). Integration test over `inventory_items`.

Acceptance: the Library tabs can be built entirely from these two endpoints.

## Answer

Built: `GET /library/items` (type, q, source, limit, cursor) and `GET /library/items/{id}`; keyset paging; canonical entries group by shared identity, with exact media type/title/year fallback when identity is missing; only the latest snapshot; per-copy Issue counts and source actions. Album tracks are not listed: Plex tracks carry no parent-album reference yet (needs `parentRatingKey`), so the Library page shows albums only and the Issue part for an album comes from the catalog tracklist as already designed.
