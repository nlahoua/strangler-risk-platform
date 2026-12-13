import ProductPage from '../ProductPage'
import { CreditUnderwritingCockpit } from '../products/CreditUnderwriting'

/** Cockpit in the dashboard: page frame with technology & migration, business content from src/products/CreditUnderwriting.tsx. */
export default function CreditUnderwriting() {
  return <ProductPage slug="credit-underwriting"><CreditUnderwritingCockpit /></ProductPage>
}
