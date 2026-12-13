import { useEffect, useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { modulesOf, pressureOf, useResults } from '../baseline'
import { PRODUCTS } from '../data/products'
import { pct } from '../format'
import { PRESSURE_COLOR, PressureBand, pressureBand } from '../theme'
import { BrandMark, Icon } from './Icon'
import { GROUPS, PAGES } from './nav'

/**
 * Sidebar: groups with icons, product cockpits collapsible (expanded as soon as a product is open) and, per product,
 * a dot for the pressure to act from the as-is analysis. Below 960 px it becomes a drawer (menu button in the header).
 */

const KEY = 'erp.nav.produkte'
function readOpen(): boolean {
  try { return window.localStorage.getItem(KEY) === '1' } catch { return false }
}
function writeOpen(open: boolean) {
  try { window.localStorage.setItem(KEY, open ? '1' : '0') } catch { /* convenience only */ }
}

export default function Sidebar({ id, open, onNavigate }: { id: string; open: boolean; onNavigate: () => void }) {
  const { pathname } = useLocation()
  const onProduct = PRODUCTS.some((p) => `/${p.slug}` === pathname)
  const [prodOpen, setProdOpen] = useState(readOpen)
  useEffect(() => { if (onProduct) setProdOpen(true) }, [onProduct])
  const toggle = () => setProdOpen((v) => { writeOpen(!v); return !v })

  const { data } = useResults()
  const pressure = (pid: string): { band: PressureBand; value: number } | null => {
    if (!data) return null
    const v = pressureOf(modulesOf(data, pid))
    return { band: pressureBand(v), value: v }
  }

  return (
    <nav id={id} className={open ? 'sidebar is-open' : 'sidebar'} aria-label="Hauptnavigation">
      <Link to="/" className="brand" onClick={onNavigate}>
        <BrandMark />
        <span className="brand-text">
          <span className="brand-name">ARC</span>
          <small>Enterprise Risk Platform</small>
        </span>
      </Link>

      <div className="nav-scroll">
        {GROUPS.map((g) => {
          const pages = PAGES.filter((p) => p.group === g.id)
          if (g.id !== 'produkte') {
            return (
              <div className="nav-section" key={g.id}>
                {g.heading && <p className="nav-group">{g.label}</p>}
                <ul>
                  {pages.map((p) => (
                    <li key={p.path}>
                      <NavLink to={p.path} end={p.path === '/'} className="nav-link" onClick={onNavigate}>
                        <Icon name={p.icon} />
                        <span>{p.label}</span>
                      </NavLink>
                    </li>
                  ))}
                </ul>
              </div>
            )
          }
          return (
            <div className="nav-section" key={g.id}>
              <button type="button" className="nav-group nav-toggle" aria-expanded={prodOpen} aria-controls="nav-produkte" onClick={toggle}>
                <span>{g.label}</span>
                <span className="nav-count">{PRODUCTS.length}</span>
                <Icon name="chevron" size={15} className="nav-chevron" />
              </button>
              <ul id="nav-produkte" hidden={!prodOpen}>
                {PRODUCTS.map((p) => {
                  const pr = pressure(p.id)
                  return (
                    <li key={p.slug}>
                      <NavLink to={`/${p.slug}`} className="nav-link nav-product" onClick={onNavigate}
                        title={pr ? `${p.name} · Handlungsdruck ${pr.band} (${pct(pr.value)})` : p.name}>
                        <i className="nav-dot" aria-hidden="true" style={pr ? { background: PRESSURE_COLOR[pr.band] } : undefined} />
                        <span>{p.name}</span>
                        {pr && <span className="sr-only">, Handlungsdruck {pr.band}</span>}
                      </NavLink>
                    </li>
                  )
                })}
              </ul>
              <Link to="/betrieb#apps" className="nav-link nav-apps" onClick={onNavigate}>
                <Icon name="apps" />
                <span>Eigenständige Apps</span>
              </Link>
            </div>
          )
        })}
      </div>

      <div className="nav-foot">
        <p>Demonstrator · synthetische Daten</p>
        <p className="nav-keys"><kbd>Strg</kbd>+<kbd>K</kbd> Suchen &amp; springen</p>
      </div>
    </nav>
  )
}
