import ProductPage from '../ProductPage'
import { SuretyBondsCockpit } from '../products/SuretyBonds'

/** Cockpit in the dashboard: page frame with technology & migration, business content from src/products/SuretyBonds.tsx. */
export default function SuretyBonds() {
  return <ProductPage slug="surety-bonds"><SuretyBondsCockpit /></ProductPage>
}
