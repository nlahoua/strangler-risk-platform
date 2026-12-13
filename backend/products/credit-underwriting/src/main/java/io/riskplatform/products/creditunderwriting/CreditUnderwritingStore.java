package io.riskplatform.products.creditunderwriting;

import java.util.List;

/**
 * Data set of Core Credit Underwriting (ADR-0006): limit applications to the trade credit insurer. underwriterNote = decision of the
 * underwriter for applications outside straight-through processing. In memory in the monolith, in
 * "CloudHosting_credit-underwriting-db" in the product container.
 */
public interface CreditUnderwritingStore {

    record LimitApplication(String id, String buyer, double requestedLimit, int buyerScore, String underwriterNote,
                            boolean seed) {}

    record Data(List<LimitApplication> applications) {}

    Data load();
}
