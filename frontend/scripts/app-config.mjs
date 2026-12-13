// Vite configuration of a standalone product app (ADR-0005). One bundle per product: the alias "@product-app"
// points to src/apps/<slug>.tsx, so the bundle contains only this product's code and the shared building blocks.
import react from '@vitejs/plugin-react'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const OUT = path.join(ROOT, 'dist-apps')
const META_DIR = path.join(ROOT, 'src', 'products', 'meta')

/** All product identifiers (slug) according to src/products/meta/*.json. */
export const slugs = () => readdirSync(META_DIR).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort()

/** Master data of one product. */
export const metaOf = (slug) => JSON.parse(readFileSync(path.join(META_DIR, `${slug}.json`), 'utf8'))

const escapeHtml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Sets title and description of the entry file app.html. */
function appHtml(meta) {
  return {
    name: 'riskplatform-app-html',
    transformIndexHtml: {
      order: 'pre',
      handler: (html) => html
        .replace('%APP_TITLE%', escapeHtml(`${meta.name} · ${meta.app.subtitle}`))
        .replace('%APP_DESCRIPTION%', escapeHtml(`${meta.name} – eigenständige Demo-App des Demonstrators (synthetische Daten). ${meta.aufgabe}`)),
    },
  }
}

/** In the dev server, "/" serves the app's entry file instead of the dashboard. */
const devEntry = {
  name: 'riskplatform-app-dev-entry',
  configureServer(server) {
    server.middlewares.use((req, _res, next) => {
      if (req.url === '/' || req.url === '/index.html') req.url = '/app.html'
      next()
    })
  },
}

export function appConfig(slug, { dev = false } = {}) {
  const meta = metaOf(slug)
  return {
    configFile: false,
    root: ROOT,
    // Relative base path: the same bundle runs under / (direct access) and under /apps/<slug>/ (gateway)
    base: './',
    // Slides, downloads and data of the dashboard do not belong in the app
    publicDir: false,
    plugins: [react(), appHtml(meta), ...(dev ? [devEntry] : [])],
    resolve: { alias: { '@product-app': path.join(ROOT, 'src', 'apps', `${slug}.tsx`) } },
    logLevel: 'warn',
    build: {
      outDir: path.join(OUT, slug),
      emptyOutDir: true,
      rollupOptions: { input: path.join(ROOT, 'app.html') },
    },
  }
}
