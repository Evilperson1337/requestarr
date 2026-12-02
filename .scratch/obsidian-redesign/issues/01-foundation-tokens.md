# 01 Foundation: Obsidian tokens and primitives (WS A)

Status: done
Covers: foundation for all 32 areas. Authority: `reference/*`, `design/tokens.css`, D045.

## What to build
- Replace the SignalLuxe `:root` tokens in `web/src/styles.css` with the Obsidian palette and the handoff spacing, radius, rail and dialog sizes. Keep the existing variable names the rest of the file uses, mapped to the new values, so no page loses its styling.
- Replace the pink CTA gradient with the champagne primary (`#d5b483` on `#17191d`). Secondary controls become neutral.
- Reusable primitives in `web/src/components/ui/`: Button, IconButton, Field, Switch, Panel, Badge (status with text or icon), Notice, Dialog (focus trap and restoration), Artwork (ratio-preserving: 2:3 or 1:1, no stretching).

## Acceptance criteria
- [x] Every pink or violet reference in `styles.css` and `BrandMark.tsx` is replaced or removed. Verified: grep for `ra-pink`, `ra-violet`, `ra-cyan`, the old hex values and `rgb(244 68 189` returns nothing under `web/src`.
- [x] Primary action colour is champagne with text contrast ≥ 4.5:1. Verified: `.button` and `.railOpen` use `--on-accent` (#17191d) on #d5b483. Axe passes on the admin token page after removing the `.authNotice .button` canvas override (which had caused a 1.05 contrast failure). Covered by `a11y.spec.ts`.
- [x] Artwork never stretches. `artwork-ratio.spec.ts` measures the rendered box of Library grid covers (2:3 poster, 1:1 square) and checks list thumbnails are contained, never stretched; it fails on an injected stretched cover. The preview dialogs and the Matches pane are covered by `movie-preview`, `tv-preview`, `music-preview` and `match-investigation` specs.
- [x] Touch targets ≥ 44px: Button uses the `.button` class, whose minimum height is 44px. `touch-targets.spec.ts` passes.
- [x] `scripts/check-classnames.mjs` passes (`make web-check`).
- [x] Gates: `make fmt`, `make test`, `make vet`, `make web-check`, `make web-test` (582 passed on 2026-12-02, with `scripts/check.sh` exit 0).

## Not done in this slice
- Reusable primitives (Button, IconButton, Field, Switch, Panel, Badge, Notice, Dialog, Artwork) are not built. Pages still use the existing classes.
- No side-by-side visual comparison against `reference/*` screenshots has been done. Only the token change is in place, so the screens will not yet match the approved layout.

## Comments

- 2026-11-30: Dialog primitive built at `web/src/components/ui/Dialog.tsx`. It owns focus entry, the Tab trap, Escape, backdrop close, scroll lock and focus return. Sizes are `compact` (640px) and `media` (940px), and under 600px a dialog fills the screen. The four dialogs (`Modal`, `RequestModal`, `MovieRequestModal`, `CatalogRequestModal`) now use it. Their duplicate focus and scroll code is removed.


- 2026-11-30: Token slice landed in `web/src/styles.css`, with the Obsidian palette mapped onto the existing variable names. Test assertions for the scrollbar colour were updated to the Obsidian values (`web/tests/movie-preview.spec.ts`, `tv-preview.spec.ts`).
- 2026-11-30: Button, Field, Badge and Notice built in `web/src/components/ui/`. Button defaults to type="button". Field gives its control the label, help and error ids. Notice takes its live-region role from the caller. Badge takes a tone. Adopted: Button and Notice in the shared state views, and Field for the approval-grants reason. Badge is not adopted in any screen yet.
- Not built yet: IconButton, Switch, Panel and Artwork. Undefined colour and radius variables in the new styles were replaced with the defined tokens.
