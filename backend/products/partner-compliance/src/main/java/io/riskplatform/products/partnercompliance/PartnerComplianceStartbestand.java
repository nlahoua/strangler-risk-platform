package io.riskplatform.products.partnercompliance;

import io.riskplatform.products.partnercompliance.PartnerComplianceStore.Entry;
import io.riskplatform.products.partnercompliance.PartnerComplianceStore.PartnerInput;

import java.util.List;

/**
 * Seed data of Partner Screening - one source for the in-memory store of the monolith and for the database migration
 * ({@code db.migration.partner-compliance.V3__Startbestand}). All names are fictitious.
 */
public final class PartnerComplianceStartbestand {

    private PartnerComplianceStartbestand() {
    }

    /** Fictitious sanctions/PEP list (no real persons or companies). */
    public static final List<Entry> WATCHLIST = List.of(
            new Entry("Max Mustermann", "PEP", true),
            new Entry("Erika Musterfrau", "PEP", true),
            new Entry("Hans Beispielmann", "PEP", true),
            new Entry("Shadow Trading Ltd", "SANCTIONS", true),
            new Entry("Phantom Export Holding AG", "SANCTIONS", true),
            new Entry("Nebula Metals Trading LLC", "SANCTIONS", true),
            new Entry("Musterreederei Atlantik GmbH", "WATCHLIST", true),
            new Entry("Schattenbank Invest Ltd", "WATCHLIST", true)
    );

    public static final List<PartnerInput> PARTNERS = List.of(
            new PartnerInput("Max Mustermann", "DE", "Beratung", null, true),
            new PartnerInput("Shadow Trading Limited", "GB", "Rohstoffhandel", null, true),
            new PartnerInput("Nordwind Logistik GmbH", "DE", "Logistik", null, true),
            new PartnerInput("Nebula Metal Trading", "HK", "Rohstoffhandel", null, true),
            new PartnerInput("Reederei Atlantik Nord GmbH", "DE", "Logistik", null, true),
            new PartnerInput("Erika Mustermann", "DE", "Beratung", null, true),
            new PartnerInput("Hansa Stahlhandel KG", "DE", "Metallverarbeitung", null, true),
            new PartnerInput("Schattenbank Invest", "CY", "Finanzdienstleistung", null, true),
            new PartnerInput("Lindenhof Pharma GmbH", "DE", "Chemie/Pharma", null, true),
            new PartnerInput("Hans Beispiel", "AT", "Beratung", null, true),
            new PartnerInput("Elbtal Maschinenbau AG", "DE", "Maschinenbau", null, true),
            new PartnerInput("Textilwerk Mekong Ltd", "VN", "Textil", null, true),
            new PartnerInput("Müller & Söhne Baustoffe", "DE", "Bau", null, true),
            new PartnerInput("Weidmann Fliesenhandel GmbH", "DE", "Großhandel", null, true)
    );

    public static PartnerComplianceStore.Data data() {
        return new PartnerComplianceStore.Data(WATCHLIST, PARTNERS);
    }
}
