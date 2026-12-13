import { useRef, useState } from 'react'
import { int } from '../format'
import { Badge, Column, DataTable, Select, TextInput } from '../ui'

/** How long a newly added record carries the "neu" (new) badge (U-4). */
const NEW_MS = 2 * 60_000

/** A business filter of the work list, e.g. screening result or risk band. */
export interface ListFilter<T> {
  label: string
  options: { value: string; label: string; test: (row: T) => boolean }[]
}

/**
 * Work list of a product app: free-text search, one business filter, an "x von y" (x of y) counter and, per row, the
 * action that takes its values over into the core function. Rows arrive already sorted by urgency.
 * Records that appear on reload (every 10 s) carry the "neu" badge for two minutes. To do so, the list remembers when
 * it first saw a key; whatever was already there when the list opened counts as known.
 */
export function AppList<T>({ rows, columns, rowKey, search, searchLabel, searchHint, filter, onPick, pickLabel, noun }: {
  rows: T[]
  columns: Column<T>[]
  rowKey: (row: T) => string
  /** Text the search looks in (name, number ...); searchHint is the placeholder of the search field */
  search: (row: T) => string
  searchLabel: string
  searchHint?: string
  filter: ListFilter<T>
  /** Takes a row over into the core function; without onPick there is no action column (plain overview list) */
  onPick?: (row: T) => void
  /** Label of the action, e.g. "Prüfen" */
  pickLabel?: string
  /** Plural of the objects, e.g. "Geschäftspartnern" (German dative case for "x von y ...") */
  noun: string
}) {
  const [query, setQuery] = useState('')
  const firstSeen = useRef<Map<string, number> | null>(null)
  if (rows.length) {
    const now = Date.now()
    if (!firstSeen.current) firstSeen.current = new Map(rows.map((r) => [rowKey(r), 0]))
    else for (const r of rows) if (!firstSeen.current.has(rowKey(r))) firstSeen.current.set(rowKey(r), now)
  }
  const isNew = (r: T) => {
    const t = firstSeen.current?.get(rowKey(r)) ?? 0
    return t > 0 && Date.now() - t < NEW_MS
  }
  const fresh = rows.filter(isNew).length
  const [choice, setChoice] = useState('')
  const q = query.trim().toLocaleLowerCase('de-DE')
  const option = filter.options.find((o) => o.value === choice)
  const shown = rows.filter((r) => (!q || search(r).toLocaleLowerCase('de-DE').includes(q)) && (!option || option.test(r)))
  const reset = () => { setQuery(''); setChoice('') }
  // "neu" badge after the content of the first column
  const marked: Column<T>[] = columns.map((c, i) => i > 0 ? c : {
    ...c,
    render: (r: T, idx: number) => isNew(r)
      ? <>{c.render(r, idx)} <Badge tone="info" title="seit dem Öffnen dieser Liste hinzugekommen (letzte zwei Minuten)">neu</Badge></>
      : c.render(r, idx),
  })
  const cols: Column<T>[] = onPick
    ? [...marked, {
        key: '__pick', header: '', label: 'Aktion',
        render: (r: T) => <button type="button" className="btn small app-pick" onClick={() => onPick(r)}>{pickLabel ?? 'Übernehmen'} →</button>,
      }]
    : marked
  return (
    <div className="card app-list">
      <div className="app-list-tools" role="search">
        <TextInput label={searchLabel} value={query} onChange={setQuery} placeholder={searchHint ?? "Suchbegriff"} />
        <Select label={filter.label} value={choice} onChange={setChoice}
          options={[{ value: '', label: 'Alle' }, ...filter.options.map((o) => ({ value: o.value, label: o.label }))]} />
        <p className="app-list-count" aria-live="polite">
          <strong>{int(shown.length)}</strong> von {int(rows.length)} {noun}
          {fresh > 0 && <> · <Badge tone="info">{int(fresh)} neu</Badge></>}
          {(q || option) && <> · <button type="button" className="link-btn" onClick={reset}>Zurücksetzen</button></>}
        </p>
      </div>
      <DataTable columns={cols} rows={shown} rowKey={rowKey}
        empty={<>Keine Einträge passen zu Suche und Filter. <button type="button" className="link-btn" onClick={reset}>Filter zurücksetzen</button></>} />
    </div>
  )
}

/** Number from a query parameter, or undefined. */
export const numParam = (params: URLSearchParams, key: string): number | undefined => {
  const v = params.get(key)
  if (v === null || v.trim() === '') return undefined
  const n = Number(v)
  return Number.isFinite(n) ? n : undefined
}

/** Text from a query parameter, or undefined (at most 80 characters, like the API validation). */
export const textParam = (params: URLSearchParams, key: string): string | undefined => {
  const v = params.get(key)
  return v === null ? undefined : v.slice(0, 80)
}
