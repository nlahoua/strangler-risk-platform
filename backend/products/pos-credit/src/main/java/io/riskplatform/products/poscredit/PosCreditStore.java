package io.riskplatform.products.poscredit;

import java.util.List;

/**
 * Data set of Core POS Credit (ADR-0006): construction sites with limit and open items at the start of the day, plus
 * the POS requests of the current business day. In memory in the monolith, in "OnPremises_pos-credit-db" in the
 * product container.
 */
public interface PosCreditStore {

    record SiteInput(String site, String customer, double limit, double openingUsed, boolean seed) {}

    /** POS request at the goods counter: hour of the business day, construction site, basket, result, response time. */
    record PosRequest(int hour, String site, double amount, boolean approved, int responseMs) {}

    record Data(List<SiteInput> sites, List<PosRequest> requests) {}

    Data load();
}
