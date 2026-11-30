# Mundtlig: full-screen picture is cropped — fix + zoom controls

Page: https://m-samhoury.github.io/pd3-reading-vocab/mundtlig.html (open a topic, tap the picture sheet).

## Bug and root cause

Source: `src/templates/mundtlig.html` (built into `mundtlig.html` by `src/scripts/build_oral.py`).

- CSS line ~86: `figure.pic.big { position: fixed; inset: 0; display: grid; place-items: center; overflow: auto; padding: 16px }`
- CSS line ~87: `figure.pic.big .picbtn { max-width: min(900px, 100%) }`, and `figure.pic img { width: 100%; height: auto }`
- JS `picture(key)` (~line 793) only toggles the `.big` class.

The picture sheets in `oral/pics/*.jpg` are portrait (721 × 1000). In the overlay the image is sized by **width**
(up to 900 px), so it is ~1250 px tall — taller than any laptop or phone screen. And because the grid **centres** the
too-tall content (`place-items: center`) inside an `overflow: auto` box, the part that overflows at the top is in
negative scroll space and can never be scrolled to. Result: the top (situation A) and the bottom are cut off.
There is no way to zoom in or out.

## Target behaviour

1. Tap the picture → a full-screen viewer opens and the **whole** picture is visible ("fit": scaled so both width
   and height fit the viewport minus a small toolbar and padding). Works at 360 px phones up to 1920 px desktops,
   portrait and landscape.
2. A toolbar (top or bottom, always visible, ≥ 44 px tap targets, aria-labels, Danish first with English via the
   existing `t()` i18n): **−** (zoom out), **percentage / Tilpas (Fit)** (reset to fit), **+** (zoom in), **✕** (close).
3. Zoom range: fit … 400 %, steps of ×1.25. Zoom keeps the point under the cursor/centre still.
4. When zoomed in, the picture can be panned in every direction to every edge (top-left corner included):
   mouse drag, touch drag, scroll wheel / trackpad scroll.
5. Ctrl/⌘ + wheel and trackpad pinch zoom; on touch screens two-finger pinch zooms (do not let the browser
   page-zoom instead). Double-click / double-tap toggles fit ↔ 200 %.
6. Keyboard: `+`/`=` zoom in, `-` zoom out, `0` fit, `Escape` closes. Focus moves into the viewer on open and back
   to the picture button on close. Body scroll is locked while open.
7. Tap on the empty backdrop (not on the picture) closes, as now. Tapping the picture itself no longer closes
   (it would fight with pan/double-tap) — the ✕ button and Escape do.
8. Light and dark theme both readable (toolbar uses the existing `--sheet`, `--ink`, `--rule` tokens).

## Implementation steps

1. **Viewer markup.** Replace the `.big` class toggle with a single reusable viewer: a native `<dialog class="pv">`
   (gives top layer, so the old `.side.zoomed` z-index workaround and the stacking-context bug go away) containing
   a toolbar and a scroll box `.pv-stage` (`overflow: auto; touch-action: none` while pinching) with the `<img>`
   inside a wrapper.
2. **Centring without the overflow trap.** In `.pv-stage` centre with `margin: auto` on the wrapper (flex/grid with
   `margin: auto` keeps overflow reachable), never `place-items/align-items: center` on overflowing content.
3. **Fit computation.** On open and on `resize`, compute `fit = min(stageW / naturalW, stageH / naturalH)` (wait for
   `img.decode()`/`load`). Set the image's explicit `width`/`height` in px = natural × scale (not CSS `transform`), so
   native scrolling pans and scroll extents are always correct.
4. **Zoom about a point.** `setScale(next, cx, cy)`: remember the image point under (cx, cy) as a fraction, apply the
   new size, then set `scrollLeft/scrollTop` so that point stays under (cx, cy). Clamp to [fit, 4]. Update the % label
   and disable − at fit / + at max.
5. **Input.** Buttons; `wheel` with `ctrlKey` (covers trackpad pinch) → zoom, `preventDefault`; plain wheel → native
   scroll. Pointer events: one pointer drag → pan via scrollLeft/Top (mouse and touch); two pointers → pinch scale
   from the distance ratio around the midpoint. `dblclick` and a manual double-tap (two taps < 300 ms) → toggle.
   Keyboard handler on the dialog.
6. **Wire it up.** `picture(key)` keeps the thumbnail button; its click calls `openViewer(src, alt)`. Remove the old
   `figure.pic.big` / `.side.zoomed` CSS, the backdrop click on the figure, and the global Escape handler for `.big`.
   Keep the thumbnail layout (incl. the ≤ 959 px cropped preview, line ~232) unchanged.
7. **Optional, same viewer:** the word pictures in Emneord (`vdialog(w)`, `.vdlg`, max 320 px) can open the same
   viewer with the credit/source line kept under the toolbar. Do it only if it is a small change; otherwise leave it.
8. **i18n strings** in the `t()` table next to `o3.pic.zoom`: zoom in / zoom out / fit / close (Danish + English).
9. **Build:** `python3 src/scripts/build_oral.py --no-pics` (only the template changes).
10. **Tests:** update the `== picture zoom ==` block in `src/scripts/test-oral.mjs` to the new viewer and add checks,
    for viewports 375×812, 390×844 landscape (844×390), 768×1024, 1280×720, 1440×900, 1920×1080, light and dark:
    - after open, the image rect is fully inside the viewport (top ≥ 0, left ≥ 0, bottom ≤ innerHeight, right ≤ innerWidth)
      and fills at least one dimension (≥ 90 % of stage width or height);
    - **+** twice → image larger; `scrollTop = 0; scrollLeft = 0` really shows the image's top-left corner
      (image rect top/left ≥ stage rect top/left − 1); scrolling to the max shows the bottom-right corner;
    - **Tilpas** → back to the fit size; − is disabled at fit;
    - Escape and ✕ close it, body scroll restored, focus back on the picture button;
    - backdrop click closes; no console errors.
    Run `node src/scripts/test-oral.mjs` (needs Google Chrome) — all checks must pass.
11. **Manual check in the browser pane:** `.claude/launch.json` in the PD3 project has a `site` config (python
    http.server on port 8765 serving this repo). Open `mundtlig.html#q/2024s-B-2/2`, screenshot the viewer at
    mobile (375×812) and desktop, fitted and zoomed, light and dark.

## Done when

- The whole picture sheet is visible on open on phone, tablet and desktop; zoom in/out/fit and pan reach every edge.
- `node src/scripts/test-oral.mjs` passes; screenshots taken.
- Work is committed on a branch, pushed, and a PR opened on m-Samhoury/pd3-reading-vocab. Do **not** merge
  (merging publishes to GitHub Pages) — the user decides.
