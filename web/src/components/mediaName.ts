const mediaLabels: Record<string, string> = { movie: 'Movie', tv: 'TV show', album: 'Album', song: 'Song', game: 'Game', audiobook: 'Audiobook' }
export const mediaName = (type: string) => mediaLabels[type] ?? type
