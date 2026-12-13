import type { ComponentType } from 'react'
import type { Product } from '../data/products'

/**
 * Definition of a standalone product app (ADR-0005). One file per product in src/apps/<slug>.tsx; the build
 * (scripts/build-apps.mjs) includes exactly this one file under the alias "@product-app". The bundle therefore only
 * contains this product's code - just like the classpath of the product container in the backend.
 */

/** Inputs of the core function as query parameters, e.g. { name: 'Shadow Trading Limited', country: 'GB' }. */
export type Params = Record<string, string | number>

/** Read endpoint for the "Betrieb" screen. */
export interface AppEndpoint { path: string; label: string }

export interface ProductApp {
  /** Master data from src/products/meta/<slug>.json */
  meta: Product
  /** Endpoints of the product (without service-info), with a short description */
  endpoints: AppEndpoint[]
  /** Overview: metrics and charts (the same building blocks as in the cockpit) */
  Overview: ComponentType
  /** Work list; onPick takes the values of a row over into the core function */
  List: ComponentType<{ onPick: (params: Params) => void }>
  /** Core function (live calculator); params = query parameters of the address (#/funktion?...) */
  Function: ComponentType<{ params: URLSearchParams }>
}
