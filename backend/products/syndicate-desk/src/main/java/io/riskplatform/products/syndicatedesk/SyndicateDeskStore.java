package io.riskplatform.products.syndicatedesk;

import java.util.List;

/**
 * Data set of Multi-Insurer Desk (ADR-0006): trade credit insurers with their underwriting capacity in the program, and customers
 * with their required limit. In memory in the monolith, in "CloudHosting_syndicate-desk-db" in the product container.
 */
public interface SyndicateDeskStore {

    record InsurerInput(String insurer, double capacity, boolean seed) {}

    record CustomerInput(String customer, double requiredLimit, boolean seed) {}

    record Data(List<InsurerInput> insurers, List<CustomerInput> customers) {}

    Data load();
}
