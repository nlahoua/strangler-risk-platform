// Builds the standalone product apps: one bundle per product in dist-apps/<slug>/ with index.html.
//   node scripts/build-apps.mjs            all ten
//   node scripts/build-apps.mjs partner-compliance default-scoring only these
import { renameSync } from 'node:fs'
import path from 'node:path'
import { build } from 'vite'
import { OUT, appConfig, slugs } from './app-config.mjs'

const wanted = process.argv.slice(2)
const all = slugs()
const unknown = wanted.filter((s) => !all.includes(s))
if (unknown.length) {
  console.error(`Unbekannte Produkte: ${unknown.join(', ')} (bekannt: ${all.join(', ')})`)
  process.exit(1)
}
const t0 = Date.now()
for (const slug of wanted.length ? wanted : all) {
  const t = Date.now()
  await build(appConfig(slug))
  // Vite names the entry file after the input (app.html); the container expects index.html
  renameSync(path.join(OUT, slug, 'app.html'), path.join(OUT, slug, 'index.html'))
  console.log(`App ${slug}: dist-apps/${slug}/ (${((Date.now() - t) / 1000).toFixed(1)} s)`)
}
console.log(`Fertig in ${((Date.now() - t0) / 1000).toFixed(1)} s`)
