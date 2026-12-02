# Bundled artwork and logo provenance

Every file in this directory and in `providers/` is listed here with its source and licence status. Anything not listed must not be added without an entry.

| File | Used for | Source | Licence status |
| --- | --- | --- | --- |
| `providers/*.svg`, `providers/navidrome.png` | Integration logos in Settings | See `providers/README.md` for each file's upstream and licence | Recorded there (simple-icons CC0; GPL-3.0 for the project logos) |
| `tmdb-attribution.svg` | TMDB attribution in the footer, as the TMDB API terms require | themoviedb.org logos and attribution page ("Primary long") | Provider-supplied; use is as the terms require |
| `auth/left.webp` | Sign-in backdrop, left edge (`AuthScreen`, `.authArt`) | Approved Obsidian sign-in V3 prototype: `references/Requestarr-Obsidian/reference/signin-v3/left.webp`. The bundled file is that image with the prototype's tint baked in (brightness 1.16, saturation 1.08, sRGB, re-encoded WebP quality 95), so the page needs no CSS filter. The original is the source of record. | Supplied by the project owner as approved design artwork in the Obsidian handoff. The owner has confirmed the rights to ship it (2026-12-01). |
| `auth/right.webp` | Sign-in backdrop, right edge (`AuthScreen`, `.authArt`) | Approved Obsidian sign-in V3 prototype: `references/Requestarr-Obsidian/reference/signin-v3/right.webp`. Tint baked in as for `auth/left.webp`; the original is the source of record. | As for `auth/left.webp`: owner-confirmed rights (2026-12-01). |

Removed 2026-12-02: `signalluxe-mark.svg` and `components/BrandMark.tsx` (the SignalLuxe emblem) were unreferenced and their licence was never verified. The sign-in backdrop is the Obsidian artwork above, with the owner's confirmation of rights recorded on 2026-12-01.
