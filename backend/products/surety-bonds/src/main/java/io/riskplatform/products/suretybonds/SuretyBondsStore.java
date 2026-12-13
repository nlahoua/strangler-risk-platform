package io.riskplatform.products.suretybonds;

import java.util.List;

/**
 * Data set of Core Surety Bonds (ADR-0006): principals with their surety facility, and surety bonds with their lifecycle stage.
 * In memory in the monolith, in "OnPremises_surety-bonds-db" in the product container.
 */
public interface SuretyBondsStore {

    record PrincipalInput(String principal, double facility, double feeRate, boolean seed) {}

    record SuretyInput(String id, String principal, String type, double amount, int termMonths, String stage,
                       String start, Integer leadTimeMinutes, boolean seed) {}

    record Data(List<PrincipalInput> principals, List<SuretyInput> sureties) {}

    Data load();
}
