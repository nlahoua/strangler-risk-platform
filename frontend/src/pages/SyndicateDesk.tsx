import ProductPage from '../ProductPage'
import { SyndicateDeskCockpit } from '../products/SyndicateDesk'

/** Cockpit in the dashboard: page frame with technology & migration, business content from src/products/SyndicateDesk.tsx. */
export default function SyndicateDesk() {
  return <ProductPage slug="syndicate-desk"><SyndicateDeskCockpit /></ProductPage>
}
