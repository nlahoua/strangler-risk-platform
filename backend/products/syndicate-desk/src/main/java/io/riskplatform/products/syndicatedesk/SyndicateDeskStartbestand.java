package io.riskplatform.products.syndicatedesk;

import io.riskplatform.products.syndicatedesk.SyndicateDeskStore.CustomerInput;
import io.riskplatform.products.syndicatedesk.SyndicateDeskStore.InsurerInput;

import java.util.List;

/**
 * Seed data of Multi-Insurer Desk - one source for the in-memory store and the database migration. Customers are fictitious, the
 * insurers are publicly known partners.
 */
public final class SyndicateDeskStartbestand {

    private SyndicateDeskStartbestand() {
    }

    /** Underwriting capacity per insurer in the program (synthetic). */
    public static final List<InsurerInput> INSURERS = List.of(
            new InsurerInput("Allianz Trade", 8_000_000, true),
            new InsurerInput("Coface", 3_500_000, true),
            new InsurerInput("Atradius", 2_500_000, true)
    );

    public static final List<CustomerInput> CUSTOMERS = List.of(
            new CustomerInput("Konzernkunde AG", 900_000, true),
            new CustomerInput("Nordwind Logistik GmbH", 2_400_000, true),
            new CustomerInput("Rheinkraft Energiehandel GmbH", 3_200_000, true),
            new CustomerInput("Hansa Stahlhandel KG", 1_800_000, true),
            new CustomerInput("Elbtal Maschinenbau AG", 2_600_000, true),
            new CustomerInput("Kessler Kunststoffwerke GmbH", 2_200_000, true)
    );

    public static SyndicateDeskStore.Data data() {
        return new SyndicateDeskStore.Data(INSURERS, CUSTOMERS);
    }
}
