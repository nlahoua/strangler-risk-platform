import type { Compliance, LiveCheckId } from './compliance'
import type { NetworkLiveState } from './networkLive'
import type { Tone } from './theme'

/**
 * Live check of the regulatory radar against the running Docker network. Uses the same requests through the gateway
 * as the "Netzwerk" page (useNetworkLive: /api/<product>/service-info, /api/platform/info, /prometheus, /grafana) -
 * no container of its own, no access to Docker or to the pair networks of the databases (ADR-0005, ADR-0006).
 * Result per check: tone (for badges, always with text), short text, sentence and individual results per product.
 */

export type ItemState = 'ok' | 'gap' | 'fallback' | 'down' | 'unknown'
/** Individual result: state colors the dot, word is the short word next to it (color never carries meaning alone). */
export interface LiveItem { slug: string; name: string; state: ItemState; note: string; word: string }
export interface LiveResult { id: LiveCheckId; tone: Tone; badge: string; text: string; items: LiveItem[] }
export interface LiveSummary {
  /** no response received yet */
  waiting: boolean
  /** at least one product answers through the gateway */
  reachable: boolean
  results: Record<LiveCheckId, LiveResult>
}

const ITEM_NOTE = {
  fallback: 'Container nicht gestartet – der Monolith antwortet (Rückfall), keine eigene Datenbank prüfbar',
  down: 'keine Antwort über das Gateway',
  unknown: 'noch nicht abgefragt',
}

export function liveChecks(d: Compliance, live: NetworkLiveState): LiveSummary {
  const waiting = live.updatedAt === null || live.probes.length === 0
  const probe = (slug: string) => live.probes.find((p) => p.slug === slug)
  const reachable = live.probes.some((p) => p.ok)

  /** Database TLS per product of one hosting class: ok = connection with TLS, gap = without TLS. For cloud hosting,
   * "ok" is the documented evidence; for on-premises, "gap" confirms the documented gap (sslmode=disable). */
  const dbTls = (hosting: 'cloud-hosting' | 'on-premises'): LiveItem[] => d.produkte.filter((p) => p.hosting === hosting).map((p) => {
    const pr = probe(p.slug)
    if (!pr) return { slug: p.slug, name: p.name, state: 'unknown', note: ITEM_NOTE.unknown, word: '–' }
    if (!pr.ok) return { slug: p.slug, name: p.name, state: 'down', note: ITEM_NOTE.down, word: 'keine Antwort' }
    const db = pr.info?.deployment === 'SERVICE' ? pr.info.database : null
    if (!db) return { slug: p.slug, name: p.name, state: 'fallback', note: ITEM_NOTE.fallback, word: 'Rückfall' }
    if (db.status !== 'UP') return { slug: p.slug, name: p.name, state: 'down', note: `${p.db}: Datenbank nicht erreichbar`, word: 'DB nicht erreichbar' }
    const tls = db.tls === true
    return {
      slug: p.slug, name: p.name, state: tls ? 'ok' : 'gap', word: tls ? (db.tlsVersion ?? 'TLS') : 'ohne TLS',
      note: tls ? `${p.db}: ${db.tlsVersion ?? 'TLS'}` : `${p.db}: unverschlüsselt (sslmode=disable)`,
    }
  })

  const cloud = dbTls('cloud-hosting')
  const onprem = dbTls('on-premises')
  const count = (xs: LiveItem[], s: ItemState) => xs.filter((x) => x.state === s).length
  const checked = (xs: LiveItem[]) => xs.filter((x) => x.state === 'ok' || x.state === 'gap').length

  const cloudRes: LiveResult = (() => {
    const n = checked(cloud), ok = count(cloud, 'ok')
    if (waiting) return { id: 'cloud_db_tls', tone: 'neutral', badge: 'wird geprüft …', text: 'Abfrage läuft.', items: cloud }
    if (!n) return { id: 'cloud_db_tls', tone: 'neutral', badge: 'nicht prüfbar', text: 'Keine Cloud-Datenbank im laufenden Stack – Profil „services“ nicht gestartet.', items: cloud }
    if (ok === n) return { id: 'cloud_db_tls', tone: 'ok', badge: `TLS bestätigt (${ok}/${cloud.length})`, text: `${ok} von ${cloud.length} Cloud-Datenbanken melden eine TLS-Verbindung – wie dokumentiert.`, items: cloud }
    return { id: 'cloud_db_tls', tone: 'bad', badge: `Abweichung: ${n - ok} ohne TLS`, text: `${n - ok} Cloud-Datenbank(en) ohne TLS – widerspricht dem dokumentierten Nachweis.`, items: cloud }
  })()

  const onpremRes: LiveResult = (() => {
    const n = checked(onprem), gap = count(onprem, 'gap'), ok = count(onprem, 'ok')
    if (waiting) return { id: 'onprem_db_tls_gap', tone: 'neutral', badge: 'wird geprüft …', text: 'Abfrage läuft.', items: onprem }
    if (!n) return { id: 'onprem_db_tls_gap', tone: 'neutral', badge: 'nicht prüfbar', text: 'Keine On-Prem-Datenbank im laufenden Stack – Profil „services“ nicht gestartet.', items: onprem }
    // For on-prem, "gap" is the documented as-is state (sslmode=disable): the live check confirms the gap.
    if (ok === 0) return { id: 'onprem_db_tls_gap', tone: 'warn', badge: `Lücke bestätigt (${gap}/${onprem.length})`, text: `${gap} von ${onprem.length} On-Prem-Datenbanken verbinden sich ohne TLS – die offene Nachrüstung ist live bestätigt.`, items: onprem }
    return { id: 'onprem_db_tls_gap', tone: 'info', badge: `TLS aktiv bei ${ok}`, text: `${ok} On-Prem-Datenbank(en) bereits mit TLS – Nachweis im Radar nachziehen.`, items: onprem }
  })()

  const iso: LiveItem[] = d.produkte.map((p) => {
    const pr = probe(p.slug)
    if (!pr) return { slug: p.slug, name: p.name, state: 'unknown', note: ITEM_NOTE.unknown, word: '–' }
    if (!pr.ok) return { slug: p.slug, name: p.name, state: 'down', note: ITEM_NOTE.down, word: 'keine Antwort' }
    if (pr.info?.deployment !== 'SERVICE') return { slug: p.slug, name: p.name, state: 'fallback', note: 'im Monolithen (Strangler-Rückfall)', word: 'Monolith' }
    const up = pr.info.database?.status === 'UP'
    return {
      slug: p.slug, name: p.name, state: up ? 'ok' : 'gap', word: up ? 'eigene DB' : 'DB fehlt',
      note: up ? `eigener Container, eigene Datenbank ${p.db}` : 'eigener Container, Datenbank nicht erreichbar',
    }
  })
  const isoRes: LiveResult = (() => {
    const own = count(iso, 'ok'), fb = count(iso, 'fallback'), down = count(iso, 'down')
    if (waiting) return { id: 'service_isolation', tone: 'neutral', badge: 'wird geprüft …', text: 'Abfrage läuft.', items: iso }
    if (!reachable) return { id: 'service_isolation', tone: 'neutral', badge: 'nicht prüfbar', text: 'Kein Produkt antwortet über das Gateway.', items: iso }
    if (own === iso.length) return { id: 'service_isolation', tone: 'ok', badge: `${own}/${iso.length} isoliert`, text: `Alle ${own} Produkte laufen im eigenen Container mit eigener Datenbank.`, items: iso }
    return {
      id: 'service_isolation', tone: 'info', badge: `${own} isoliert · ${fb} Rückfall`,
      text: `${own} Produkte im eigenen Container mit eigener Datenbank, ${fb} über den Monolithen (Strangler-Rückfall)${down ? `, ${down} ohne Antwort` : ''}.`, items: iso,
    }
  })()

  const dbItems = iso.filter((x) => x.state === 'ok' || x.state === 'gap').map((x) => ({
    ...x, word: x.state === 'ok' ? 'UP' : 'nicht erreichbar',
    note: `${d.produkte.find((p) => p.slug === x.slug)?.db}: ${x.state === 'ok' ? 'UP' : 'nicht erreichbar'}`,
  }))
  const dbRes: LiveResult = (() => {
    const up = count(dbItems, 'ok'), down = dbItems.filter((x) => x.state === 'gap')
    if (waiting) return { id: 'db_availability', tone: 'neutral', badge: 'wird geprüft …', text: 'Abfrage läuft.', items: dbItems }
    if (!dbItems.length) return { id: 'db_availability', tone: 'neutral', badge: 'nicht prüfbar', text: 'Keine Produktdatenbank gestartet (Profil „services“).', items: dbItems }
    if (!down.length) return { id: 'db_availability', tone: 'ok', badge: `${up}/${dbItems.length} erreichbar`, text: `Alle ${up} gestarteten Produktdatenbanken melden Status UP.`, items: dbItems }
    return { id: 'db_availability', tone: 'bad', badge: `Warnung: ${down.length} nicht erreichbar`, text: `Warnung: Datenbank nicht erreichbar – ${down.map((x) => d.produkte.find((p) => p.slug === x.slug)?.db).join(', ')}.`, items: dbItems }
  })()

  const prom = live.targets !== null && live.targets !== undefined
  const graf = live.grafana === true
  const monRes: LiveResult = (() => {
    const ziele = Object.values(live.targets ?? {})
    const items: LiveItem[] = [
      {
        slug: 'prometheus', name: 'Prometheus', state: live.targets === undefined ? 'unknown' : prom ? 'ok' : 'down',
        word: prom ? `${ziele.filter((v) => v === 1).length}/${ziele.length} Ziele` : 'keine Antwort',
        note: prom ? `${ziele.filter((v) => v === 1).length} von ${ziele.length} Messzielen erreichbar` : 'Abfrage-API antwortet nicht',
      },
      {
        slug: 'grafana', name: 'Grafana', state: live.grafana === undefined ? 'unknown' : graf ? 'ok' : 'down',
        word: graf ? 'aktiv' : 'keine Antwort', note: graf ? 'Gesundheitsprüfung bestanden' : '/grafana/api/health antwortet nicht',
      },
    ]
    if (live.targets === undefined && live.grafana === undefined) return { id: 'monitoring_active', tone: 'neutral', badge: 'wird geprüft …', text: 'Abfrage läuft.', items }
    if (prom && graf) return { id: 'monitoring_active', tone: 'ok', badge: 'aktiv', text: 'Prometheus und Grafana antworten im internen Netz backend.', items }
    if (prom || graf) return { id: 'monitoring_active', tone: 'warn', badge: 'teilweise aktiv', text: `${prom ? 'Prometheus' : 'Grafana'} antwortet, ${prom ? 'Grafana' : 'Prometheus'} nicht.`, items }
    return { id: 'monitoring_active', tone: 'neutral', badge: 'nicht gestartet', text: 'Profil „monitoring“ nicht gestartet – der dokumentierte Nachweis ist live nicht prüfbar.', items }
  })()

  return {
    waiting, reachable,
    results: { cloud_db_tls: cloudRes, onprem_db_tls_gap: onpremRes, service_isolation: isoRes, db_availability: dbRes, monitoring_active: monRes },
  }
}
