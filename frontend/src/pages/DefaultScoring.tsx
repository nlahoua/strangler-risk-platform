import ProductPage from '../ProductPage'
import { DefaultScoringCockpit } from '../products/DefaultScoring'

/** Cockpit in the dashboard: page frame with technology & migration, business content from src/products/DefaultScoring.tsx. */
export default function DefaultScoring() {
  return <ProductPage slug="default-scoring"><DefaultScoringCockpit /></ProductPage>
}
