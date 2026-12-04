# CLAUDE.md — Shelf

Shelf is a free, installable web app (PWA) that reads ebooks straight from the user's own cloud folders (Google Drive first, OneDrive later). The cloud folder is the library; the device only holds books that are "checked out". It is hosted as static files on GitHub Pages, with no server, no accounts and no cost to run.

## Source of truth

- **`docs/SPEC.md` is the design spec and wins every disagreement.** Read the relevant sections before starting any task.
- If the spec is silent or unclear, ask before deciding. Don't invent product behaviour.
- When a decision changes during development, propose the spec update and apply it only once the owner approves.
- The two diagrams in SPEC.md were exported as placeholders (`[embedded content: …]`). Their content is summarised under "Architecture" and "Roadmap" below.

## Hard rules

1. **No server code of any kind.** No backend, serverless functions, proxies or databases. Everything runs in the browser and talks directly to the cloud provider.
2. **Costs the owner nothing.** No paid services, paid APIs or custom domain. Default GitHub Pages address only.
3. **Never modify the user's books.** Shelf only reads the library folder: never upload, rename, move or delete there. The only writes go to the provider's hidden app-data folder (progress, covers, library index, settings).
4. **Google permissions (own-project mode):** `drive.readonly` (browse the library) and `drive.appdata` (sync). Quick mode, later: `drive.file` and `drive.appdata`. Request nothing else.
5. **OAuth client IDs are supplied by each user at runtime** through the setup wizard and stored on the device. Never commit a client ID or API key.
6. **Targets:** Android (Chrome) and desktop (Chrome and Edge on Windows, Mac and Linux). iPhone and iPad are not supported; don't add Safari- or iOS-specific workarounds.
7. **v1 formats:** EPUB, PDF, plain text (`.txt`) and single-file HTML (`.htm`, `.html`, `.xhtml`). TXT and HTML were added on 4 Dec 2026 and are shown with foliate-js like EPUBs.
8. **Build only the current roadmap phase.** Don't build ahead.
9. **Ask before adding a dependency.** Prefer small, well-maintained, permissively licensed libraries.
10. **No analytics, tracking or third-party scripts.**

## Stack

- TypeScript, Vite, Svelte
- `vite-plugin-pwa` (Workbox) for the service worker and manifest
- Rendering: foliate-js for EPUB, vendored in `vendor/foliate-js` at a pinned commit (it isn't published as a stable npm package); `pdfjs-dist` for PDF
- Storage: OPFS for book files; IndexedDB (idb-keyval) for listings, covers, progress and tokens
- Google Identity Services (browser token flow) and the Drive API v3
- Book data: Open Library (no key) and Google Books (optional user API key). Dictionary: Free Dictionary API (dictionaryapi.dev), with a Wiktionary link as fallback
- Tests: Vitest for logic. Add browser tests later if needed
- Deploy: GitHub Actions builds on every push to `main` and publishes to GitHub Pages. Vite's `base` must match the repo name (e.g. `/shelf/`)

## Architecture (text version of the spec diagram)

```
GitHub Pages ──(install and updates)──▶ Shelf PWA on the device
  App screens      Home · Library · Book details · Reader · Checked Out · Settings
  Reading engine   foliate-js (EPUB, TXT, HTML) · PDF.js (PDF)
  Library service  folder listings, metadata index, covers, progress, return rules
  On-device storage                 Source adapters ──▶ Google Drive: Books/ (read-only)
    OPFS: checked-out book files      Google Drive        Google Drive: hidden app folder
    IndexedDB: listings, progress     OneDrive (later)    OneDrive: Books/ (later)
    Cache: app shell
```

- The source adapters are the only code that touches the network after install; everything above them works offline.
- Every provider implements the `SourceAdapter` interface in SPEC.md ("Sources"). Nothing outside `src/lib/sources/` should know which provider it is talking to.
- Suggested layout: `src/lib/sources/` (adapters), `src/lib/library/` (index, metadata, search), `src/lib/reader/` (foliate-js and PDF.js wrappers), `src/lib/storage/` (OPFS and IndexedDB), `src/lib/sync/` (app-folder sync), `src/routes/` or `src/screens/` (UI).

## Roadmap (text version of the spec diagram)

| Phase | Scope | Gate to pass before the next phase |
| --- | --- | --- |
| v0.1 Prove the risk (done) | Setup wizard (paste your own client ID), Google sign-in, list `Books/` folders, open one EPUB, basic PDF viewing (whole-file download, paged fit-page or vertical scroll, no zoom; added 4 Dec 2026 so the Gate 1 week is real use), installable app shell | Gate 1: sign-in and setup hold up for a week of real use on Android and desktop. **Passed early on the owner's approval, 4 Dec 2026**, from logs on both devices; a day-8 sign-in check (Google's 7-day limits for apps in Testing) is still to do |
| **v0.5 Read for real** (current) | Library with covers, reader with themes and fonts, download on open, offline reading, progress sync, TXT and HTML books | Gate 2: two weeks of daily use |
| v1.0 Feels native | Gestures, text selection with Define, Return to Shelf and return rules, fast PDFs (byte ranges), Library search, grouping and filters with Open Library and Google Books metadata, Fix match, install prompts | Gate 3: stable on all target devices |
| v0.6 or later (not scheduled) | PDF Text view: convert a PDF to an EPUB on the device, with a quality report, and share it through the app folder. The owner decides after a week of use | — |
| Import (considered, unlikely; not scheduled) | Drag-and-drop, file picker and Android share to Shelf: the book stays on the device, with a link to open `Books/` in Drive so the user adds it there. Shelf never uploads. Owner may reconsider after using the app | — |
| Word by word (considered; not scheduled) | One word at a time at a set speed, with a fixed focus letter, variable timing, tap to pause with the sentence shown, and the same position as the normal reader. The owner decides after using the app | — |
| v1.1 and later | Multi-source groundwork, then OneDrive (with Google Drive, the primary targets); Quick mode, highlights, comics. Dropbox and WebDAV/OPDS kept as ideas, not scheduled (see SPEC.md "Sources in v1.1") | — |

## Working style

- Start each phase with a short plan for the owner to approve before writing code.
- Keep changes small and reviewable; commit in logical steps with clear messages.
- The owner tests on a real Android phone and a desktop browser. Say exactly what to try after each change.
- Native feel matters (see "Native feel" in SPEC.md): no selectable chrome, no browser gestures, fast page turns.
