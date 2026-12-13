import ProductPage from '../ProductPage'
import { PartnerComplianceCockpit } from '../products/PartnerCompliance'

/** Cockpit in the dashboard: page frame with technology & migration, business content from src/products/PartnerCompliance.tsx. */
export default function PartnerCompliance() {
  return <ProductPage slug="partner-compliance"><PartnerComplianceCockpit /></ProductPage>
}
