import ProductPage from '../ProductPage'
import { StatementAnalyticsCockpit } from '../products/StatementAnalytics'

/** Cockpit in the dashboard: page frame with technology & migration, business content from src/products/StatementAnalytics.tsx. */
export default function StatementAnalytics() {
  return <ProductPage slug="statement-analytics"><StatementAnalyticsCockpit /></ProductPage>
}
