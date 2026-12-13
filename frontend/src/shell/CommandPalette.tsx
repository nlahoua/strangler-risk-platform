import { KeyboardEvent, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { DOWNLOADS } from '../baseline'
import { RING_LABEL, scenarioOf, useCompliance } from '../compliance'
import { BLIPS, QUADRANTS, RINGS } from '../data/radar'
import { PRODUCTS } from '../data/products'
import { Icon } from './Icon'
import { IconName, PAGES, STORY, groupOf } from './nav'
import { pageSections, scrollToSection } from './sections'

/**
 * Search & jump (Ctrl + K): sections of the current page, pages, product cockpits, 19 regulations, technologies of the
 * radar and actions (presentation mode, downloads). Keyboard: ↑ ↓ select, Enter opens, Esc closes.
 * Loaded only on first open (React.lazy) - the main bundle stays lean.
 */

interface Cmd { id: string; label: string; hint?: string; icon: IconName; search: string; run: () => void }
interface CmdGroup { id: string; label: string; items: Cmd[] }

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'ss')

function score(c: Cmd, tokens: string[]): number {
  const label = norm(c.label)
  if (label.startsWith(tokens[0])) return 0
  if (label.split(/[\s\-&/·(]+/).some((w) => w.startsWith(tokens[0]))) return 1
  return 2
}

export default function CommandPalette({ main, onClose, presenting, setPresenting }: {
  main: HTMLElement | null; onClose: () => void; presenting: boolean; setPresenting: (on: boolean) => void
}) {
  const navigate = useNavigate()
  const { data: comp } = useCompliance()
  const [q, setQ] = useState('')
  const [active, setActive] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const sections = useMemo(() => pageSections(main), [main])

  // Focus into the search field; on close, back to the element that opened the palette
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    inputRef.current?.focus()
    return () => { before?.focus?.() }
  }, [])

  const groups: CmdGroup[] = useMemo(() => {
    const go = (to: string) => () => navigate(to)
    const download = (href: string) => () => { window.location.href = href }
    const story = PAGES.filter((p) => p.group !== 'produkte')
    const all: CmdGroup[] = [
      {
        id: 'abschnitte', label: 'Auf dieser Seite',
        items: sections.map((s, i) => ({
          id: `s${i}`, label: s.label, hint: s.title !== s.label ? s.title : undefined, icon: 'section' as IconName,
          search: norm(`${s.title} abschnitt`), run: () => scrollToSection(s),
        })),
      },
      {
        id: 'seiten', label: 'Seiten',
        items: [
          ...story.map((p) => ({
            id: p.path, label: p.label, hint: STORY.includes(p.path) ? `${STORY.indexOf(p.path) + 1}. ${p.frage}` : p.frage,
            icon: p.icon, search: norm(`${p.label} ${groupOf(p.group).label} ${p.frage ?? ''} ${p.keywords ?? ''}`), run: go(p.path),
          })),
          {
            id: 'praesentation-technik', label: 'Technische Perspektive', hint: 'Präsentation für die technische Leitung', icon: 'slides' as IconName,
            search: norm('technische perspektive präsentation technische leitung cto architektur plattform'), run: go('/praesentation?deck=technik'),
          },
        ],
      },
      {
        id: 'produkte', label: 'Produkt-Cockpits',
        items: PRODUCTS.map((p) => ({
          id: p.slug, label: p.name, hint: p.segment, icon: 'box' as IconName,
          search: norm(`${p.name} ${p.segment} ${p.aufgabe} produkt cockpit`), run: go(`/${p.slug}`),
        })),
      },
      {
        id: 'regelwerke', label: 'Regelwerke (Legals)',
        items: comp ? comp.regelwerke.map((r) => {
          const ring = scenarioOf(comp, 'ist').regelwerke[r.nr]?.ring
          return {
            id: `r${r.nr}`, label: r.kurzname, hint: `${r.name}${ring ? ` · ${RING_LABEL[ring]}` : ''}`, icon: 'shield' as IconName,
            search: norm(`${r.kurzname} ${r.name} regelwerk regulatorik`), run: go(`/regulatorik-radar?nr=${r.nr}`),
          }
        }) : [],
      },
      {
        id: 'technologien', label: 'Technologie-Radar',
        items: BLIPS.map((b) => ({
          id: `t${b.nr}`, label: b.name,
          hint: `${RINGS.find((r) => r.id === b.ring)?.label ?? ''} · ${QUADRANTS.find((x) => x.id === b.quadrant)?.label ?? ''}`,
          icon: 'radar' as IconName, search: norm(`${b.name} technologie radar ${b.ring} ${b.quadrant}`), run: go(`/technologie-radar?nr=${b.nr}`),
        })),
      },
      {
        id: 'aktionen', label: 'Aktionen',
        items: [
          { id: 'praesentieren', label: presenting ? 'Präsentationsmodus beenden' : 'Präsentationsmodus starten', hint: 'Vollbild, Story mit Pfeiltasten', icon: (presenting ? 'stop' : 'play') as IconName, search: norm('präsentieren präsentationsmodus vollbild demo story'), run: () => setPresenting(!presenting) },
          { id: 'pptx', label: 'Management-Präsentation laden (PowerPoint)', icon: 'download' as IconName, search: norm('download powerpoint pptx präsentation folien'), run: download(DOWNLOADS.pptx) },
          { id: 'pdf', label: 'Management-Präsentation laden (PDF)', icon: 'download' as IconName, search: norm('download pdf präsentation folien'), run: download(DOWNLOADS.pdf) },
          { id: 'tech-pptx', label: 'Technische Perspektive laden (PowerPoint)', icon: 'download' as IconName, search: norm('download powerpoint pptx technische perspektive technik'), run: download(DOWNLOADS.techPptx) },
          { id: 'tech-pdf', label: 'Technische Perspektive laden (PDF)', icon: 'download' as IconName, search: norm('download pdf technische perspektive technik'), run: download(DOWNLOADS.techPdf) },
          { id: 'xlsx', label: 'Excel-Arbeitsmappe Ist-Analyse laden', icon: 'download' as IconName, search: norm('download excel xlsx arbeitsmappe ist-analyse baseline'), run: download(DOWNLOADS.xlsx) },
          { id: 'xlsx-legal', label: 'Excel-Arbeitsmappe Regulatorik laden', icon: 'download' as IconName, search: norm('download excel xlsx arbeitsmappe regulatorik legals compliance'), run: download(DOWNLOADS.complianceXlsx) },
        ],
      },
    ]
    const tokens = norm(q).split(/\s+/).filter(Boolean)
    if (!tokens.length) {
      return all.filter((g) => ['abschnitte', 'seiten', 'aktionen'].includes(g.id) && g.items.length)
        .map((g) => (g.id === 'aktionen' ? { ...g, items: g.items.slice(0, 1) } : g))
    }
    // Groups with the best match first: "dora" shows the regulation DORA before the page that merely mentions it
    return all
      .map((g, gi) => {
        const hits = g.items
          .filter((c) => tokens.every((t) => c.search.includes(t) || norm(c.label).includes(t)))
          .map((c, i) => ({ c, s: score(c, tokens), i }))
          .sort((a, b) => a.s - b.s || a.i - b.i)
          .slice(0, 7)
        return { g: { ...g, items: hits.map((x) => x.c) }, best: hits.length ? hits[0].s : 9, gi }
      })
      .filter((x) => x.g.items.length)
      .sort((a, b) => a.best - b.best || a.gi - b.gi)
      .map((x) => x.g)
  }, [q, comp, sections, presenting, navigate, setPresenting])

  const flat = groups.flatMap((g) => g.items)
  const sel = Math.min(active, Math.max(0, flat.length - 1))

  useEffect(() => { setActive(0) }, [q])
  useEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [sel, groups])

  const choose = (c: Cmd | undefined) => {
    if (!c) return
    onClose()
    // Close first, then run: focus and scroll position then belong to the target page
    window.setTimeout(c.run, 0)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => (flat.length ? (Math.min(a, flat.length - 1) + 1) % flat.length : 0)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => (flat.length ? (Math.min(a, flat.length - 1) - 1 + flat.length) % flat.length : 0)) }
    else if (e.key === 'Enter') { e.preventDefault(); choose(flat[sel]) }
    else if (e.key === 'Escape') { e.preventDefault(); onClose() }
    else if (e.key === 'Tab') e.preventDefault()
  }

  let n = -1
  return (
    <div className="cmdk-backdrop" onMouseDown={onClose}>
      <div className="cmdk" role="dialog" aria-modal="true" aria-label="Suchen und springen" onMouseDown={(e) => e.stopPropagation()}>
        <div className="cmdk-input">
          <Icon name="search" size={19} />
          <input ref={inputRef} type="text" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKeyDown}
            placeholder="Seite, Abschnitt, Produkt, Regelwerk oder Technologie …" autoComplete="off" spellCheck={false}
            role="combobox" aria-expanded="true" aria-controls="cmdk-list" aria-autocomplete="list"
            aria-activedescendant={flat.length ? `cmdk-opt-${sel}` : undefined} aria-label="Suchbegriff" />
          <kbd>Esc</kbd>
        </div>
        <div className="cmdk-list" id="cmdk-list" role="listbox" aria-label="Treffer" ref={listRef}>
          {groups.map((g) => (
            <div role="group" aria-labelledby={`cmdk-g-${g.id}`} key={g.id}>
              <p className="cmdk-group" id={`cmdk-g-${g.id}`}>{g.label}</p>
              {g.items.map((c) => {
                n += 1
                const k = n
                return (
                  <div key={c.id} id={`cmdk-opt-${k}`} role="option" aria-selected={k === sel}
                    className={k === sel ? 'cmdk-item is-active' : 'cmdk-item'}
                    onMouseMove={() => { if (k !== sel) setActive(k) }} onClick={() => choose(c)}>
                    <Icon name={c.icon} size={17} />
                    <span className="cmdk-label">{c.label}</span>
                    {c.hint && <span className="cmdk-hint">{c.hint}</span>}
                  </div>
                )
              })}
            </div>
          ))}
          {!flat.length && <p className="cmdk-empty">Keine Treffer für „{q}“.</p>}
        </div>
        <div className="cmdk-foot" aria-hidden="true">
          <span><kbd>↑</kbd><kbd>↓</kbd> wählen</span>
          <span><kbd>Enter</kbd> öffnen</span>
          <span><kbd>Esc</kbd> schließen</span>
          <span className="cmdk-count">{comp ? `${comp.regelwerke.length} Regelwerke · ` : ''}{BLIPS.length} Technologien · {PRODUCTS.length} Produkte</span>
        </div>
      </div>
    </div>
  )
}
