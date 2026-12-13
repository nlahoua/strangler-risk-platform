import { ReactNode } from 'react'
import { ApiError, ApiResult } from '../api'
import { Tone } from '../theme'
import { Badge } from '../ui'
import './p2-pages.css'

/**
 * Shared building blocks of the product pages Core Integration Hub, Statement Analytics, Partner Screening, Default Risk AI and Multi-Insurer Desk (agent P2, page-local).
 * German labels for all codes of the REST API - codes never appear raw in the UI.
 */

/** Label and tone of an API code. */
export interface CodeLabel { label: string; tone: Tone }

/** Core Integration Hub: connector status from error rate and P95 latency. */
export const CONNECTOR_STATUS: Record<string, CodeLabel> = {
  OK: { label: 'stabil', tone: 'ok' },
  WARN: { label: 'Warnung', tone: 'warn' },
  CRIT: { label: 'kritisch', tone: 'bad' },
}

/** Core Integration Hub: connector types. */
export const CONNECTOR_TYPE: Record<string, string> = {
  ERP: 'ERP-System', AUSKUNFTEI: 'Auskunftei', VERSICHERER: 'Warenkreditversicherer', BROKER: 'Makler',
}

/** Partner Screening: screening result of a match. */
export const SCREEN_STATUS: Record<string, CodeLabel> = {
  HIT: { label: 'Treffer', tone: 'bad' },
  POSSIBLE: { label: 'möglicher Treffer', tone: 'warn' },
  CLEAR: { label: 'unauffällig', tone: 'ok' },
}

/** Partner Screening: list types of the (fictitious) sanctions/PEP list. */
export const LIST_TYPE: Record<string, { label: string; sub: string }> = {
  PEP: { label: 'PEP-Liste', sub: 'politisch exponierte Personen' },
  SANCTIONS: { label: 'Sanktionsliste', sub: 'Embargo- und Finanzsanktionen' },
  WATCHLIST: { label: 'Beobachtungsliste', sub: 'erhöhte Sorgfalt' },
}

/** Partner Screening: LkSG risk classes. */
export const LKSG_RISK: Record<string, CodeLabel> = {
  LOW: { label: 'niedrig', tone: 'ok' },
  MEDIUM: { label: 'mittel', tone: 'warn' },
  HIGH: { label: 'hoch', tone: 'bad' },
}

/** Default Risk AI: risk bands of the default prediction. */
export const RISK_BAND: Record<string, CodeLabel> = {
  LOW: { label: 'niedrig', tone: 'ok' },
  ELEVATED: { label: 'erhöht', tone: 'warn' },
  HIGH: { label: 'hoch', tone: 'bad' },
}

/** Statement Analytics: rating classes (traffic-light reading with text). */
export const RATING: Record<string, CodeLabel> = {
  A: { label: 'Rating A', tone: 'ok' },
  B: { label: 'Rating B', tone: 'warn' },
  C: { label: 'Rating C', tone: 'bad' },
}

/** Badge for an API code; unknown codes appear neutral with a notice instead of raw. */
export function CodeBadge({ map, code, title }: { map: Record<string, CodeLabel>; code: string; title?: string }) {
  const c = map[code] ?? { label: 'unbekannt', tone: 'neutral' as Tone }
  return <Badge tone={c.tone} title={title}>{c.label}</Badge>
}

/** Label of a code (fallback: "unbekannt"). */
export const labelOf = (map: Record<string, CodeLabel>, code: string) => map[code]?.label ?? 'unbekannt'

/** Large result value in the calculator (Georgia, navy) with a label. */
export function BigResult({ value, label, badge }: { value: ReactNode; label: ReactNode; badge?: ReactNode }) {
  return (
    <div className="p2-big">
      <div className="p2-big-value">{value}</div>
      <div className="p2-big-label">{label}</div>
      {badge && <div className="p2-big-badge">{badge}</div>}
    </div>
  )
}

/** Enumeration in running text: ["A", "B", "C"] → "A, B und C". */
export function joinDe(items: string[]): string {
  if (items.length <= 1) return items[0] ?? ''
  return `${items.slice(0, -1).join(', ')} und ${items[items.length - 1]}`
}

/**
 * Replaces the parameter names in German API error messages with the field labels of the UI
 * ('Parameter „debtorNo“ ...' → 'Parameter „Debitor-Nr.“ ...') so that no raw names appear.
 */
export function withFieldLabels<T>(api: ApiResult<T>, labels: Record<string, string>): ApiResult<T> {
  const e = api.error
  if (!e || !e.serverMessage) return api
  let msg = e.serverMessage
  for (const [param, label] of Object.entries(labels)) msg = msg.split(`„${param}“`).join(`„${label}“`)
  return msg === e.serverMessage ? api : { ...api, error: new ApiError(e.status, e.message, msg) }
}

/** Short name of a company without the legal form, for titles: "Brückner Elektrotechnik GmbH" → "Brückner Elektrotechnik". */
export const shortName = (name: string) =>
  name.replace(/\s+(GmbH & Co\. KG|GmbH|AG|KG|eG|SE|Ltd|Limited|LLC)$/u, '')
