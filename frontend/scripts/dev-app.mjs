// Dev server for a single product app against the running stack:
//   npm run dev:app -- partner-compliance            -> http://localhost:5190/  (API via http://localhost:5173)
//   VITE_API_TARGET=http://localhost:8108 npm run dev:app -- partner-compliance   (API directly from the container, overlay required)
import { createServer } from 'vite'
import { appConfig, slugs } from './app-config.mjs'

const [slug, port = '5190'] = process.argv.slice(2)
if (!slug || !slugs().includes(slug)) {
  console.error(`Aufruf: npm run dev:app -- <produkt> [port]   Produkte: ${slugs().join(', ')}`)
  process.exit(1)
}
const target = process.env.VITE_API_TARGET ?? 'http://localhost:5173'
const server = await createServer({
  ...appConfig(slug, { dev: true }),
  logLevel: 'info',
  server: { port: Number(port), strictPort: true, proxy: { '/api': target } },
})
await server.listen()
server.printUrls()
console.log(`App ${slug}, API über ${target}`)
