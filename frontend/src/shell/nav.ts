import { PRODUCTS } from '../data/products'

/**
 * Navigation model of the dashboard: groups, pages with icon and guiding question, order of the story.
 * Metadata only - App.tsx maps the page components by path. Source for sidebar, header
 * (breadcrumbs), search (Ctrl + K), story navigation and presentation mode.
 */

export type IconName =
  | 'home' | 'grid' | 'trend' | 'slides' | 'radar' | 'layers' | 'flag' | 'server' | 'network' | 'shield' | 'checklist'
  | 'box' | 'search' | 'play' | 'menu' | 'close' | 'chevron' | 'left' | 'right' | 'external' | 'download' | 'section'
  | 'expand' | 'stop' | 'apps'

export type GroupId = 'analyse' | 'steuerung' | 'legals' | 'produkte'

export interface NavGroup { id: GroupId; label: string; /** Heading in the sidebar (none for Analyse) */ heading: boolean }

export const GROUPS: NavGroup[] = [
  { id: 'analyse', label: 'Analyse', heading: false },
  { id: 'steuerung', label: 'Technologie-Steuerung', heading: true },
  { id: 'legals', label: 'Legals', heading: true },
  { id: 'produkte', label: 'Produkt-Cockpits', heading: true },
]

export interface NavPage {
  path: string
  label: string
  group: GroupId
  icon: IconName
  /** Guiding question of the page - story navigation, presentation mode and search */
  frage?: string
  /** additional search terms */
  keywords?: string
}

export const PAGES: NavPage[] = [
  { path: '/', label: 'Überblick', group: 'analyse', icon: 'home', frage: 'Worum geht es – und wo stehen wir?', keywords: 'start home cockpit executive summary' },
  { path: '/ist-analyse', label: 'Ist-Analyse', group: 'analyse', icon: 'grid', frage: 'Wo steht das Portfolio heute?', keywords: 'baseline ampel heatmap module kpi befund' },
  { path: '/kpi-verlauf', label: 'KPI-Verlauf', group: 'analyse', icon: 'trend', frage: 'Bewegt sich etwas – und ist es mehr als Rauschen?', keywords: 'trend verlauf rauschband zielpfad wochen' },
  { path: '/praesentation', label: 'Präsentationen', group: 'analyse', icon: 'slides', frage: 'Was entscheiden Geschäftsführung und technische Leitung?', keywords: 'folien deck powerpoint pdf management entscheidung technische perspektive cto technik' },
  { path: '/technologie-radar', label: 'Technologie-Radar', group: 'steuerung', icon: 'radar', frage: 'Welche Technologien setzen wir ein, welche fahren wir zurück?', keywords: 'tech radar adopt trial assess hold' },
  { path: '/zielarchitektur', label: 'Zielarchitektur', group: 'steuerung', icon: 'layers', frage: 'Wie sieht das Zielbild aus – und was ist zu entscheiden?', keywords: 'architektur adr leitprinzipien zielbild' },
  { path: '/roadmap', label: 'Roadmap & Budget', group: 'steuerung', icon: 'flag', frage: 'In welcher Reihenfolge, mit welchem Budget?', keywords: 'roadmap budget wellen migration personentage 90 tage' },
  { path: '/betrieb', label: 'Plattform-Betrieb', group: 'steuerung', icon: 'server', frage: 'Läuft das Zielbild bereits?', keywords: 'betrieb monolith container gateway strangler datenbanken apps' },
  { path: '/netzwerk', label: 'Netzwerk', group: 'steuerung', icon: 'network', frage: 'Wie ist der Stack geschnitten und abgesichert?', keywords: 'docker netze container topologie ki-auditor' },
  { path: '/regulatorik-radar', label: 'Regulatorik-Radar', group: 'legals', icon: 'shield', frage: 'Welche Regelwerke gelten für die Container?', keywords: 'legals compliance dora nis2 ai act dsgvo regelwerke' },
  { path: '/regulatorik-umsetzung', label: 'Umsetzungsstand', group: 'legals', icon: 'checklist', frage: 'Wie weit ist die Umsetzung – und was ist überfällig?', keywords: 'legals compliance lücken fristen audit umsetzung' },
  ...PRODUCTS.map((p): NavPage => ({
    path: `/${p.slug}`, label: p.name, group: 'produkte', icon: 'box', frage: p.aufgabe, keywords: `produkt cockpit ${p.segment}`,
  })),
]

/** Common thread for demos: findings → steering → operations → compliance → decision. */
export const STORY: string[] = [
  '/', '/ist-analyse', '/kpi-verlauf', '/technologie-radar', '/zielarchitektur', '/roadmap', '/betrieb', '/netzwerk',
  '/regulatorik-radar', '/regulatorik-umsetzung', '/praesentation',
]

export const pageByPath = (path: string): NavPage | undefined => PAGES.find((p) => p.path === path)
export const groupOf = (id: GroupId): NavGroup => GROUPS.find((g) => g.id === id) as NavGroup

/** Position in the story; product cockpits belong to the step "Plattform-Betrieb". */
export function storyIndex(path: string): number {
  const i = STORY.indexOf(path)
  if (i >= 0) return i
  return pageByPath(path)?.group === 'produkte' ? STORY.indexOf('/betrieb') : -1
}

export const storyPage = (i: number): NavPage | undefined => (i >= 0 && i < STORY.length ? pageByPath(STORY[i]) : undefined)
