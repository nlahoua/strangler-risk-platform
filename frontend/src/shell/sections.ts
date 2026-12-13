import { createContext, useContext, useEffect, useRef, useState } from 'react'

/**
 * "Auf dieser Seite" (on this page): collects the sections (h2) of the displayed page automatically from the DOM - no
 * page has to do anything for it. Short name from data-nav (section prop "nav") or from the heading up to the first
 * colon, middle dot, dash or opening parenthesis. Scroll state lives in small components of the header, so that
 * scrolling never re-renders the whole page.
 */

export interface PageSection { el: HTMLElement; label: string; title: string }

const CUT = /:\s| · | \(| – | — /
const MAX = 40

export function sectionLabel(h: HTMLElement): { label: string; title: string } {
  const title = (h.textContent ?? '').replace(/\s+/g, ' ').trim()
  const explicit = h.dataset.nav?.trim()
  if (explicit) return { label: explicit, title }
  let label = title
  const cut = label.search(CUT)
  if (cut > 2) label = label.slice(0, cut).trim()
  if (label.length > MAX) label = `${label.slice(0, MAX - 2).replace(/\s+\S*$/, '')} …`
  return { label, title }
}

/** Visible sections (h2) of the page in root, in document order. */
export function pageSections(root: HTMLElement | null): PageSection[] {
  if (!root) return []
  return Array.from(root.querySelectorAll<HTMLElement>('.page h2'))
    .filter((h) => !h.closest('[role="dialog"], .tip, details:not([open])') && h.getClientRects().length > 0)
    .map((el) => ({ el, ...sectionLabel(el) }))
}

const same = (a: PageSection[], b: PageSection[]) =>
  a.length === b.length && a.every((s, i) => s.el === b[i].el && s.label === b[i].label)

/** Sections of the page in root - collected again as soon as the page renders headings (after loading its data). */
export function useSections(root: HTMLElement | null, key: string): PageSection[] {
  const [sections, setSections] = useState<PageSection[]>([])
  useEffect(() => {
    setSections([])
    if (!root) return
    let timer = 0
    const run = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        const next = pageSections(root)
        setSections((prev) => (same(prev, next) ? prev : next))
      }, 120)
    }
    run()
    const mo = new MutationObserver(run)
    mo.observe(root, { childList: true, subtree: true, characterData: true })
    return () => { mo.disconnect(); window.clearTimeout(timer) }
  }, [root, key])
  return sections
}

/** Index of the section currently below the header (-1 = none yet); at the end of the page, the last one. */
export function useActiveSection(sections: PageSection[], offset: number): number {
  const [active, setActive] = useState(-1)
  useEffect(() => {
    let frame = 0
    const update = () => {
      frame = 0
      const max = document.documentElement.scrollHeight - window.innerHeight
      let idx = -1
      sections.forEach((s, i) => { if (s.el.getBoundingClientRect().top - offset <= 1) idx = i })
      if (sections.length && window.scrollY > 0 && window.scrollY >= max - 2) idx = sections.length - 1
      setActive(idx)
    }
    const onScroll = () => { if (!frame) frame = window.requestAnimationFrame(update) }
    update()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
      if (frame) window.cancelAnimationFrame(frame)
    }
  }, [sections, offset])
  return active
}

/** Reading progress as a bar: writes directly into the element (no React render per scroll frame). */
export function useReadProgress<E extends HTMLElement>() {
  const ref = useRef<E>(null)
  useEffect(() => {
    let frame = 0
    const update = () => {
      frame = 0
      const max = document.documentElement.scrollHeight - window.innerHeight
      const p = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0
      if (ref.current) ref.current.style.transform = `scaleX(${p})`
    }
    const onScroll = () => { if (!frame) frame = window.requestAnimationFrame(update) }
    update()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
      if (frame) window.cancelAnimationFrame(frame)
    }
  }, [])
  return ref
}

/** Smooth scroll to the section (no animation with "reduce motion"); scroll-margin-top keeps it below the header. */
export function scrollToSection(s: PageSection) {
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  s.el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
}

/* ------------------------------------------------------------------ Context of the app shell */

export interface ShellApi {
  presenting: boolean
  setPresenting: (on: boolean) => void
  openSearch: () => void
}

export const ShellContext = createContext<ShellApi>({ presenting: false, setPresenting: () => undefined, openSearch: () => undefined })
export const useShell = () => useContext(ShellContext)
