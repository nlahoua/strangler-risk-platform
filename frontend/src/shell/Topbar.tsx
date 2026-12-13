import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ms } from '../format'
import { summarize, useServiceMap } from '../serviceMap'
import { Icon } from './Icon'
import { STORY, groupOf, pageByPath, storyIndex, storyPage } from './nav'
import { PageSection, scrollToSection, useActiveSection, useReadProgress, useSections } from './sections'

/**
 * Sticky header for all pages: breadcrumbs (or the story progress in presentation mode), search, live indicator of
 * the platform, present button; below it "Auf dieser Seite" with the sections and a reading progress bar.
 * Its height is available as the CSS variable --topbar-h (jump targets, sticky detail cards).
 */
export default function Topbar({ main, navOpen, onToggleNav, onSearch, presenting, onPresent }: {
  main: HTMLElement | null; navOpen: boolean; onToggleNav: () => void; onSearch: () => void
  presenting: boolean; onPresent: (on: boolean) => void
}) {
  const { pathname } = useLocation()
  const sections = useSections(main, pathname)
  const progress = useReadProgress<HTMLDivElement>()
  const headerRef = useRef<HTMLElement>(null)
  const [height, setHeight] = useState(100)

  useLayoutEffect(() => {
    const el = headerRef.current
    if (!el) return
    const apply = () => {
      const h = Math.round(el.getBoundingClientRect().height)
      setHeight(h)
      document.documentElement.style.setProperty('--topbar-h', `${h}px`)
    }
    apply()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(apply)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  return (
    <header className="topbar" ref={headerRef}>
      <div className="topbar-row">
        <button type="button" className="icon-btn menu-btn" aria-label={navOpen ? 'Navigation schließen' : 'Navigation öffnen'}
          aria-expanded={navOpen} aria-controls="hauptnavigation" onClick={onToggleNav}>
          <Icon name={navOpen ? 'close' : 'menu'} size={20} />
        </button>
        {presenting ? <StoryProgress pathname={pathname} /> : <Breadcrumb pathname={pathname} />}
        <div className="topbar-actions">
          <button type="button" className="search-btn" onClick={onSearch} aria-keyshortcuts="Control+K" aria-label="Suchen und springen (Strg + K)">
            <Icon name="search" size={17} />
            <span className="search-text">Suchen …</span>
            <kbd>Strg K</kbd>
          </button>
          <LivePill />
          <button type="button" className={presenting ? 'present-btn is-on' : 'present-btn'} aria-pressed={presenting}
            aria-label={presenting ? 'Präsentationsmodus beenden' : 'Präsentieren'}
            onClick={() => onPresent(!presenting)} title={presenting ? 'Präsentationsmodus beenden (Esc)' : 'Präsentationsmodus: Vollbild, Story mit Pfeiltasten'}>
            <Icon name={presenting ? 'stop' : 'play'} size={16} />
            <span>{presenting ? 'Beenden' : 'Präsentieren'}</span>
          </button>
        </div>
      </div>
      {/* The threshold lies below the jump target (scroll-margin-top = header + 1.25 rem): after the jump the section is active */}
      {sections.length >= 2 && <SectionChips sections={sections} offset={height + 32} />}
      <div className="read-progress" ref={progress} aria-hidden="true" />
    </header>
  )
}

/* ------------------------------------------------------------------ Breadcrumbs */

function Breadcrumb({ pathname }: { pathname: string }) {
  const page = pageByPath(pathname)
  if (!page) return <div className="crumbs" />
  return (
    <nav className="crumbs" aria-label="Position">
      <ol>
        {page.path !== '/' && <li className="crumb-group">{groupOf(page.group).label}</li>}
        <li aria-current="page">{page.label}</li>
      </ol>
    </nav>
  )
}

/* ------------------------------------------------------------------ Story progress (presentation mode) */

function StoryProgress({ pathname }: { pathname: string }) {
  const navigate = useNavigate()
  const i = storyIndex(pathname)
  const page = pageByPath(pathname)
  const prev = storyPage(i - 1), next = storyPage(i + 1)
  return (
    <div className="story-progress">
      <button type="button" className="icon-btn" disabled={!prev} onClick={() => prev && navigate(prev.path)}
        aria-label={prev ? `Zurück: ${prev.label} (Pfeil links)` : 'Anfang der Story'}>
        <Icon name="left" size={18} />
      </button>
      <ol className="story-steps" aria-label="Story">
        {STORY.map((path, k) => {
          const p = pageByPath(path)
          return (
            <li key={path}>
              <Link to={path} className={k === i ? 'is-current' : k < i ? 'is-done' : undefined}
                aria-current={k === i ? 'step' : undefined} aria-label={`Schritt ${k + 1}: ${p?.label}`} title={p?.label} />
            </li>
          )
        })}
      </ol>
      <span className="story-where">
        <strong>{i >= 0 ? `${i + 1} / ${STORY.length}` : '–'}</strong> {page?.label}
      </span>
      <button type="button" className="icon-btn" disabled={!next} onClick={() => next && navigate(next.path)}
        aria-label={next ? `Weiter: ${next.label} (Pfeil rechts)` : 'Ende der Story'}>
        <Icon name="right" size={18} />
      </button>
    </div>
  )
}

/* ------------------------------------------------------------------ Live indicator */

/** Reachability of the ten product APIs through the gateway (every 15 s) - a click leads to platform operations. */
function LivePill() {
  const map = useServiceMap(15000)
  const s = summarize(map.probes)
  const state = map.updatedAt === null ? 'wait' : s.reachable === s.total && s.total > 0 ? 'up' : s.reachable > 0 ? 'part' : 'down'
  const text = state === 'wait' ? 'Verbinde …'
    : state === 'down' ? 'Offline · statische Daten'
      : `${s.reachable}/${s.total} Produkte${s.medianMs !== null ? ` · ${ms(s.medianMs)}` : ''}`
  return (
    <Link to="/betrieb" className={`live-pill is-${state}`}
      title="Erreichbarkeit der Produkt-APIs über das Gateway, alle 15 s gemessen – Details im Plattform-Betrieb">
      <i className="live-dot" aria-hidden="true" />
      <span className="live-label">{state === 'up' || state === 'part' ? 'Live' : ''}</span>
      <span className="live-text">{text}</span>
    </Link>
  )
}

/* ------------------------------------------------------------------ On this page */

function SectionChips({ sections, offset }: { sections: PageSection[]; offset: number }) {
  const active = useActiveSection(sections, offset)
  const listRef = useRef<HTMLOListElement>(null)
  // Scroll the active entry horizontally into view - without scrolling the page
  useEffect(() => {
    const list = listRef.current
    const item = active >= 0 ? (list?.children[active] as HTMLElement | undefined) : undefined
    if (!list || !item) return
    const l = item.offsetLeft, r = l + item.offsetWidth
    if (l < list.scrollLeft + 24) list.scrollTo({ left: Math.max(0, l - 48), behavior: 'smooth' })
    else if (r > list.scrollLeft + list.clientWidth - 24) list.scrollTo({ left: r - list.clientWidth + 48, behavior: 'smooth' })
  }, [active])
  return (
    <nav className="section-chips" aria-label="Auf dieser Seite">
      <span className="chips-label"><Icon name="section" size={15} />Auf dieser Seite</span>
      <ol ref={listRef}>
        {sections.map((s, i) => (
          <li key={i}>
            <button type="button" className={i === active ? 'chip is-active' : 'chip'} aria-current={i === active ? 'location' : undefined}
              title={s.title !== s.label ? s.title : undefined} onClick={() => scrollToSection(s)}>
              {s.label}
            </button>
          </li>
        ))}
      </ol>
    </nav>
  )
}
