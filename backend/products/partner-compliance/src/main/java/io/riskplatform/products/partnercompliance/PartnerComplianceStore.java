package io.riskplatform.products.partnercompliance;

import java.util.List;

/**
 * Data set of Partner Screening (ADR-0006): fictitious sanctions and PEP list and monitored business partners. In the monolith it
 * lives in memory ({@link InMemoryPartnerComplianceStore}), in the product container in its own database ({@link JdbcPartnerComplianceStore}).
 * The business logic in {@link PartnerComplianceService} only knows this interface - the code is the same in both deployment modes.
 */
public interface PartnerComplianceStore {

    /** Compliance has cleared a possible match as harmless. */
    String CLEARED = "CLEARED";
    /** Compliance has confirmed a possible match. */
    String CONFIRMED = "CONFIRMED";

    /** Entry of the fictitious list; seed = part of the seed data (never deleted). */
    record Entry(String name, String listType, boolean seed) {}

    /** Monitored business partner; review = clarification by compliance, or {@code null}. */
    record PartnerInput(String name, String country, String sector, String review, boolean seed) {}

    record Data(List<Entry> watchlist, List<PartnerInput> partners) {}

    Data load();
}
