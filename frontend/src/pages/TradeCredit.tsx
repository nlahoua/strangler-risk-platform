import ProductPage from '../ProductPage'
import { TradeCreditCockpit } from '../products/TradeCredit'

/** Cockpit in the dashboard: page frame with technology & migration, business content from src/products/TradeCredit.tsx. */
export default function TradeCredit() {
  return <ProductPage slug="trade-credit"><TradeCreditCockpit /></ProductPage>
}
