/**
 * Master data of the ten products - source: docs/products/README.md (product catalog based on public product
 * information). id = product ID in baseline_results.json, slug = route without the slash.
 *
 * One file per product in src/products/meta/<slug>.json: the standalone app of a product reads only its own file,
 * so that its bundle contains nothing about the other products (ADR-0005).
 */
import TRADE_CREDIT from '../products/meta/trade-credit.json'
import POS_CREDIT from '../products/meta/pos-credit.json'
import LOAN_ORIGINATION from '../products/meta/loan-origination.json'
import CREDIT_UNDERWRITING from '../products/meta/credit-underwriting.json'
import SURETY_BONDS from '../products/meta/surety-bonds.json'
import INTEGRATION_HUB from '../products/meta/integration-hub.json'
import STATEMENT_ANALYTICS from '../products/meta/statement-analytics.json'
import PARTNER_COMPLIANCE from '../products/meta/partner-compliance.json'
import DEFAULT_SCORING from '../products/meta/default-scoring.json'
import SYNDICATE_DESK from '../products/meta/syndicate-desk.json'

export interface Product {
  /** Route without the slash, e.g. "trade-credit". */
  slug: string
  /** Product ID of the as-is analysis ("P01" ... "P10"). */
  id: string
  name: string
  segment: string
  /** Purpose (one sentence, lead of the product page). */
  aufgabe: string
  /** Benefit for the customer (one sentence). */
  nutzen: string
  zielkunden: string
  /** Base path of the REST API, e.g. "/api/trade-credit". */
  apiBase: string
  /** Standalone app of the product (runs in the product's container, ADR-0005). */
  app: ProductAppMeta
}

export interface ProductAppMeta {
  /** Subtitle in the app header, e.g. "Partner-Screening und LkSG" */
  subtitle: string
  /** Name of the work list, e.g. "Geschäftspartner" */
  listLabel: string
  /** Name of the core function, e.g. "Partner prüfen" */
  functionLabel: string
  /** Port for direct access (overlay deploy/docker-compose.direct.yml) */
  port: number
}

/** Address of the app through the gateway, e.g. "/apps/partner-compliance/". */
export const appPath = (slug: string) => `/apps/${slug}/`

export const PRODUCTS: Product[] = [
  TRADE_CREDIT, POS_CREDIT, LOAN_ORIGINATION, CREDIT_UNDERWRITING, SURETY_BONDS, INTEGRATION_HUB, STATEMENT_ANALYTICS, PARTNER_COMPLIANCE, DEFAULT_SCORING, SYNDICATE_DESK,
]

/** Product for a route (slug), or undefined. */
export const productBySlug = (slug: string) => PRODUCTS.find((p) => p.slug === slug)

/** Product for a product ID of the as-is analysis ("P01" ...), or undefined. */
export const productById = (id: string) => PRODUCTS.find((p) => p.id === id)

/** Route of a product for a product ID, e.g. "/integration-hub" for "P06". */
export const productPath = (id: string) => `/${productById(id)?.slug ?? ''}`
