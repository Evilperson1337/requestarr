package jellyfin

import (
	"context"
	"fmt"
	"io"
	"mime"
	"net/http"
	"net/url"
	"regexp"

	"github.com/evilperson1337/requestarr/internal/inventory"
)

const maxArtwork = 4 << 20

var (
	// Jellyfin item IDs are GUIDs. Image tags are hexadecimal content versions.
	itemIDPattern     = regexp.MustCompile(`^(?:[a-fA-F0-9]{32}|[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12})$`)
	imageTagPattern   = regexp.MustCompile(`^[a-fA-F0-9]{32,64}$`)
	artworkRefPattern = regexp.MustCompile(`^((?:[a-fA-F0-9]{32}|[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12})):([a-fA-F0-9]{32,64})$`)
)

var _ inventory.ArtworkSource = (*Client)(nil)

// primaryArtworkRef returns a constrained reference only when Jellyfin reports
// a Primary image for the item.
func primaryArtworkRef(itemID, imageTag string) string {
	if !itemIDPattern.MatchString(itemID) || !imageTagPattern.MatchString(imageTag) {
		return ""
	}
	return itemID + ":" + imageTag
}

// Artwork fetches the item's Primary image through the configured Jellyfin
// server. The reference cannot name an arbitrary URL or endpoint.
func (c *Client) Artwork(ctx context.Context, ref string) (inventory.Artwork, error) {
	parts := artworkRefPattern.FindStringSubmatch(ref)
	if len(parts) != 3 {
		return inventory.Artwork{}, fmt.Errorf("invalid Jellyfin artwork reference")
	}
	q := url.Values{
		"tag":       {parts[2]},
		"maxWidth":  {"360"},
		"maxHeight": {"540"},
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, c.baseURL+"/Items/"+parts[1]+"/Images/Primary?"+q.Encode(), nil)
	if err != nil {
		return inventory.Artwork{}, fmt.Errorf("create Jellyfin artwork request")
	}
	req.Header.Set("Authorization", fmt.Sprintf("MediaBrowser Token=%q", c.apiKey))
	req.Header.Set("Accept", "image/*")
	req.Header.Set("User-Agent", userAgent)
	resp, err := c.http.Do(req)
	if err != nil {
		return inventory.Artwork{}, fmt.Errorf("Jellyfin artwork request failed")
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return inventory.Artwork{}, fmt.Errorf("Jellyfin artwork returned HTTP %d", resp.StatusCode)
	}
	contentType, _, err := mime.ParseMediaType(resp.Header.Get("Content-Type"))
	if err != nil || (contentType != "image/jpeg" && contentType != "image/png" && contentType != "image/webp") {
		return inventory.Artwork{}, fmt.Errorf("Jellyfin artwork is not an image")
	}
	data, err := io.ReadAll(io.LimitReader(resp.Body, maxArtwork+1))
	if err != nil || len(data) == 0 || len(data) > maxArtwork {
		return inventory.Artwork{}, fmt.Errorf("Jellyfin artwork unreadable or too large")
	}
	return inventory.Artwork{ContentType: contentType, Data: data}, nil
}
