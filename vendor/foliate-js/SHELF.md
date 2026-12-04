# foliate-js (vendored)

- Upstream: https://github.com/johnfactotum/foliate-js
- Pinned commit: `78914aef4466eb960965702401634c2cb348e9b1` (2026-05-01)
- License: MIT (see `LICENSE`)

## What was copied

All top-level `.js` modules plus `vendor/zip.js` and `vendor/fflate.js`, unchanged.

## What was left out

- `pdf.js` and `vendor/pdfjs/` (about 13 MB). Shelf renders PDFs with `pdfjs-dist` (from v0.5). `view.js` still lazily imports `./pdf.js`; `vite.config.ts` points that import at a stub.
- `reader.html`, `reader.js`, `ui/`: the upstream demo app.
- `tests/`, `rollup/`, build and lint configs.

## Updating

1. Pick a new upstream commit and download its tarball.
2. Copy the same files over, and leave out the same ones.
3. Update the commit above, then run `npm run check`, `npm test` and `npm run build`, and open an EPUB.

Only `src/lib/reader/` imports from here.
