# Shelf

**Read the ebooks you already keep in your own cloud, on any device, with no store and no lock-in.**

Shelf is a free, installable web app that turns a folder in your Google Drive (say, `Books/`) into a library. Browse it, open a book, and read. Books you open are kept on the device for offline reading, and your place follows you between devices. Your books stay in your Drive, untouched.

- **Live app:** https://hightechforms.github.io/shelf/
- **Status:** v0.5 "Read for real", in daily use (see [Roadmap](#roadmap)).
- **Works on:** Android (Chrome) and desktop Chrome or Edge on Windows, Mac and Linux. iPhone and iPad are not supported ([why?](#why-not-iphone-or-ipad)).

## Contents

- [What it does today](#what-it-does-today)
- [Privacy](#privacy)
- [Getting started](#getting-started)
- [Using Shelf](#using-shelf)
- [Troubleshooting](#troubleshooting)
- [Roadmap](#roadmap)
- [Questions and suggestions](#questions-and-suggestions)
- [Development](#development)
- [How it works](#how-it-works)
- [Credits](#credits)
- [License](#license)

## What it does today

- **Your folder is the library.** Shelf shows your books folder as you keep it in Google Drive: subfolders, books, and nothing else. It never uploads, renames, moves or deletes anything there.
- **Formats:** EPUB, PDF, plain text (`.txt`) and single-file web pages (`.htm`, `.html`, `.xhtml`).
- **Covers or a list.** Books show as covers (made from the book itself once it has been opened on any of your devices; others get a coloured title card), or as a compact list. A ring shows how far through each book you are, and a check marks books that are on this device.
- **Continue reading.** The books you're partway through sit at the top of the Library, latest first.
- **Offline reading.** Opening a book downloads it once and keeps it on the device; after that it opens instantly, online or not. If the file changes in Drive, the new version is fetched the next time you open it.
- **A comfortable reader:**
  - Themes: Auto (follows your device), Light, Sepia, Dark and Black. The whole app follows the theme.
  - Fonts: the book's own, Literata, Atkinson Hyperlegible, Serif or Sans-serif; text size, line spacing and margins.
  - Pages or Scroll layout, with tap zones, swipes and arrow keys.
  - Contents for EPUBs, text files and web pages. PDFs list their own bookmarks, plus Go to start and Go to page.
  - Blank pages left by some EPUBs are skipped (Settings → Reading → Show blank pages turns them back on).
  - PDFs: one page per screen fitted to the screen, or a vertical scroll fitted to the width; optional "dark pages" in the Dark and Black themes.
- **Your place follows you.** Reading positions sync between your devices through a hidden folder in your own Google Drive. If another device is further along, Shelf offers to jump there.
- **Installs like an app,** with its own icon and window. Updates download in the background, and Shelf shows an **Update** button when one is ready.

### Why not iPhone or iPad?

Not out of preference: Apple limits what web apps can do there, and every iPhone and iPad browser, Chrome included, has to use Safari's engine. Shelf would ask you to sign in to Google about every hour, and Safari can clear downloaded books after a week without a visit. Fixing either would need a server, and Shelf has none by design. If Apple lifts these limits, iPhone and iPad support can be looked at again.

## Privacy

There is no Shelf server. The app is a set of static files on GitHub Pages; once loaded, it runs entirely in your browser and talks directly to Google. Your books, your sign-in and your reading data never pass through anyone else, and there is no tracking or analytics.

Shelf asks Google for two permissions, and nothing else:

| Permission | Why |
| --- | --- |
| See your Google Drive files (`drive.readonly`) | To list and download the books in your books folder. Read-only: Shelf can't change your files. |
| Its own hidden app folder (`drive.appdata`) | To sync reading positions and covers between your devices. Nothing else in your Drive can see this folder, and Shelf can't see anything else through it. |

What's kept where:

| Where | What |
| --- | --- |
| This device (browser storage) | Downloaded books, folder listings, covers, reading positions, settings, your client ID and a short-lived sign-in token |
| Your Drive's hidden app folder | One small file per book for its reading position (`progress-….json`) and one for its cover (`cover-….json`) |
| Your books folder | Nothing. Shelf only reads it |

Signing out removes the downloaded books, listings and covers from the device. Reading positions stay, so they're there if you sign in again.

## Getting started

Shelf reads a folder you already have, so Google requires each person to connect it through their **own** free Google Cloud project. The setup wizard in the app walks you through it, step by step, in about 10 minutes:

1. **Create a Google Cloud project.** Free, no credit card.
2. **Turn on the Google Drive API.**
3. **Set up the consent screen,** and add yourself as a test user.
4. **Create an OAuth client ID** of type "Web application", with `https://hightechforms.github.io` as an authorized JavaScript origin.
5. **Paste your client ID into Shelf and sign in,** then pick your books folder.

Google shows a "Google hasn't verified this app" notice the first time. That's expected: it's your own app, and you approve it once.

To use Shelf on another device, open the same address there, paste the same client ID (Settings → Client ID → Copy, on a device that's already set up) and sign in.

**Install it as an app:** in Chrome on Android, open the menu and choose **Add to Home screen** or **Install app**. On desktop Chrome or Edge, use the install icon at the right of the address bar.

## Using Shelf

**Library**

- Tap a folder to open it; the back arrow or your device's Back goes up again.
- The switch at the top toggles between covers and a list (remembered per device). Refresh reloads the folder from Drive.
- Folders load instantly from the last saved listing, and refresh from Drive in the background. Offline, you see the folder as it was, with books that aren't on the device faded.

**Reader**

- Tap the left or right third of the screen (or swipe, or use the arrow keys) to turn pages. Tap the middle for the toolbar.
- **Aa** opens reading settings: theme, font, size, spacing, margins and layout, plus Dark pages for PDFs.
- **Contents** lists chapters (EPUB, text, HTML) or bookmarks (PDF), with Go to start and Go to page for PDFs.
- Your position is saved as you read and synced to your other devices.

**Settings**

- **Google Drive:** your account, books folder and client ID (with Copy and Change), and Sign out.
- **Theme** for the app and your books.
- **Reading:** Show blank pages.
- **Books on this device:** how many and how much space, and Remove all downloaded books. They stay in Drive and download again when you open them.
- **App:** the version, and Check for updates.
- **Diagnostics:** a sign-in log that helps track down connection problems.

**Signing in again.** Google's sign-in lasts about an hour. When it has run out, Shelf renews it silently the first time you tap something, or shows a **Reconnect to Google Drive** button if Google needs you to confirm. Reading downloaded books never needs a connection.

## Troubleshooting

| What you see | What to do |
| --- | --- |
| "Google hasn't verified this app" | Expected for your own Google Cloud project. Choose **Continue**. |
| **Reconnect to Google Drive** button | Tap it and confirm in Google's window. Your books and places are unaffected. |
| Sign-in window doesn't appear | Allow pop-ups for the Shelf address. |
| "This book isn't on this device yet" | You're offline, and the book hasn't been opened on this device. Open it once while online. |
| A new folder or book doesn't show | Tap Refresh in the Library. |
| No **Update** button after a release | Settings → App → Check for updates, or close and reopen the app. |
| Error about the client ID or origin | Check that the client ID's authorized JavaScript origins include `https://hightechforms.github.io` (no path, no trailing slash). |
| A PDF won't open | Password-protected PDFs aren't supported yet. |

## Roadmap

| Phase | What's in it | Status |
| --- | --- | --- |
| v0.1 Prove the risk | Setup wizard, Google sign-in, browse the books folder, open EPUB and PDF | Done |
| **v0.5 Read for real** | Covers, themes and fonts, offline reading, position sync, TXT and HTML | **Current**: two weeks of daily use before moving on |
| v0.6 or later (not scheduled) | PDF Text view: convert a PDF into a reflowable book on the device, with a report on what won't convert well | To decide after real use |
| v1.0 Feels native | Gestures, text selection with Define (dictionary lookup), Return to Shelf, faster PDFs, Library search, grouping and filters with book details from Open Library and Google Books, Fix match, install prompts | Planned |
| v1.1 and later | OneDrive (with Google Drive, the main targets), a quicker setup mode, highlights, comics; Dropbox and WebDAV kept as ideas | Ideas |

Phases have no dates. Each one ends with a period of real daily use before the next begins.

**Ideas being considered** (not scheduled; to decide after using the app):

- **Word by word:** a reading mode that shows one word at a time in the middle of the screen, at a speed you set.
- **Import:** drag a book onto Shelf, or share it to Shelf on Android, to read it on that device straight away, then add it to your Drive folder to keep it in your library. Shelf never uploads.

The full design is in [`docs/SPEC.md`](docs/SPEC.md).

## Questions and suggestions

Shelf is a personal project, built in the phases above. There are no dates and no promises, but every suggestion is read, and ideas people would actually use help decide what comes next.

- **Found a bug?** [Report it](https://github.com/HighTechForms/shelf/issues/new?template=bug.yml).
- **Have an idea, or want one from the list above?** [Suggest it](https://github.com/HighTechForms/shelf/issues/new?template=suggestion.yml). Check the [open suggestions](https://github.com/HighTechForms/shelf/issues?q=is%3Aopen+label%3Aenhancement) first and add a 👍 to ones you'd use.
- **Have a question?** Ask in [Discussions](https://github.com/HighTechForms/shelf/discussions/categories/q-a).

Please never post your client ID, sign-in details, or anything from your Drive you'd rather keep private.

## Development

Built with TypeScript, Svelte 5 and Vite. Requires Node 24.

```sh
npm install
npm run dev      # http://localhost:5173/shelf/
npm run check    # type-check (svelte-check)
npm test         # unit tests (Vitest)
npm run build    # production build in dist/
npm run preview  # serve the build locally
npm run icons    # regenerate app icons from public/icons/icon.svg
```

To sign in locally, add `http://localhost:5173` as a second authorized JavaScript origin on your OAuth client.

**Deploying.** Every push to `main` is type-checked, tested, built and published to GitHub Pages by [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml). Vite's `base` is `/shelf/`, matching the repository name. There's nothing else to run or pay for.

**Project layout**

```
src/
  main.ts, App.svelte     start-up and routing (hash routes)
  screens/                Welcome, Setup, PickRoot, Library, Reader, Settings, Diagnostics
  components/             icons, covers, update and reconnect chips, problem messages
  lib/sources/            the cloud adapters; only code here knows it's Google Drive
  lib/library/            listings, checkout, covers, reading progress
  lib/reader/             foliate-js (EPUB, TXT, HTML) and PDF.js wrappers, reading settings
  lib/storage/            OPFS (book files) and IndexedDB (everything else)
  lib/sync/               position and cover sync through the app folder
vendor/foliate-js/        EPUB engine, vendored at a pinned commit (see SHELF.md)
docs/SPEC.md              the design spec
CLAUDE.md                 working rules for Claude Code (also a good summary for people)
```

**Ground rules** (from [`CLAUDE.md`](CLAUDE.md)):

- No server code of any kind, and nothing that costs money to run.
- Never modify the user's books; the only writes go to the hidden app folder.
- Request only `drive.readonly` and `drive.appdata`.
- Never commit a client ID or API key; each user supplies their own at runtime.
- No analytics, tracking or third-party scripts.
- Ask before adding a dependency, and build only the current roadmap phase.

## How it works

```
GitHub Pages ──(install and updates)──▶ Shelf on your device
  Screens          Library · Reader · Settings
  Reading          foliate-js (EPUB, TXT, HTML) · PDF.js (PDF)
  Library          listings, checkout, covers, progress
  On the device                       Source adapter ──▶ Google Drive: your books folder (read-only)
    OPFS: downloaded books              (Google Drive)    Google Drive: hidden app folder (sync)
    IndexedDB: listings, progress, covers
    Cache: the app itself
```

- **Sign-in** uses Google Identity Services' browser token flow with the client ID you paste in. Tokens last an hour and are renewed only when you tap something, so Google's window never pops up mid-book.
- **Listings** are saved on the device, shown at once, and refreshed from Drive when a fresh token is available.
- **Checkout:** a book is downloaded on first open and kept in the browser's private file storage (OPFS). Its Drive version is recorded, so a changed file is fetched again.
- **Sync:** one small JSON file per book in the app folder. Shelf pulls first, then pushes; the newest position wins.
- **Text and HTML** are turned into an in-memory book (paragraphs, chapters and contents) that foliate-js shows like an EPUB. Web pages are stripped of scripts, styles and forms first.
- **The app shell** is cached by a service worker (vite-plugin-pwa), so Shelf starts offline and updates when you tap Update.

## Credits

- [foliate-js](https://github.com/johnfactotum/foliate-js) (MIT): EPUB rendering
- [PDF.js](https://github.com/mozilla/pdf.js) (Apache 2.0): PDF rendering
- [Svelte](https://svelte.dev) (MIT) and [Vite](https://vite.dev) (MIT)
- [vite-plugin-pwa](https://github.com/vite-pwa/vite-plugin-pwa) (MIT) and Workbox (MIT): offline app shell and updates
- [idb-keyval](https://github.com/jakearchibald/idb-keyval) (Apache 2.0): IndexedDB storage
- [Literata](https://github.com/googlefonts/literata) and [Atkinson Hyperlegible](https://www.brailleinstitute.org/freefont/) (SIL Open Font License), via [Fontsource](https://fontsource.org)

Planned for v1.0: [Open Library](https://openlibrary.org/developers/api) and Google Books for book details, and the [Free Dictionary API](https://dictionaryapi.dev) for definitions.

## License

[MIT](LICENSE). Bundled libraries and fonts keep their own licenses, listed above.
