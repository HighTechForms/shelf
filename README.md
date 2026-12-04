# Shelf

**Read the ebooks you already keep in your own cloud, on any device, with no store and no lock-in.**

Shelf is a free, installable web app that turns a folder in your Google Drive (say, `Books/`) into a library. Browse it, search it, and read EPUB and PDF books. Downloaded books are "checked out" for offline reading, and Return to Shelf frees the space again. Your books stay in your cloud, untouched.

> **Status:** v0.1 preview: setup, Google sign-in, browsing your books folder, and opening EPUBs and PDFs (basic viewer). Not ready for everyday use yet.

## Features (planned for v1)

- **Your folder is the library.** Organize books in Google Drive however you like; Shelf mirrors it and never changes your files.
- **One Library screen.** Fuzzy search over titles, authors, subjects and more. Group by folder, author, topic, fiction or nonfiction, or subject, and filter by Checked Out, Unread, Finished and others.
- **Book details filled in automatically** from the book itself and from free services (Open Library, plus Google Books if you add a key). Fix match corrects a wrong lookup.
- **Check out and return.** Opening a book downloads it for offline reading; Return to Shelf removes the local copy whenever you like.
- **A comfortable reader** with themes, fonts, paginated or scroll mode, and long-press dictionary lookup.
- **Your place follows you.** Reading progress syncs between devices through a hidden folder in your own Google Drive.
- **Installs like an app** on Android and desktop (Windows, Mac, Linux). Updates download in the background; Shelf shows an **Update** button when one is ready (also in Settings).

iPhone and iPad are not supported.

## Privacy

There is no Shelf server. The app runs entirely in your browser and talks directly to Google. Your books, your sign-in and your reading data never pass through anyone else, and there is no tracking or analytics.

## Getting started (once v0.1 is out)

Because Shelf reads a folder you already have, Google requires each person to connect it through their **own** free Google Cloud project. The in-app setup wizard walks you through it in about 10 minutes:

1. Create a Google Cloud project (free, no credit card).
2. Turn on the Google Drive API (and optionally the Books API).
3. Set up the consent screen and add yourself as a test user.
4. Create an OAuth client ID (type "Web application") with Shelf's address as an authorized JavaScript origin.
5. Paste the client ID into Shelf, sign in, and pick your books folder.

Google shows a "Google hasn't verified this app" notice the first time. That's expected: it is your own app, and you approve it once.

## Development

Built with TypeScript, Vite and Svelte, rendered with foliate-js (EPUB) and PDF.js (PDF), and deployed to GitHub Pages with GitHub Actions.

- Design spec: [`docs/SPEC.md`](docs/SPEC.md)
- Guidance for Claude Code: [`CLAUDE.md`](CLAUDE.md)

Requires Node 24.

```sh
npm install
npm run dev      # http://localhost:5173/shelf/
npm run check    # type-check
npm test         # unit tests (Vitest)
npm run build    # production build in dist/
```

For local sign-in, add `http://localhost:5173` as a second authorized JavaScript origin on your OAuth client.

Every push to `main` is built, tested and published to GitHub Pages by `.github/workflows/deploy.yml`. EPUB rendering uses foliate-js, vendored at a pinned commit in `vendor/foliate-js/` (see its `SHELF.md`).

## Credits

- [foliate-js](https://github.com/johnfactotum/foliate-js) (MIT): EPUB rendering
- [PDF.js](https://github.com/mozilla/pdf.js) (Apache 2.0): PDF rendering
- [Open Library](https://openlibrary.org/developers/api): book data
- [Free Dictionary API](https://dictionaryapi.dev): definitions

## License

To be decided (MIT suggested).
