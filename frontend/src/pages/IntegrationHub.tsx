import ProductPage from '../ProductPage'
import { IntegrationHubCockpit } from '../products/IntegrationHub'

/** Cockpit in the dashboard: page frame with technology & migration, business content from src/products/IntegrationHub.tsx. */
export default function IntegrationHub() {
  return <ProductPage slug="integration-hub"><IntegrationHubCockpit /></ProductPage>
}
