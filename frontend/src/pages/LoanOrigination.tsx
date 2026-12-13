import ProductPage from '../ProductPage'
import { LoanOriginationCockpit } from '../products/LoanOrigination'

/** Cockpit in the dashboard: page frame with technology & migration, business content from src/products/LoanOrigination.tsx. */
export default function LoanOrigination() {
  return <ProductPage slug="loan-origination"><LoanOriginationCockpit /></ProductPage>
}
