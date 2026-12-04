import { defineConfig, type Plugin } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { VitePWA } from 'vite-plugin-pwa';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';

// GitHub Pages serves the app from /<repo-name>/.
const BASE = '/shelf/';

/**
 * Content Security Policy, delivered as a <meta> tag because GitHub Pages
 * can't set response headers. Only the app itself and Google's sign-in and
 * API hosts are allowed. Book pages render in blob: iframes, which inherit
 * this policy, so scripts embedded in a book never run (no blob: in script-src).
 */
function csp(dev: boolean): string {
  const connect = ["'self'", 'https://accounts.google.com/gsi/', 'https://www.googleapis.com'];
  if (dev) connect.push('ws://localhost:*');
  return [
    "default-src 'self'",
    "script-src 'self' https://accounts.google.com/gsi/client",
    "style-src 'self' 'unsafe-inline' blob: https://accounts.google.com/gsi/style",
    "img-src 'self' data: blob:",
    "font-src 'self' data: blob:",
    `connect-src ${connect.join(' ')}`,
    'frame-src blob: https://accounts.google.com',
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'none'",
  ].join('; ');
}

function cspPlugin(): Plugin {
  let dev = false;
  return {
    name: 'shelf-csp',
    configResolved(config) {
      dev = config.command === 'serve';
    },
    transformIndexHtml(html) {
      return html.replace('%SHELF_CSP%', csp(dev));
    },
  };
}

/**
 * foliate-js's view.js lazily imports its own PDF module, which needs a
 * bundled copy of PDF.js that we don't vendor (Shelf renders PDFs with
 * pdfjs-dist from v0.5). Point that import at a stub so the build resolves.
 */
function foliatePdfStub(): Plugin {
  const STUB = '\0foliate-pdf-stub';
  return {
    name: 'shelf-foliate-pdf-stub',
    enforce: 'pre',
    resolveId(source, importer) {
      if (source === './pdf.js' && importer?.replaceAll('\\', '/').includes('/vendor/foliate-js/')) {
        return STUB;
      }
      return null;
    },
    load(id) {
      if (id === STUB) {
        return "export const makePDF = () => { throw new Error('PDF is opened with PDF.js, not foliate-js'); };";
      }
      return null;
    },
  };
}

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };
const sha = (process.env.GITHUB_SHA ?? '').slice(0, 7);
const APP_VERSION = sha ? `${pkg.version} (${sha})` : `${pkg.version} (dev)`;

export default defineConfig({
  base: BASE,
  define: {
    __APP_VERSION__: JSON.stringify(APP_VERSION),
  },
  resolve: {
    alias: {
      $lib: fileURLToPath(new URL('./src/lib', import.meta.url)),
      $foliate: fileURLToPath(new URL('./vendor/foliate-js', import.meta.url)),
    },
  },
  plugins: [
    cspPlugin(),
    foliatePdfStub(),
    svelte(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'script',
      includeAssets: ['icons/icon.svg'],
      manifest: {
        id: BASE,
        name: 'Shelf',
        short_name: 'Shelf',
        description: 'Read the ebooks you keep in your own cloud.',
        start_url: BASE,
        scope: BASE,
        display: 'standalone',
        orientation: 'any',
        background_color: '#f6f1e7',
        theme_color: '#2f4858',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        navigateFallback: `${BASE}index.html`,
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});
