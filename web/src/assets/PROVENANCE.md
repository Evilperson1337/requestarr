# Bundled artwork and logo provenance

Every file in this directory and in `providers/` is listed here with its source and licence status. Anything not listed must not be added without an entry.

| File | Used for | Source | Licence status |
| --- | --- | --- | --- |
| `providers/*.svg`, `providers/navidrome.png` | Integration logos in Settings | See `providers/README.md` for each file's upstream and licence | Recorded there (simple-icons CC0; GPL-3.0 for the project logos) |
| `tmdb-attribution.svg` | TMDB attribution in the footer, as the TMDB API terms require | themoviedb.org logos and attribution page ("Primary long") | Provider-supplied; use is as the terms require |
| `signalluxe-mark.svg` | Not referenced by the app. The brand mark is drawn inline in `components/BrandMark.tsx`. | SignalLuxe design handoff (`references/requestarr-signalluxe-handoff/assets/`) | **Not verified.** Unused; kept only as a record. Candidate for removal. |
| `signalluxe-background.svg` | Sign-in and app background | SignalLuxe design handoff (`references/requestarr-signalluxe-handoff/assets/`) | **Not verified.** Treated as unlicensed. D045 requires a clean, licensed, standalone replacement; it is not yet provided. |

Open: replace `signalluxe-mark.svg` and `signalluxe-background.svg` with original or licensed artwork, and record the new source here. Until then they stay as they are, and this table says so.
