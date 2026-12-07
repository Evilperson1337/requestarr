package postgres

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/evilperson1337/requestarr/internal/domain"
)

// ErrLibraryItemNotFound means no Library item has that id.
var ErrLibraryItemNotFound = errors.New("library item not found")

// ErrBadLibraryCursor means a cursor was not one this server produced.
var ErrBadLibraryCursor = errors.New("invalid library cursor")

const libraryItemColumns = `i.id::text,i.title,COALESCE(i.year,0),i.media_type,src.name,src.kind,COALESCE(i.added_at,i.first_seen_at),i.detail,i.artwork_ref<>'',COALESCE(i.external_url,''),
	(SELECT count(*) FROM issues iss WHERE iss.inventory_item_id=i.id AND iss.status IN ('open','in_progress'))`

// scanLibraryItem reads libraryItemColumns, then any extra columns into extra.
func scanLibraryItem(row pgx.Row, extra ...any) (domain.LibraryItem, error) {
	var it domain.LibraryItem
	var hasArt bool
	var added time.Time
	var link string
	var open int64
	if err := row.Scan(append([]any{&it.ID, &it.Title, &it.Year, &it.MediaType, &it.Source, &it.SourceKind, &added, &it.Detail, &hasArt, &link, &open}, extra...)...); err != nil {
		return domain.LibraryItem{}, err
	}
	it.AddedAt, it.OpenIssues, it.IssueKinds = added.UTC(), int(open), domain.IssueKindOptions(it.MediaType)
	if hasArt {
		it.ArtworkURL = "/api/v1/library/items/" + it.ID + "/artwork"
	}
	if safeLibraryLink(link) {
		it.Link = link
	}
	return it, nil
}

type libraryCopyWire struct {
	ID         string    `json:"id"`
	Source     string    `json:"source"`
	SourceKind string    `json:"sourceKind"`
	AddedAt    time.Time `json:"addedAt"`
	Detail     string    `json:"detail"`
	HasArt     bool      `json:"hasArt"`
	Link       string    `json:"link"`
	OpenIssues int       `json:"openIssues"`
}

func scanGroupedLibraryItem(row pgx.Row) (domain.LibraryItem, error) {
	var it domain.LibraryItem
	var hasArt bool
	var added time.Time
	var link string
	var open int64
	var rawCopies []byte
	if err := row.Scan(&it.ID, &it.Title, &it.Year, &it.MediaType, &it.Source, &it.SourceKind, &added, &it.Detail, &hasArt, &link, &open, &rawCopies); err != nil {
		return domain.LibraryItem{}, err
	}
	it.AddedAt, it.OpenIssues, it.IssueKinds = added.UTC(), int(open), domain.IssueKindOptions(it.MediaType)
	if hasArt {
		it.ArtworkURL = "/api/v1/library/items/" + it.ID + "/artwork"
	}
	if safeLibraryLink(link) {
		it.Link = link
	}
	var copies []libraryCopyWire
	if err := json.Unmarshal(rawCopies, &copies); err != nil {
		return domain.LibraryItem{}, fmt.Errorf("decode library copies: %w", err)
	}
	for _, copy := range copies {
		c := domain.LibraryCopy{ID: copy.ID, Source: copy.Source, SourceKind: copy.SourceKind, AddedAt: copy.AddedAt.UTC(), Detail: copy.Detail, OpenIssues: copy.OpenIssues}
		if copy.HasArt {
			c.ArtworkURL = "/api/v1/library/items/" + c.ID + "/artwork"
			if c.ID == it.ID || it.ArtworkURL == "" {
				it.ArtworkURL = c.ArtworkURL
			}
		}
		if safeLibraryLink(copy.Link) {
			c.Link = copy.Link
		}
		it.Copies = append(it.Copies, c)
	}
	return it, nil
}

// encodeLibraryCursor names the last entry of a page: its order, its sort value and its id.
func encodeLibraryCursor(sort domain.LibrarySort, key, id string) string {
	return base64.RawURLEncoding.EncodeToString([]byte(string(sort) + "|" + key + "|" + id))
}

// decodeLibraryCursor reads a library cursor back. The sort value may itself contain "|" (a title can), so the
// order is the text before the first separator and the id the text after the last one.
func decodeLibraryCursor(raw string) (domain.LibrarySort, string, string, error) {
	b, err := base64.RawURLEncoding.DecodeString(raw)
	if err != nil {
		return "", "", "", ErrBadLibraryCursor
	}
	sort, rest, ok := strings.Cut(string(b), "|")
	cut := strings.LastIndex(rest, "|")
	if !ok || cut < 0 {
		return "", "", "", ErrBadLibraryCursor
	}
	key, id := rest[:cut], rest[cut+1:]
	if !domain.ValidLibrarySort(domain.LibrarySort(sort)) || sort == "" || !domain.ValidUUID(id) {
		return "", "", "", ErrBadLibraryCursor
	}
	if sort == string(domain.LibrarySortAdded) {
		if _, err := time.Parse(time.RFC3339Nano, key); err != nil {
			return "", "", "", ErrBadLibraryCursor
		}
	}
	if sort == string(domain.LibrarySortYear) && !isYear(key) {
		return "", "", "", ErrBadLibraryCursor
	}
	return domain.LibrarySort(sort), key, id, nil
}

func isYear(s string) bool {
	n, err := strconv.Atoi(s)
	return err == nil && n >= 0 && n <= 9999
}

// libraryOrder is the ORDER BY and keyset condition of one listing order over the derived
// table d (id, title, year, ..., added). The cursor's value is compared as the typed column;
// cursorID is empty on the first page.
func libraryOrder(sort domain.LibrarySort, args *[]any, cursorKey, cursorID string) (outer, order string) {
	switch sort {
	case domain.LibrarySortTitle:
		order = "lower(d.title) ASC, d.id::uuid ASC"
		if cursorID != "" {
			*args = append(*args, cursorKey, cursorID)
			outer = fmt.Sprintf("WHERE (lower(d.title),d.id::uuid) > (lower($%d::text),$%d::uuid)", len(*args)-1, len(*args))
		}
	case domain.LibrarySortYear:
		order = "d.year DESC, d.id::uuid DESC"
		if cursorID != "" {
			*args = append(*args, cursorKey, cursorID)
			outer = fmt.Sprintf("WHERE (d.year,d.id::uuid) < ($%d::int,$%d::uuid)", len(*args)-1, len(*args))
		}
	default:
		order = "d.added DESC, d.id::uuid DESC"
		if cursorID != "" {
			*args = append(*args, cursorKey, cursorID)
			outer = fmt.Sprintf("WHERE (d.added,d.id::uuid) < ($%d::timestamptz,$%d::uuid)", len(*args)-1, len(*args))
		}
	}
	return outer, order
}

func encodeCursor(added time.Time, id string) string {
	return base64.RawURLEncoding.EncodeToString([]byte(added.UTC().Format(time.RFC3339Nano) + "|" + id))
}

func decodeCursor(raw string) (time.Time, string, error) {
	b, err := base64.RawURLEncoding.DecodeString(raw)
	if err != nil {
		return time.Time{}, "", ErrBadLibraryCursor
	}
	at, id, ok := strings.Cut(string(b), "|")
	t, terr := time.Parse(time.RFC3339Nano, at)
	if !ok || terr != nil || !domain.ValidUUID(id) {
		return time.Time{}, "", ErrBadLibraryCursor
	}
	return t, id, nil
}

// escapeLike makes a search string literal inside LIKE.
func escapeLike(s string) string {
	return strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`).Replace(s)
}

// BrowseLibrary lists canonical titles in the enabled Sources' latest complete
// snapshots, newest added first. Shared identity is preferred; exact media type,
// title and year connect copies when one or more Sources lack that identity.
// One Source contributes at most one copy to a canonical title.
func (s *Store) BrowseLibrary(ctx context.Context, q domain.LibraryQuery) (domain.LibraryPage, error) {
	switch q.Type {
	case domain.MediaMovie, domain.MediaTV, domain.MediaAlbum, domain.MediaGame, domain.MediaAudiobook, domain.LibraryAllTypes:
	default:
		return domain.LibraryPage{}, fmt.Errorf("unsupported library media type")
	}
	limit := q.Limit
	if limit < 1 || limit > 100 {
		limit = 48
	}
	// "all" searches every browsable type; a media type is one value of the same filter.
	var args []any
	var where []string
	if q.Type == domain.LibraryAllTypes {
		where = append(where, "i.media_type IN ('movie','tv','album','game','audiobook')")
	} else {
		args = append(args, q.Type)
		where = append(where, "i.media_type=$1")
	}
	where = append(where, "i.last_seen_at >= COALESCE((SELECT max(observed_at) FROM source_snapshot_runs r WHERE r.source_id=i.source_id), i.last_seen_at)")
	if q.Source != "" {
		args = append(args, q.Source)
		where = append(where, fmt.Sprintf("src.kind=$%d", len(args)))
	}
	if search := strings.TrimSpace(q.Search); search != "" {
		args = append(args, "%"+escapeLike(strings.ToLower(search))+"%")
		where = append(where, fmt.Sprintf("lower(i.title) LIKE $%d", len(args)))
	}
	if q.IssuesOnly {
		where = append(where, `EXISTS (SELECT 1 FROM issues iss WHERE iss.inventory_item_id=i.id AND iss.status IN ('open','in_progress'))`)
	}
	// Reduce same-Source duplicate rows first. Prefer a stable identity when a
	// title/year bucket has one; when identity is absent on one or more copies,
	// use exact normalized media type, title and year. Conflicting identities in
	// the same title/year bucket remain separate.
	identityKey := `COALESCE(
			(SELECT 'catalog:'||e.catalog_item_id::text FROM availability_evidence e WHERE e.source_id=i.source_id AND e.source_item_id=i.source_item_id ORDER BY e.observed_at DESC LIMIT 1),
			NULLIF('tmdb:'||COALESCE(i.external_ids->>'tmdb',''),'tmdb:'),
			NULLIF('imdb:'||COALESCE(i.external_ids->>'imdb',''),'imdb:'),
			NULLIF('tvdb:'||COALESCE(i.external_ids->>'tvdb',''),'tvdb:'),
			NULLIF('musicbrainz:'||COALESCE(i.external_ids->>'mbid',''),'musicbrainz:'),
			NULLIF('musicbrainz:'||COALESCE(i.external_ids->>'musicbrainz',''),'musicbrainz:'),
			NULLIF('musicbrainz-release:'||COALESCE(i.external_ids->>'musicbrainz-release',''),'musicbrainz-release:'),
			NULLIF('igdb:'||COALESCE(i.external_ids->>'igdb',''),'igdb:'),
			NULLIF('audible:'||COALESCE(i.external_ids->>'audible',''),'audible:'))`
	titleYearKey := `CASE WHEN COALESCE(i.year,0)=0 THEN 'unknown-year:'||i.id::text ELSE 'title:'||i.media_type||':'||lower(btrim(i.title))||':'||i.year::text END`
	candidateColumns := `i.id::text AS id,i.title AS title,COALESCE(i.year,0) AS year,i.media_type AS media_type,
		src.name AS name,src.kind AS kind,COALESCE(i.added_at,i.first_seen_at) AS added,i.detail AS detail,
		i.artwork_ref<>'' AS has_art,COALESCE(i.external_url,'') AS link,
		(SELECT count(*) FROM issues iss WHERE iss.inventory_item_id=i.id AND iss.status IN ('open','in_progress')) AS open_issues,
		` + identityKey + ` AS identity_key,` + titleYearKey + ` AS title_year_key`
	candidateRows := `SELECT DISTINCT ON (i.source_id,i.media_type,lower(i.title),COALESCE(i.year,0),` + identityKey + `) ` + candidateColumns + `
		FROM inventory_items i JOIN library_sources src ON src.id=i.source_id AND src.enabled
		WHERE ` + strings.Join(where, " AND ") + `
		ORDER BY i.source_id,i.media_type,lower(i.title),COALESCE(i.year,0),` + identityKey + `,COALESCE(i.added_at,i.first_seen_at) DESC`
	identityBuckets := `SELECT title_year_key,count(DISTINCT identity_key) AS identity_count,min(identity_key) AS only_identity,
		COALESCE(bool_or(n.identity_count>1),false) AS identity_conflict
		FROM candidate_rows r LEFT JOIN (
			SELECT title_year_key,split_part(identity_key,':',1) AS identity_namespace,count(DISTINCT identity_key) AS identity_count
			FROM candidate_rows WHERE identity_key IS NOT NULL GROUP BY title_year_key,split_part(identity_key,':',1)
		) n USING (title_year_key) GROUP BY title_year_key`
	candidates := `SELECT r.*,CASE WHEN b.identity_count=1 THEN b.only_identity
		WHEN b.identity_conflict THEN COALESCE(r.identity_key,r.title_year_key)
		ELSE r.title_year_key END AS canonical_key
		FROM candidate_rows r JOIN identity_buckets b USING (title_year_key)`
	ctePrefix := `WITH candidate_rows AS (` + candidateRows + `), identity_buckets AS (` + identityBuckets + `), candidates AS (` + candidates + `)`
	groupBy := `media_type,canonical_key`
	grouped := `SELECT
		(array_agg(id::uuid ORDER BY added DESC,id::uuid))[1]::text AS id,
		(array_agg(title ORDER BY added DESC,id::uuid))[1] AS title,
		(array_agg(year ORDER BY added DESC,id::uuid))[1] AS year,media_type,
		(array_agg(name ORDER BY added DESC,id::uuid))[1] AS name,
		(array_agg(kind ORDER BY added DESC,id::uuid))[1] AS kind,
		max(added) AS added,
		(array_agg(detail ORDER BY added DESC,id::uuid))[1] AS detail,
		bool_or(has_art) AS has_art,
		(array_agg(link ORDER BY added DESC,id::uuid))[1] AS link,
		sum(open_issues)::bigint AS open_issues,
		jsonb_agg(jsonb_build_object('id',id,'source',name,'sourceKind',kind,'addedAt',added,'detail',detail,'hasArt',has_art,'link',link,'openIssues',open_issues) ORDER BY name,id) AS copies
		FROM candidates GROUP BY ` + groupBy
	// The total counts canonical titles, before the cursor or page limit.
	var total int
	countQuery := ctePrefix + ` SELECT count(*) FROM (SELECT 1 FROM candidates GROUP BY ` + groupBy + `) d`
	if err := s.pool.QueryRow(ctx, countQuery, args...).Scan(&total); err != nil {
		return domain.LibraryPage{}, fmt.Errorf("count library items: %w", err)
	}
	sort := q.Sort
	if sort == "" {
		sort = domain.LibrarySortAdded
	}
	if !domain.ValidLibrarySort(sort) {
		return domain.LibraryPage{}, fmt.Errorf("unsupported library sort")
	}
	var cursorKey, cursorID string
	if q.After != "" {
		afterSort, key, id, err := decodeLibraryCursor(q.After)
		if err != nil {
			return domain.LibraryPage{}, err
		}
		if afterSort != sort {
			return domain.LibraryPage{}, ErrBadLibraryCursor
		}
		cursorKey, cursorID = key, id
		// A title cursor names only its last item: titles are unbounded, so the title itself is read
		// back here. A row that has gone since the page was listed is a cursor that no longer applies.
		if sort == domain.LibrarySortTitle {
			err := s.pool.QueryRow(ctx, `SELECT title FROM inventory_items WHERE id=$1::uuid`, id).Scan(&cursorKey)
			if errors.Is(err, pgx.ErrNoRows) {
				return domain.LibraryPage{}, ErrBadLibraryCursor
			}
			if err != nil {
				return domain.LibraryPage{}, fmt.Errorf("read library cursor: %w", err)
			}
		}
	}
	outer, order := libraryOrder(sort, &args, cursorKey, cursorID)
	args = append(args, limit+1)
	query := ctePrefix + `, grouped AS (` + grouped + `)
	SELECT * FROM grouped d ` + outer + `
	ORDER BY ` + order + ` LIMIT $` + fmt.Sprint(len(args))
	rows, err := s.pool.Query(ctx, query, args...)
	if err != nil {
		return domain.LibraryPage{}, fmt.Errorf("browse library: %w", err)
	}
	defer rows.Close()
	page := domain.LibraryPage{Items: []domain.LibraryItem{}, Total: total}
	for rows.Next() {
		it, err := scanGroupedLibraryItem(rows)
		if err != nil {
			return domain.LibraryPage{}, fmt.Errorf("scan library item: %w", err)
		}
		page.Items = append(page.Items, it)
	}
	if err := rows.Err(); err != nil {
		return domain.LibraryPage{}, err
	}
	if len(page.Items) > limit {
		page.Items = page.Items[:limit]
		last := page.Items[limit-1]
		var key string
		switch sort {
		case domain.LibrarySortTitle:
			key = "" // read back from the row; see above
		case domain.LibrarySortYear:
			key = strconv.Itoa(last.Year)
		default:
			key = last.AddedAt.UTC().Format(time.RFC3339Nano)
		}
		cursor := encodeLibraryCursor(sort, key, last.ID)
		page.NextCursor = &cursor
	}
	return page, nil
}

// LibraryItem returns one item, whether or not it is in its Source's latest snapshot.
func (s *Store) LibraryItemByID(ctx context.Context, id string) (domain.LibraryItem, error) {
	if !domain.ValidUUID(id) {
		return domain.LibraryItem{}, ErrLibraryItemNotFound
	}
	var raw []byte
	it, err := scanLibraryItem(s.pool.QueryRow(ctx, `SELECT `+libraryItemColumns+`,i.details FROM inventory_items i JOIN library_sources src ON src.id=i.source_id WHERE i.id=$1 AND i.media_type IN ('movie','tv','album','game','audiobook')`, id), &raw)
	if errors.Is(err, pgx.ErrNoRows) {
		return domain.LibraryItem{}, ErrLibraryItemNotFound
	}
	if err != nil {
		return it, err
	}
	var details domain.LibraryDetails
	if json.Unmarshal(raw, &details) == nil && !details.Empty() {
		it.Details = &details
	}
	if it.MediaType != domain.MediaAlbum {
		return it, err
	}
	rows, err := s.pool.Query(ctx, `SELECT t.id::text,t.title,t.disc,t.position FROM inventory_items t JOIN inventory_items a ON a.source_id=t.source_id AND a.source_item_id=t.parent_source_item_id WHERE a.id=$1 AND t.media_type='song' AND t.parent_source_item_id<>'' ORDER BY t.disc,t.position,lower(t.title) LIMIT 500`, id)
	if err != nil {
		return domain.LibraryItem{}, fmt.Errorf("list album tracks: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var t domain.LibraryTrack
		if err := rows.Scan(&t.ID, &t.Title, &t.Disc, &t.Position); err != nil {
			return domain.LibraryItem{}, err
		}
		it.Tracks = append(it.Tracks, t)
	}
	return it, rows.Err()
}
