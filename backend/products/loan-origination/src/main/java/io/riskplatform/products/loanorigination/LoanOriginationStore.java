package io.riskplatform.products.loanorigination;

import java.util.List;

/**
 * Data set of Core Loan Origination (ADR-0006): credit, leasing and factoring applications. manualResult = result of
 * the manual review (APPROVE/DECLINE) for applications that the pipeline handed over to case handling.
 * In memory in the monolith, in "OnPremises_loan-origination-db" in the product container.
 */
public interface LoanOriginationStore {

    record Request(String requestId, String product, double amount, String rating, double collateralRatio,
                   String manualResult, boolean seed) {}

    record Data(List<Request> requests) {}

    Data load();
}
