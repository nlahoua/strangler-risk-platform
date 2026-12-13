export const PRODUCT_SLUGS = [
  'trade-credit',
  'pos-credit',
  'loan-origination',
  'credit-underwriting',
  'surety-bonds',
  'integration-hub',
  'statement-analytics',
  'partner-compliance',
  'default-scoring',
  'syndicate-desk',
] as const;

export type ProductSlug = (typeof PRODUCT_SLUGS)[number];
