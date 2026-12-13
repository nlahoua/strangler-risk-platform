import ProductPage from '../ProductPage'
import { PosCreditCockpit } from '../products/PosCredit'

/** Cockpit in the dashboard: page frame with technology & migration, business content from src/products/PosCredit.tsx. */
export default function PosCredit() {
  return <ProductPage slug="pos-credit"><PosCreditCockpit /></ProductPage>
}
