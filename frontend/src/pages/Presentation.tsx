import { KeyboardEvent, useRef } from 'react'
import { useSearchParams } from 'react-router-dom'
import { DOWNLOADS, SlideInfo, useJson } from '../baseline'
import { Loading } from '../components'

/**
 * Presentations: management presentation (executive board) and technical perspective (technical lead) as tabs.
 * Both decks are built from the same result files as the dashboard (presentation/build_deck.js, build_tech_deck.js);
 * the selected tab lives in the URL (?deck=technik) so that it can be linked directly.
 */

type DeckId = 'management' | 'technik'

interface Deck {
  tab: string
  zielgruppe: string
  kicker: string
  title: string
  lead: string
  manifest: string
  base: string
  downloads: { label: string; href: string; primary?: boolean; pdf?: boolean }[]
}

const DECKS: Record<DeckId, Deck> = {
  management: {
    tab: 'Management-Präsentation',
    zielgruppe: 'für die Geschäftsführung',
    kicker: 'Management-Präsentation · für die Geschäftsführung',
    title: 'Ist-Analyse und Migrationspfad',
    lead: 'Diskussionsgrundlage für die Geschäftsführung: Befunde der Baseline, Priorisierung, Roadmap, Budget und die drei Entscheidungen für den Start. Alle Zahlen stammen aus derselben Auswertung wie das Dashboard.',
    manifest: '/slides/manifest.json',
    base: '/slides/',
    downloads: [
      { label: 'PowerPoint herunterladen', href: DOWNLOADS.pptx, primary: true },
      { label: 'PDF öffnen', href: DOWNLOADS.pdf, pdf: true },
      { label: 'Excel-Arbeitsmappe', href: DOWNLOADS.xlsx },
    ],
  },
  technik: {
    tab: 'Technische Perspektive',
    zielgruppe: 'für die technische Leitung',
    kicker: 'Technische Perspektive · für die technische Leitung',
    title: 'Architektur, Plattform und Migrationsmechanik',
    lead: 'Für die technische Leitung: wo die technische Schuld steckt, wie die Zielarchitektur trägt, wie die Migration je Produkt umschaltet, welche Qualitäts-Gates gelten, was der Betrieb braucht und welche Entscheidungen der Start erfordert – aus denselben Daten wie Dashboard und Management-Präsentation.',
    manifest: '/slides-tech/manifest.json',
    base: '/slides-tech/',
    downloads: [
      { label: 'PowerPoint herunterladen', href: DOWNLOADS.techPptx, primary: true },
      { label: 'PDF öffnen', href: DOWNLOADS.techPdf, pdf: true },
    ],
  },
}
const ORDER: DeckId[] = ['management', 'technik']

/** Slide grid of one deck; remounted per deck (key) so that slides of the other deck never flash up on a switch. */
function SlideGrid({ deck }: { deck: Deck }) {
  const { data, error } = useJson<SlideInfo[]>(deck.manifest)
  if (!data) return <Loading error={error} />
  return (
    <>
      <p className="deck-count">{data.length} Folien · Klick öffnet die Folie in voller Größe</p>
      <ol className="slides">
        {data.map((s) => (
          <li key={s.nr} id={`folie-${s.nr}`}>
            <a href={`${deck.base}${s.bild}`} target="_blank" rel="noreferrer">
              <img src={`${deck.base}${s.bild}`} alt={`Folie ${s.nr}: ${s.titel}`} loading={s.nr > 2 ? 'lazy' : 'eager'} width={1920} height={1080} />
            </a>
            <p><span className="muted">{s.nr} · {s.tracker}</span><br />{s.titel}</p>
          </li>
        ))}
      </ol>
    </>
  )
}

export default function Presentation() {
  const [params, setParams] = useSearchParams()
  const id: DeckId = params.get('deck') === 'technik' ? 'technik' : 'management'
  const deck = DECKS[id]
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([])

  const select = (next: DeckId) => setParams((p) => {
    const q = new URLSearchParams(p)
    if (next === 'management') q.delete('deck')
    else q.set('deck', next)
    return q
  }, { replace: true })

  // Tabs per WAI-ARIA: arrow keys switch, Home/End jump to the edges
  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    const i = ORDER.indexOf(id)
    const to = e.key === 'ArrowRight' ? (i + 1) % ORDER.length : e.key === 'ArrowLeft' ? (i - 1 + ORDER.length) % ORDER.length
      : e.key === 'Home' ? 0 : e.key === 'End' ? ORDER.length - 1 : -1
    if (to < 0) return
    e.preventDefault()
    select(ORDER[to])
    tabRefs.current[to]?.focus()
  }

  return (
    <article className="page">
      <p className="kicker">Präsentationen</p>
      <div className="deck-tabs" role="tablist" aria-label="Präsentation wählen">
        {ORDER.map((d, i) => (
          <button key={d} type="button" role="tab" id={`deck-tab-${d}`} aria-selected={d === id} aria-controls="deck-panel"
            tabIndex={d === id ? 0 : -1} ref={(el) => { tabRefs.current[i] = el }}
            className={d === id ? 'deck-tab is-active' : 'deck-tab'} onClick={() => select(d)} onKeyDown={onKeyDown}>
            <strong>{DECKS[d].tab}</strong>
            <small>{DECKS[d].zielgruppe}</small>
          </button>
        ))}
      </div>
      <div role="tabpanel" id="deck-panel" aria-labelledby={`deck-tab-${id}`}>
        <h1>{deck.title}</h1>
        <p className="lead">{deck.lead}</p>
        <div className="actions">
          {deck.downloads.map((d) => (
            <a key={d.href} className={d.primary ? 'btn primary' : 'btn'} href={d.href}
              {...(d.pdf ? { target: '_blank', rel: 'noreferrer' } : { download: true })}>
              {d.label}
            </a>
          ))}
        </div>
        <SlideGrid key={id} deck={deck} />
      </div>
    </article>
  )
}
