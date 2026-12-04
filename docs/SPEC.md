# Shelf — Cloud-Streaming Ebook Reader: Design Spec

Dec 3, 2026 · @Christopher Lester · Status: Draft for review

## Overview

Shelf is a free, installable web app (PWA) that reads ebooks straight from your own cloud folders and keeps nothing on the device except the books you are reading now. It is hosted as static files on GitHub Pages and has no server, no account and no store.

The problem: reading apps either lock books into their own ecosystem (Kindle, Apple Books, Play Books) or import copies into a private library (Koodo, BookFusion). Neither treats the folder you already keep in Google Drive as the library.

Guiding principles:

1. **The cloud is the library.** Your `Books/` folder is the source of truth. Shelf mirrors its folder tree and never writes to, moves, renames or deletes your books.
2. **Organize in the cloud, read in Shelf.** Folders are shelves. To reorganize, use Drive or OneDrive; Shelf picks up the change on next refresh.
3. **The device is a cache, not a home.** A book is downloaded when you open it, kept while you read it, and can be dropped when you finish. It is always one tap away from the source.
4. **No middleman.** The app talks to Drive or OneDrive directly from your browser. Your files and tokens never pass through a server we run.
5. **Feels native.** Full-screen, no browser chrome, no stray text selection, fast page turns, works offline.

## Goals and non-goals

v1 is a reader for one person across their own devices, with Google Drive first and OneDrive second.

**Goals (v1)**

- Connect one or more sources (Google Drive, then OneDrive), each pointed at a root folder such as `Books/`.
- Browse the source's folder tree as shelves, with covers, title and progress, in one Library screen with fuzzy search, filters and grouping by folder, author, topic, fiction or nonfiction and subject.
- Open EPUB, PDF, plain text and single-file HTML in the reader, with text selection and dictionary lookup.
- Download on open; read fully offline once downloaded.
- Downloaded books are "Checked out" and stay on the device until you tap Return to Shelf.
- Sync reading position across devices, stored in your own cloud account.
- Install on Android, Windows, Mac and Linux from one codebase. iPhone and iPad are not supported.

**Non-goals (v1)**

- Uploading, renaming, moving or deleting books. That happens in the cloud manager.
- A store, purchases or DRM-protected books.
- Highlights and notes. MOBI, AZW3, FB2 and comics (later).
- Changing book files or their embedded metadata. Corrections live only in Shelf's own index.
- Sharing books with other people.
- A server of any kind.

## Review of the concept

The concept is sound and simpler than most readers: a read-only window on folders you already own. Five points need a decision before building.

**What works**

- Read-only access removes the riskiest features (sync conflicts, accidental deletes) and keeps the app small.
- Folders as shelves means no library database to maintain or migrate.
- A static PWA on GitHub Pages costs nothing to host and one codebase covers every device.

**Points to decide**

1. **"Streaming" means download-on-open for most books.** An EPUB is a zip; the reader needs the whole file to paginate it. Shelf fetches the full file when you tap a book (a few seconds for a typical 1–5 MB EPUB) and caches it. Large PDFs can truly stream page by page, since Drive and OneDrive support byte-range downloads. Proposal: accept download-on-open as the model and show a progress bar.
2. **Google limits apps that browse your existing Drive folders.** Reading an existing `Books/` folder needs a restricted Google permission: an app registered by one developer gets an "unverified app" warning and a lifetime cap of 100 users until it passes Google's review and security assessment. Decision: each person sets Shelf up as their own private Google app (a free project and client ID, about 10 minutes), so the cap never applies. A no-setup Quick mode, limited to books added through Shelf, is the fallback. See Google access modes.
3. **Reading position needs somewhere to live.** With no server, Shelf saves progress in a hidden app-only folder in your own Google Drive (or OneDrive's equivalent). It never touches `Books/`, needs only a low-risk permission, and follows you to every device.
4. **Text selection: on for book text, off for the app itself.** Decision: in v1 you can long-press to select words in a book and look them up in a free dictionary. Buttons, menus and covers still can't be selected, so the app keeps its native feel. Highlights and notes stay out of v1.
5. **Covers cost a download.** Drive and OneDrive can't see inside an EPUB to show its cover. Shelf extracts the cover the first time a book is opened (or in a background pass on Wi-Fi), caches it, and shares it across devices through the same app folder. Until then, a generated cover shows title and author.

## User experience

Shelf has six screens; reading is never more than two taps from launch.

| Screen | What it shows | Main actions |
| --- | --- | --- |
| Home | Checked Out row (books on this device, last opened first), then each source as a card | Resume a book, open a source's Library |
| Library | One source's books: search field, Group by buttons (Folders, Author, Topic, Fiction/Nonfiction, Subject, None), filter chips and sort. Covers show a progress ring and a Checked Out badge | Search, group, filter, sort, drill into folders, pull to refresh, open book |
| Book details | Cover, title, author, year, subjects, folder, format, size, progress | Read, Return to Shelf, Fix match |
| Reader | The book, full screen. Tap the centre for the toolbar; tap or swipe the edges to turn pages; long-press a word to select it | Contents, font and theme, Define, mark finished, Return to Shelf |
| Checked Out | Every downloaded book with its size and total storage used | Return one, return all finished |
| Settings | Sources and Google setup, reading defaults, storage limit | Add or remove a source, sign out |

**Key flows**

1. **First run.** Welcome screen, then "Where are your books?" → "My Google Drive folder" → setup wizard (create your own Google project and client ID, paste it in) → Google sign-in → pick the root folder (`Books/`) → land on that shelf. Choosing "Just let me add books" skips setup and starts in Quick mode.
2. **Add another source.** Settings → Sources → Add → OneDrive (or a second Google account) → pick a root folder. Each source appears as its own card on Home; sources are never merged.
3. **Open a book.** Tap a cover. If it is on the device, it opens at once at your last position. If not, a progress bar fills while it downloads, then it opens.
4. **Read offline.** Downloaded books open with no connection. Folders you visited show from their last listing, with books that aren't downloaded greyed out.
5. **Finish a book.** At the last page, Shelf offers "Mark finished". The book stays checked out (on the device) until you tap **Return to Shelf**, in the reader, on its cover or in Checked Out. Returning removes only the local file; progress, cover and the finished mark stay, and it can be checked out again any time.

A book removed from the cloud disappears from its shelf on next refresh; if it was on the device, Shelf keeps the local copy until you close it, then removes it.

## Architecture

Shelf is a static single-page app: GitHub Pages serves the files once, and from then on the installed app runs entirely in your browser and talks directly to your cloud.

&#91;embedded content: architecture · app, adapters, your cloud\]

The source adapters are the only part that touches the network after install; everything above them works offline.

**Stack (proposed):** TypeScript, Vite, Svelte for the interface, Workbox for the service worker, foliate-js and PDF.js for rendering, idb-keyval for IndexedDB. Deployed by a GitHub Actions workflow on every push to `main`; free on a public repo. No client IDs or API keys are committed: each person supplies their own through the setup wizard.

## Sources

Every cloud provider sits behind one small adapter, so adding OneDrive (or, one day, Dropbox or WebDAV) means writing one adapter, not touching the reader. The first extra provider also needs the multi-source groundwork described under "Sources in v1.1".

```typescript
interface SourceAdapter {
  kind: 'gdrive' | 'onedrive' | 'dropbox' | 'webdav';
  signIn(): Promise<Account>;            // interactive, popup or redirect
  getToken(): Promise<string>;           // silent refresh where possible
  topFolder(): FolderRef;                // where the root-folder picker starts (e.g. My Drive)
  list(folder: FolderRef): Promise<Entry[]>;   // one level: folders + book files
  download(file: FileRef, opts?: { range?: [number, number]; onProgress?: (n: number) => void; signal?: AbortSignal }): Promise<Blob>;
  appData: {                            // hidden app-only folder for sync
    read(name: string): Promise<string | null>;
    write(name: string, body: string): Promise<void>;
    list(prefix: string): Promise<{ name: string; modified: string }[]>;  // e.g. all progress files
  };
}

interface Entry {
  id: string; name: string; kind: 'folder' | 'book';
  format?: 'epub' | 'pdf' | 'mobi' | 'azw3' | 'fb2' | 'cbz';
  size?: number; modified: string; version: string;  // etag or checksum
}
```

The root folder (`Books/`) is chosen once in Shelf's own folder browser, which starts at `topFolder()` and walks down with `list()`. It is the same for every provider and needs no provider picker or extra API key.

Only files with a supported extension are shown; everything else in the folder is ignored. A book's identity is `source id + file id`, so renaming or moving a book within the source keeps its progress.

| Provider | Sign-in (browser only) | Permissions requested | Listing and download | Notes |
| --- | --- | --- | --- | --- |
| Google Drive (v1) | Google Identity Services token flow; 1-hour tokens, renewed silently while signed in to Google | Read-only Drive (to browse `Books/`); app-data folder (for sync) | Drive API v3: list children of a folder ID; download with `alt=media`, byte ranges supported | Read-only Drive is restricted; own-project mode avoids the cap, Quick mode uses per-file access (see Google access modes) |
| OneDrive (v1.1) | Auth code with PKCE (MSAL.js or a small hand-written flow, to decide); refresh tokens kept in the browser, about 24 hours for browser-only apps | Read files; read/write the app folder | Microsoft Graph: `/children` of an item; `/content` returns a download URL that supports byte ranges | Works for personal and work accounts if the tenant allows it |
| Dropbox (idea, not scheduled) | OAuth with PKCE; long-lived refresh tokens | Read file content; app folder *or* full Dropbox, not both (see below) | Dropbox API `list_folder`, `download`, byte ranges supported | Same adapter shape; needs the app-folder decision first |
| WebDAV / Calibre-Web (idea, not scheduled) | Username and password or OPDS | n/a | PROPFIND / OPDS feed | For self-hosters; only servers that send CORS headers over HTTPS |

Sign-in tokens are stored per source in the browser (IndexedDB) and never leave the device. Signing out of a source deletes its tokens, its cached listings and any of its books on the device.

### Sources in v1.1 (notes, 4 Dec 2026)

**Primary targets:** Google Drive and OneDrive. Every other provider below is kept as an idea, not scheduled; the owner may pick one up if a need appears.

**Groundwork before a second source.** The adapter interface is provider-neutral, but v0.1–v0.5 assume a single Google source. Before OneDrive:

- A list of sources instead of one fixed `source`, each with its own id, account, sign-in and Reconnect state. The rest of the app asks the list for a source by id.
- Book and listing keys use the source id, not the provider kind (today they use `gdrive:`), so two accounts of the same provider never collide. Existing keys are migrated once.
- Auth state, the setup wizard and error mapping move behind the adapter (each provider brings its own wizard and its own error explanations).
- Settings → Sources lists every source with Add, Reconnect and Sign out; Home shows one card per source (see User flows). The Google-only section in Settings goes.
- Sync uses one *sync home* (the first source added; see Sync). Other sources' progress and covers sync through it.

**OneDrive.**

- Setup: each person registers a free app in the Azure portal (single-page application, Shelf's GitHub Pages address as redirect URI) and pastes its client ID, like Google own-project mode. A setup wizard with links and specific error messages, as for Google.
- Permissions: read files (`Files.Read`) and the app folder (`Files.ReadWrite.AppFolder`), plus sign-in basics (`offline_access`, `User.Read`). Nothing else.
- App folder: `/me/drive/special/approot`, hidden from the normal file view.
- Sign-in lifetime: Microsoft gives browser-only apps refresh tokens of about 24 hours. Silent renewal may not survive that (browsers increasingly block the hidden-frame renewal), so expect a Reconnect tap roughly once a day on each device. Measure this in real use before deciding it is acceptable.
- Open decision: MSAL.js (Microsoft's official library, sizeable dependency) or a small hand-written PKCE flow (no dependency, more code to own).

**Dropbox (idea).** Works fully in the browser with long-lived tokens and a free developer app. The catch: a Dropbox app gets *either* its own app folder (`Apps/Shelf/`) *or* the whole Dropbox, never both. Options, if it is ever built: (a) the library lives inside `Apps/Shelf/`; (b) full access, with sync data written to a visible folder outside the library (never inside it, see the read-only rule); (c) Dropbox can never be the sync home and always syncs through Drive or OneDrive.

**WebDAV and OPDS (idea).** Nextcloud, ownCloud, Synology, Koofr, Calibre-Web, Kavita. A browser app can only reach servers that allow it (CORS headers), and most don't by default; with no proxy, the user must configure their server. Plain `http://` servers at home are blocked from the HTTPS app. Needs a password stored on the device. Only for people who run and can configure their own server.

**Not possible or not worth it (as of Dec 2026).** iCloud Drive and Proton Drive: no public web API. Amazon Drive: shut down. Box: likely needs a server-side client secret for sign-in; check before considering. pCloud: may be possible but niche. MEGA: possible but needs a large encryption library.

## Google access modes

Shelf connects to Google Drive in two ways. The primary one has each person run Shelf as their own private Google app, so Google's 100-user cap and app review never apply to them.

|  | Your own Google project (primary) | Quick mode (fallback) |
| --- | --- | --- |
| Who it's for | Anyone keeping their library in Drive | People who want zero setup |
| Setup | About 10 minutes once; free, no credit card | None |
| What Shelf can see | Everything in the root folder you choose, e.g. `Books/` | Only books added through Shelf (Google's file picker or an upload) |
| Adding a book | Drop it in the folder in Drive; it appears on next refresh | Tap Add books in Shelf and pick one or many |
| Organizing | In Drive | In Drive (moving and renaming keep access) |
| Google permissions | Read-only Drive + hidden app folder | Per-file access + hidden app folder |
| Warning screen | Once, for your own app ("Google hasn't verified this app") | None |
| User cap | Not an issue: you are the only user | None |

**Setup wizard (primary mode).** On first launch Shelf asks "Where are your books?" Choosing "My Google Drive folder" opens a guided checklist, each step with a direct link and a screenshot:

1. Create a Google Cloud project (e.g. "My Shelf").
2. Turn on the Google Drive API and the Books API. Optionally create an API key (restricted to the Books API) for book-data lookups.
3. Set up the consent screen: External, an app name, your email; add yourself as a test user.
4. Create an OAuth client ID of type Web application, with Shelf's address (e.g. `https://yourname.github.io`) as an authorized JavaScript origin.
5. Paste the client ID into Shelf, sign in, click Advanced → Continue on Google's warning once, then pick your root folder.

Shelf tests the result and explains specific failures (a mistyped client ID, a missing origin, the Drive API not turned on) instead of showing a generic error.

**How it works underneath.** Everyone uses the same hosted app, but each sign-in goes through that person's own client ID. The ID is a public identifier, not a password; it is stored on the device. A new device needs it once: paste it, or scan a QR code shown in Settings on a device that's already set up.

**Switching modes.** Settings → Google Drive → "Use my own Google project" (or back). Google keeps each app's hidden folder separate, so a switch copies reading progress and covers from the old app folder to the new one before signing out of the old mode.

**OneDrive** follows the same pattern later: each person registers a free app in Microsoft's Azure portal and pastes its ID.

**Proposal:** ship own-project mode first (it is what you need), and Quick mode in v1.1 or when someone else needs it.

## Library and metadata

Shelf has one Library screen: your folders are just one way of grouping it, beside author, topic and subject, with one search and filter bar that works in every grouping.

**The Library screen**

- **Search.** One fuzzy text field over all book details: title, author, series, subject, year, publisher, ISBN and folder path. Book details only, never the text inside books (full-text search may come later as an "also search book text" toggle). Search always covers the whole library, with a "this folder only" option when you're inside a folder.
- **Group by.** Folders · Author · Topic · Fiction/Nonfiction · Subject · None.
  - *Folders* mirrors your source tree (`Books/Topics/Author`) and is the only drill-down grouping, with a back trail at the top.
  - *Author, Topic, Fiction/Nonfiction, Subject* show one scrolling list with section headers.
  - *None* shows every book in one sorted grid.
- **Filters** (chips, combinable): Checked Out, Unread, In progress, Finished, Fiction, Nonfiction, EPUB, PDF. Grouped by Folders, only folders containing matches are shown.
- **Sort:** title, author, year first published, recently added, recently read.
- **Defaults:** Folders on first launch; after that Shelf remembers your last grouping, filters and sort. New groupings (Series, Decade) can be added later as more buttons.

**How book data is gathered**, cheapest source first, each filling only the gaps left by the one before:

1. **Folder and file names.** `Books/History/Barbara Tuchman/The Guns of August.epub` already gives topic, author and title.
2. **The book's own metadata.** EPUBs carry title, author, publication date, subjects and often an ISBN. Shelf reads just that part of the file (typically tens of KB, using byte-range downloads), not the whole book.
3. **[Open Library](https://openlibrary.org/dev/docs/api/search).** Free, no key, run by the Internet Archive. Looked up by ISBN, or by title and author: first publication year, subjects, cover.
4. **Google Books.** Fills gaps, especially "Fiction" or nonfiction categories. Uses an API key from your own Google project, created as an optional step in the setup wizard; skipped if you don't add one.

**Fiction or nonfiction** is decided from subjects and categories: anything tagged with a fiction subject ("Fiction", "Science fiction", "Novels") is fiction; anything else with subjects is nonfiction; no data means "Unsorted".

**Where it lives.** Results go into a library index in the hidden app folder, so only one device does the work and the others just read it. The first scan runs in the background on Wi-Fi at a polite pace (about one lookup a second: roughly 15–20 minutes per 1,000 books); later refreshes only look at new or changed files.

**Your files are never changed.** Fix match (v1): if a lookup is wrong, tap Fix match on the book's details, pick the right result from Open Library or Google Books (or type the details yourself), and the correction is saved in Shelf's index, not in the book. Corrections sync to your other devices.

## Reading engine

Shelf uses two proven open-source renderers instead of writing its own: foliate-js for reflowable books and PDF.js for PDFs.

| Format | Renderer | v1 status | Notes |
| --- | --- | --- | --- |
| EPUB 2 and 3 | [foliate-js](https://github.com/johnfactotum/foliate-js) (MIT) | Yes | Engine behind the Foliate desktop reader and Readest. Paginated or scrolling; position saved as an EPUB CFI |
| PDF | [PDF.js](https://github.com/mozilla/pdf.js) (Apache 2.0) | Yes | Used directly, since foliate-js lists its PDF support as experimental. Can load page by page over byte ranges |
| MOBI, AZW3 (DRM-free) | foliate-js | Later | foliate-js reads both from a file blob |
| FB2 | foliate-js | Later | Low demand; free to add |
| CBZ comics | foliate-js | Later | Shown as fixed-layout pages |
| CBR, DJVU, TXT | none | No | Would need extra libraries |

**Reader features in v1:** paginated and scroll modes; tap zones and swipe to turn; table of contents; font family, size, line spacing and margins; light, sepia, dark and black themes; follows the system theme; a progress bar with percentage and time left in chapter; long-press a word to Define it; keep screen awake while reading; keyboard and volume-key paging where the platform allows.

**Safety:** foliate-js does not run JavaScript embedded in EPUBs, and the book is rendered in a sandboxed iframe, so a malicious book can't reach your sign-in tokens.

## On-device storage and offline

The device holds three things: the app itself, small metadata, and the book files you are reading. Only the book files take real space, and you control them.

| What | Where in the browser | Typical size | Kept until |
| --- | --- | --- | --- |
| App shell (HTML, JS, fonts) | Service worker cache | \~2–4 MB | Next app update |
| Folder listings, covers, progress | IndexedDB | \~50 KB per 100 books, plus \~30 KB per cover | Source removed or signed out |
| Book files | Origin Private File System (OPFS) | 1–5 MB per EPUB; PDFs and comics can be 50 MB+ | Removed by you or by a rule below |

**Each book on the device is in one of these states:**

1. **On the shelf** — listed in the library, not downloaded. Opening it needs a connection.
2. **Downloading** — progress shown on the cover; can be cancelled.
3. **Checked out** — downloaded; opens offline. Stays on the device until you return it.
4. **Finished** — marked done. Still checked out until you tap Return to Shelf.
5. **Returned** — local file deleted; progress, cover and finished mark kept. Back to "On the shelf".

**Return rules (Settings):**

- Auto-return when finished: off by default (finished books stay checked out).
- Storage limit: off by default. If you set one (e.g. 1 GB) and a new checkout would pass it, Shelf suggests returning the least recently opened finished books and asks before doing it.
- Nothing is ever returned without your say-so, and returning never touches the copy in your cloud.

**Freshness.** Each cached book records the file's version (checksum or etag). When online, opening it checks the version first; if the cloud copy changed, Shelf downloads the new one and keeps your position when the format allows.

**Durability.** On first download Shelf asks the browser for persistent storage, so the system doesn't silently clear books under storage pressure. If the browser says no, the app still works; a cleared book is simply downloaded again.

## Syncing progress across devices

Reading position syncs through a hidden app folder in your own cloud account, so there is still no server and nothing ever lands in `Books/`.

- **Where:** one *sync home*, the first source you add (normally your Google Drive). Google's app-data folder and OneDrive's app folder are invisible in the normal file view and readable only by Shelf.
- **What:** one small JSON file per book, named by its book ID, plus `settings.json` and a `covers/` folder of extracted thumbnails.

```json
{
  "book": "gdrive:1AbC...xyz",
  "title": "The Left Hand of Darkness",
  "position": "epubcfi(/6/14!/4/2/10:0)",
  "percent": 0.42,
  "finished": false,
  "updatedAt": "2026-12-03T23:41:07Z",
  "device": "Android phone"
}
```

- **When:** written a few seconds after you stop turning pages, when the reader closes, and when the app goes to the background. Read when a book opens and when Home loads.
- **Conflicts:** last write wins by `updatedAt`. If another device is more than a few pages ahead, Shelf asks: "You're further along on your Windows PC. Jump to page 212?"
- **Offline:** changes queue locally and upload on reconnect.

Books from a second source (say OneDrive) still sync through the one sync home, so you sign in to the sync home on every device. Settings can sync too (theme, fonts), with a per-device override for things like font size on a phone versus a tablet.

## Native feel

Shelf should be indistinguishable from an app-store app in daily use: no browser bars, no web-page gestures, instant response.

**Install and launch**

- Web app manifest with `display: standalone`, app icons (including maskable icons for Android), theme and background colours, and a launch splash screen.
- `viewport-fit=cover` with safe-area padding, so content clears the notch and home indicator.
- On desktop, the window-controls overlay puts the toolbar in the title bar.
- An in-app "Install Shelf" prompt on Android and desktop (Chrome and Edge).

**Behaviour rules (global CSS)**

```css
/* App chrome: behaves like a native app */
html, body {
  -webkit-user-select: none; user-select: none;      /* no selecting buttons, menus, covers */
  -webkit-touch-callout: none;                       /* no long-press link/image menu */
  -webkit-tap-highlight-color: transparent;          /* no grey tap flash */
  overscroll-behavior: none;                         /* no page bounce or browser pull-to-refresh */
  touch-action: manipulation;                        /* no double-tap zoom delay */
}
input, textarea { -webkit-user-select: text; user-select: text; }  /* search box works */
img { -webkit-user-drag: none; }

/* Book text (inside the reader iframe): selectable for dictionary lookup */
.book-content { -webkit-user-select: text; user-select: text; }
```

- Inside the book, long-press selects a word (drag the handles for a phrase). Shelf shows a small bar with **Define** and **Copy**.
- Define looks the word up in the [Free Dictionary API](https://dictionaryapi.dev) (free, no key, English, built on Wiktionary data) and shows the definition in a bottom sheet without leaving the page. If the service is down or you're offline, it offers a Wiktionary link instead.
- The browser's own context menu is suppressed everywhere except text fields.
- Pinch-zoom is off for the app but on inside PDFs.
- Pull-to-refresh is a custom gesture on shelves only.

**Motion and feedback**

- Screen changes use the View Transitions API (cover grows into the reader), with a plain fade where unsupported.
- Page turns respond in under 50 ms; the next and previous chapters are pre-rendered.
- Android back button and edge swipe go back one screen; Escape does the same on desktop.
- System fonts for the app interface; a small set of bundled reading fonts (e.g. Literata, Atkinson Hyperlegible) cached offline.
- Screen Wake Lock keeps the display on while reading.

## Privacy and security

Shelf never sees your books or tokens on a server because there is no server; everything runs between your browser and your cloud provider.

- **Least privilege.** Read-only access to files plus the app-only folder. Shelf cannot modify or delete anything in `Books/`, by design and by permission.
- **Tokens stay local.** Kept in IndexedDB on each device, never in URLs, never logged. Google tokens expire after an hour; OneDrive refresh tokens can be revoked from your Microsoft account.
- **Locked-down page.** A strict Content Security Policy allows only the app's own scripts plus Google's and Microsoft's sign-in and API hosts.
- **Sandboxed books.** Books render in a sandboxed iframe with scripts disabled.
- **No tracking.** No analytics, ads or third-party scripts in v1. Crash reports, if ever added, are opt-in.
- **Open source.** The code is public on GitHub, so anyone can check what it does with their account.
- **Sign out = clean slate.** Removing a source deletes its tokens, listings, covers and downloaded books from that device.

## Risks and platform caveats

The biggest risks are sign-in and setup, not reading: the Google setup wizard and browser-only sign-in are built and tested first.

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Google sign-in renewal: browser-only sign-in issues 1-hour tokens that renew silently while you stay signed in to Google | Occasional re-sign-in prompts if a browser blocks the silent renewal | Test on Android Chrome and desktop browsers in v0.1. No server fallback. iPhone and iPad are not supported, so Safari's stricter limits are out of scope |
| Full folder access needs a restricted Google permission | Unverified-app warning; \~100 users max without Google's review | Primary mode: each person uses their own Google project, so the cap never applies. Quick mode needs no setup and no review. Verification only if Shelf ever ships as one shared app |
| The browser may clear site storage when the device is low on space | A downloaded book disappears and must re-download | Request persistent storage (installed apps usually get it); sync means no progress is lost |
| Large PDFs on phones | Slow opening, memory pressure | Page-by-page loading with byte ranges; render only nearby pages |
| foliate-js is meant to be vendored, not installed from npm | Upstream fixes must be pulled by hand | Pin a commit in the repo, wrap it behind our own small reader interface |
| Odd folder contents (DRM files, huge archives, Google Docs) | Errors or clutter | Show only supported extensions; clear message for DRM-protected files |
| Provider API changes or quota limits | Listing or download breaks | Adapter layer isolates each provider; exponential back-off on rate limits |

Setup friction is the new risk: the 10-minute Google Cloud setup may stop less technical people. The wizard's links, screenshots and specific error messages are what make own-project mode usable, so it is built and tested as carefully as the reader.

Free services can change: Open Library and the Free Dictionary API are free, keyless and volunteer- or nonprofit-run. Shelf caches every result, keeps working without them (folder and file names still give title and author; Define falls back to a Wiktionary link), and keeps each one behind a small adapter so it can be swapped.

## Roadmap

Build the riskiest piece first: v0.1 exists to prove the setup wizard and Google sign-in work on Android and desktop, before any reader polish.

&#91;embedded content: roadmap · 4 phases, 3 gates\]

**Change, 4 Dec 2026:** basic PDF viewing moved into v0.1, because the owner's library is mostly PDFs and Gate 1 needs a week of real reading. It downloads the whole file (as for EPUB), shows one page per screen scaled to fit (turned like an EPUB) or, by a Pages/Scroll switch remembered per device, a vertical scroll fitted to the width, and has no zoom, saved position or offline copy yet; those stay in their original phases, and byte-range streaming stays in v1.0.

**Gate 1, 4 Dec 2026:** passed early on the owner's approval. Logs from Android and desktop showed one sign-in per device and every renewal working (silently on a tap, or with one Reconnect tap after the app had been closed). A day-8 check covers Google's 7-day limits for apps in Testing.

**v0.5 decisions, 4 Dec 2026:** bundle two reading fonts (Literata, Atkinson Hyperlegible); a temporary "Remove all downloaded books" in Settings until Return to Shelf arrives in v1.0; a "Continue reading" row at the top of the Library until the Home screen exists; table of contents for EPUBs; optional "dark pages" (inverted) for PDFs, off by default; covers for books not yet downloaded use Drive's thumbnails if that fits the no-server and CSP rules, otherwise title cards until v1.0. (Outcome: title cards. Google documents Drive thumbnail links as short-lived and not meant for web pages, and using them would loosen the CSP.)

**More v0.5 decisions, 4 Dec 2026:** a List/Covers switch in the Library, remembered per device; a Contents sheet for PDFs, listing the PDF's own bookmarks when it has them, plus Go to start and Go to page for every PDF; EPUB pages with nothing on them are turned past automatically, with a "Show blank pages" switch in Settings (off by default). PDF pinch-zoom stays out for now (fit to page is kept). PDF Text view, planned for v0.6 or later (the owner decides after a week of use): on first open a device extracts the PDF's text, rebuilds paragraphs, headings and contents, and writes an EPUB; it checks while converting (scanned pages, unreadable text, columns, pictures, tables) and reports what won't come out well; the EPUB is stored in the app folder so other devices download it instead of converting again, and Shelf keeps only the EPUB on the device.

**TXT and HTML, 4 Dec 2026:** plain text and single-file HTML open like EPUBs (themes, fonts, paging, contents, position sync, offline). Text files: encoding detected (UTF-8, UTF-16 or Windows-1252); blank lines separate paragraphs; lines such as "Chapter 7" start sections and make the contents list. HTML: scripts, styles, forms and embedded frames are removed so reading themes apply; pictures stored as separate files, or on the web, are not shown. Covers are title cards.

**Import, 4 Dec 2026 (considered, unlikely; not scheduled):** the owner may reconsider after using the app for a while. If built, it would fit v1.0 or later, next to Return to Shelf and Checked Out. Importing keeps a book on this device only; Shelf never uploads. On desktop, drag book files onto Shelf or use Import (a file picker); on Android, share files to Shelf from Files, Downloads or a browser (installed app only). Unsupported files are refused with a short message. The book opens at once and lives under "On this device" (a Library shelf, also listed in Checked Out); its position is saved but does not sync yet. Shelf offers "Add to your library → Open Books/ in Drive", which opens the root folder in Drive in a new tab for you to drag the file in. On the next refresh Shelf matches the import to the new Drive file (by size and checksum, or by name and size if MD5 would need a dependency), moves it onto its shelf, keeps its position, and syncs it from then on. Returning an import that isn't in Drive yet deletes it from the device for good, so Shelf warns first and offers the Drive link again. "Open with Shelf" on desktop (file handlers in Chrome and Edge) is optional.

**Books from a web page, 4 Dec 2026: not possible.** A browser app can only read another site's pages or files if that site allows it (CORS), and most don't (the B4X booklets page and its zip don't). Working around that needs a proxy server, which Shelf will never have. To update a book that changes upstream, replace the file in Drive (upload with the same name and choose Replace, or Manage versions → Upload new version): the file ID stays the same, so Shelf keeps the position and downloads the new version on next open (see Freshness).

**Word by word, 4 Dec 2026 (considered; not scheduled):** an optional reading mode that shows one word at a time in the middle of the screen at a speed you set (known as RSVP, Rapid Serial Visual Presentation). It works for EPUB, TXT, HTML and PDFs that contain text; scanned PDFs have no text, so the mode is unavailable for them. If built, it would fit v1.0 or later; the owner decides after using the app.

- **Start and stop:** start it from the reader's menu and it begins at the current position. Leaving it returns to the normal reader on the same word, and that position syncs like any other.
- **Display:** each word is placed so that one letter, about a third of the way in, always sits at the same spot on screen and is shown in the theme's accent colour, so your eyes never move. It uses the reader's theme and font.
- **Timing:** speed runs from 200 to 700 words per minute, in steps of 25, and is remembered per device. It starts a little slower for the first few seconds. Long words, commas and sentence ends stay on screen longer, and paragraph and chapter breaks pause longer still.
- **Controls:** tap to pause or resume. When paused, Shelf shows the current sentence with the word highlighted, plus Back one sentence and Back one paragraph. Swipe up or down, or use the arrow keys on desktop, to change speed while reading. The screen stays awake.
- **What it skips:** footnotes, image captions and code blocks are left out. A table shows a short "Table: tap to view" note instead of being read word by word.
- **How it works:** EPUB, TXT and HTML text comes from the same pages foliate-js shows, split into words with the browser's built-in `Intl.Segmenter`, which also handles languages without spaces. PDF text comes from PDF.js. Shelf drops repeated page headers and footers and rejoins words hyphenated across lines. In PDFs with several columns, the word order may still be wrong.
- **Limits:** no new dependency. It works offline on downloaded books.
- **Look:** keep the design plain and generic, with no styling copied from Spritz or other apps.

**Sources for v1.1, 4 Dec 2026:** Google Drive and OneDrive are the primary targets; OneDrive comes after the groundwork for more than one source. Dropbox, WebDAV and OPDS stay as ideas, not scheduled; iCloud Drive, Proton Drive and Amazon Drive are not possible. Details, open decisions (MSAL.js or a hand-written flow; whether a daily OneDrive Reconnect is acceptable; Dropbox app-folder option) and the reasons are under Sources → "Sources in v1.1".

Each gate is a go/no-go check: if Gate 1 fails, the setup and sign-in flow is reworked before anything else is built. Phases are sized by scope, not dates; dates can be set once the open questions below are answered.

## Decisions and open questions

Your review on 3 Dec 2026 settled the first round; three smaller questions remain before the spec is final.

| Question | Decision |
| --- | --- |
| Name | Shelf |
| Target devices | Android and desktop (Windows, Mac, Linux). iPhone and iPad are not supported; Apple's limits on web apps are not worked around. Why, as of Dec 2026: every iOS browser must use WebKit; Safari blocks the Google cookies that silent token renewal needs, so sign-in would be asked for about every hour; Safari clears a site's storage after 7 days without a visit (home-screen apps are exempt but keep separate storage, and the Google sign-in window is unreliable there); there is no install prompt; and Apple's web-app support has shifted (home-screen apps were briefly removed in the EU in 2024). Each fix would need a server or Safari-only workarounds. Revisit if Apple lifts these limits |
| Formats in v1 | EPUB, PDF, plain text (`.txt`) and single-file HTML (`.htm`, `.html`, `.xhtml`) |
| Library organization | Folders as you keep them (`Books/Topics/Author`), in one Library screen with fuzzy search over book details, filters, and grouping by folder, author, topic, fiction or nonfiction, and subject, using free book-data services (see Library and metadata) |
| Book-data sources | Open Library (no key) and Google Books (optional API key from your own project) |
| Fixing wrong matches | Fix match is in v1 |
| iPhone sign-in helper | Dropped. No server pieces of any kind |
| After finishing a book | Stays on the device. Downloaded books are "Checked out"; a Return to Shelf button removes the local copy |
| Text selection | On in v1 for book text, with free dictionary lookup. No highlights or notes |
| Stack | TypeScript, Vite, Svelte (see Architecture) |
| Domain and cost | Default GitHub Pages address. Shelf must cost its maker nothing to run |
| Development | Moves to Claude Code only after you approve this spec |

**Still open**

None. All review questions are settled; the spec awaits final approval.
