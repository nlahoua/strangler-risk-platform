package io.riskplatform.platform;

import java.util.Map;

/** Display names of the products by their identifier in the API path. */
public final class ProductCatalog {

    private static final Map<String, String> NAMES = Map.of(
            "trade-credit", "Core Trade Credit",
            "pos-credit", "Core POS Credit",
            "loan-origination", "Core Loan Origination",
            "credit-underwriting", "Core Credit Underwriting",
            "surety-bonds", "Core Surety Bonds",
            "integration-hub", "Core Integration Hub",
            "statement-analytics", "Statement Analytics",
            "partner-compliance", "Partner Screening",
            "default-scoring", "Default Risk AI",
            "syndicate-desk", "Multi-Insurer Desk");

    private ProductCatalog() {
    }

    /** Display name; unknown identifiers are returned unchanged. */
    public static String name(String product) {
        return NAMES.getOrDefault(product, product);
    }
}
