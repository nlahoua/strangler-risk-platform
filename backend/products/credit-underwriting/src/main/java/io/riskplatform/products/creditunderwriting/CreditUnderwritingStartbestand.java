package io.riskplatform.products.creditunderwriting;

import io.riskplatform.products.creditunderwriting.CreditUnderwritingStore.LimitApplication;

import java.util.List;

/** Seed data of Core Credit Underwriting - one source for the in-memory store and the database migration. All companies are fictitious. */
public final class CreditUnderwritingStartbestand {

    private CreditUnderwritingStartbestand() {
    }

    public static final List<LimitApplication> APPLICATIONS = List.of(
            new LimitApplication("A-2401", "Nordwind Logistik GmbH", 100_000, 85, null, true),
            new LimitApplication("A-2402", "Brückner Elektrotechnik GmbH", 50_000, 62, null, true),
            new LimitApplication("A-2403", "Hansa Stahlhandel KG", 400_000, 72, null, true),
            new LimitApplication("A-2404", "Lindenhof Pharma GmbH", 180_000, 93, null, true),
            new LimitApplication("A-2405", "Weserland Agrar eG", 120_000, 64, null, true),
            new LimitApplication("A-2406", "Ostsee Fischverarbeitung GmbH", 60_000, 36, null, true),
            new LimitApplication("A-2407", "Kessler Kunststoffwerke GmbH", 240_000, 46, null, true),
            new LimitApplication("A-2408", "Elbtal Maschinenbau AG", 220_000, 88, null, true),
            new LimitApplication("A-2409", "Alpenblick Holzbau GmbH", 75_000, 63, null, true),
            new LimitApplication("A-2410", "Rheinkraft Energiehandel GmbH", 600_000, 81, null, true),
            new LimitApplication("A-2411", "Weidmann Fliesenhandel GmbH", 90_000, 68, null, true),
            new LimitApplication("A-2412", "Musterbau GmbH", 160_000, 79, null, true)
    );

    public static CreditUnderwritingStore.Data data() {
        return new CreditUnderwritingStore.Data(APPLICATIONS);
    }
}
