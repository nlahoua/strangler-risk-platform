// Checks the bundle isolation of the product apps (ADR-0005): the bundle of app <x> must not contain API paths of
// other products or files of the dashboard. Exits with code 1 on a violation.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { OUT, slugs } from './app-config.mjs'

const files = (dir) => readdirSync(dir).flatMap((f) => {
  const p = path.join(dir, f)
  return statSync(p).isDirectory() ? files(p) : [p]
})
const FORBIDDEN_DASHBOARD = ['baseline_results.json', 'compliance.json', '/slides/', '/slides-tech/', '/downloads/']
const all = slugs()
let errors = 0
for (const slug of all) {
  const dir = path.join(OUT, slug)
  if (!existsSync(path.join(dir, 'index.html'))) {
    console.error(`✗ ${slug}: dist-apps/${slug}/index.html fehlt – zuerst npm run build:apps`)
    errors++
    continue
  }
  const text = files(dir).filter((f) => /\.(js|html|css)$/.test(f)).map((f) => readFileSync(f, 'utf8')).join('\n')
  const foreign = all.filter((o) => o !== slug && text.includes(`/api/${o}`))
  const dashboard = FORBIDDEN_DASHBOARD.filter((s) => text.includes(s))
  const own = text.includes(`/api/${slug}`)
  if (foreign.length || dashboard.length || !own) {
    errors++
    console.error(`✗ ${slug}: ${[
      foreign.length ? `fremde API-Pfade ${foreign.map((o) => `/api/${o}`).join(', ')}` : '',
      dashboard.length ? `Dashboard-Dateien ${dashboard.join(', ')}` : '',
      own ? '' : `eigener API-Pfad /api/${slug} fehlt`,
    ].filter(Boolean).join(' · ')}`)
  } else {
    console.log(`✓ ${slug}: nur /api/${slug}, keine Dashboard-Dateien`)
  }
}
if (errors) {
  console.error(`${errors} von ${all.length} Apps verletzen die Isolation`)
  process.exit(1)
}
console.log(`Alle ${all.length} Apps sind isoliert`)
