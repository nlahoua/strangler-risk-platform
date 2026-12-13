package io.riskplatform.products.tradecredit;

import io.riskplatform.products.tradecredit.TradeCreditStore.DebtorInput;

import java.util.List;

/**
 * Seed data of Core Trade Credit - one source for the in-memory store and the database migration.
 * All companies are fictitious.
 */
public final class TradeCreditStartbestand {

    private TradeCreditStartbestand() {
    }

    public static final List<DebtorInput> DEBTORS = List.of(
            new DebtorInput("Musterbau GmbH", "Bau", 5_000_000, 92, 0, 312_000, true),
            new DebtorInput("Nordwind Logistik GmbH", "Logistik", 12_000_000, 78, 12, 690_000, true),
            new DebtorInput("Hansa Stahlhandel KG", "Stahlhandel", 8_000_000, 85, 5, 655_000, true),
            new DebtorInput("Elbtal Maschinenbau AG", "Maschinenbau", 20_000_000, 88, 3, 940_000, true),
            new DebtorInput("Rheinkraft Energiehandel GmbH", "Energiehandel", 35_000_000, 81, 8, 2_410_000, true),
            new DebtorInput("Weserland Agrar eG", "Agrarhandel", 6_500_000, 70, 20, 205_000, true),
            new DebtorInput("Brückner Elektrotechnik GmbH", "Elektrotechnik", 4_200_000, 66, 30, 196_500, true),
            new DebtorInput("Kessler Kunststoffwerke GmbH", "Kunststoffverarbeitung", 9_500_000, 74, 15, 318_000, true),
            new DebtorInput("Alpenblick Holzbau GmbH", "Holzbau", 2_800_000, 58, 45, 64_000, true),
            new DebtorInput("Lindenhof Pharma GmbH", "Pharma", 15_000_000, 95, 0, 480_000, true),
            new DebtorInput("Falkenried Handels AG", "Großhandel", 3_000_000, 45, 120, 86_000, true),
            new DebtorInput("Ostsee Fischverarbeitung GmbH", "Lebensmittel", 3_600_000, 41, 38, 52_000, true)
    );

    public static TradeCreditStore.Data data() {
        return new TradeCreditStore.Data(DEBTORS, List.of());
    }
}
