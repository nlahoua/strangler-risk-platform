import { Link, useLocation } from 'react-router-dom'
import { PRODUCTS } from '../data/products'
import { Icon } from './Icon'
import { NavPage, STORY, pageByPath, storyIndex, storyPage } from './nav'

/**
 * Footer of every page: the common thread of the demo (back / next with the guiding question, "Schritt n von 11").
 * On product cockpits: previous / next product and the way back into the story (Plattform-Betrieb).
 */
export default function StoryNav() {
  const { pathname } = useLocation()
  const page = pageByPath(pathname)
  if (!page) return null

  if (page.group === 'produkte') {
    const i = PRODUCTS.findIndex((p) => `/${p.slug}` === pathname)
    const prev = pageByPath(`/${PRODUCTS[(i - 1 + PRODUCTS.length) % PRODUCTS.length].slug}`)
    const next = pageByPath(`/${PRODUCTS[(i + 1) % PRODUCTS.length].slug}`)
    return (
      <nav className="story-nav" aria-label="Produkt-Cockpits">
        <StoryLink page={prev} dir="prev" kicker="Vorheriges Produkt" />
        <p className="story-step">
          Produkt {i + 1} von {PRODUCTS.length}
          <Link to="/betrieb">Zurück zur Story: Plattform-Betrieb</Link>
        </p>
        <StoryLink page={next} dir="next" kicker="Nächstes Produkt" />
      </nav>
    )
  }

  const i = storyIndex(pathname)
  if (i < 0) return null
  return (
    <nav className="story-nav" aria-label="Story-Navigation">
      <StoryLink page={storyPage(i - 1)} dir="prev" kicker="Zurück" />
      <p className="story-step">
        Schritt {i + 1} von {STORY.length}
        <span className="story-dots" aria-hidden="true">
          {STORY.map((p, k) => <i key={p} className={k === i ? 'is-current' : k < i ? 'is-done' : undefined} />)}
        </span>
      </p>
      <StoryLink page={storyPage(i + 1)} dir="next" kicker="Weiter" />
    </nav>
  )
}

function StoryLink({ page, dir, kicker }: { page?: NavPage; dir: 'prev' | 'next'; kicker: string }) {
  if (!page) return <span className={`story-link is-empty ${dir}`} />
  return (
    <Link to={page.path} className={`story-link ${dir}`} rel={dir}>
      <span className="story-kicker">
        {dir === 'prev' && <Icon name="left" size={15} />}
        {kicker}
        {dir === 'next' && <Icon name="right" size={15} />}
      </span>
      <strong>{page.label}</strong>
      {page.frage && <small>{page.frage}</small>}
    </Link>
  )
}
