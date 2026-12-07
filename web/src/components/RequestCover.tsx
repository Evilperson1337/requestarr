import type { RequestItem } from '../api'

export const requestMediaLabel: Record<RequestItem['MediaType'], string> = {
    movie: 'Movie', tv: 'TV', album: 'Album', song: 'Song', game: 'Game', audiobook: 'Audiobook',
}

// A request's cover: its artwork when it has any, else a plain tile naming the media type.
export function RequestCover({ req }: { req: Pick<RequestItem, 'Title' | 'MediaType' | 'ArtworkURL' | 'ArtworkKind'> }) {
    if (req.ArtworkURL) return <img src={req.ArtworkURL} alt={`Artwork for ${req.Title}`} className={`art small${req.ArtworkKind === 'square' ? ' square' : ''}`} />
    return <span className="artPlaceholder" aria-hidden="true">{requestMediaLabel[req.MediaType]}</span>
}
