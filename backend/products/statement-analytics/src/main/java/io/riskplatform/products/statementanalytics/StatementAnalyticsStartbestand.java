package io.riskplatform.products.statementanalytics;

import io.riskplatform.products.statementanalytics.StatementAnalyticsDtos.BalanceSheet;

import java.util.List;

/** Seed data of Statement Analytics - one source for the in-memory store and the database migration. All companies fictitious, FY 2025. */
public final class StatementAnalyticsStartbestand {

    private StatementAnalyticsStartbestand() {
    }

    public static final List<StatementAnalyticsStore.StatementInput> COMPANIES = List.of(
            new StatementAnalyticsStore.StatementInput("Lindenhof Pharma GmbH", "Pharma", 2025,
                    new BalanceSheet(9_600_000, 22_000_000, 3_100_000, 280_000, 11_500_000, 5_200_000), 6, true),
            new StatementAnalyticsStore.StatementInput("Elbtal Maschinenbau AG", "Maschinenbau", 2025,
                    new BalanceSheet(14_000_000, 41_000_000, 4_200_000, 900_000, 22_000_000, 13_500_000), 9, true),
            new StatementAnalyticsStore.StatementInput("Musterbau GmbH", "Bau", 2025,
                    new BalanceSheet(2_100_000, 9_800_000, 780_000, 210_000, 6_400_000, 4_900_000), 4, true),
            new StatementAnalyticsStore.StatementInput("Nordwind Logistik GmbH", "Logistik", 2025,
                    new BalanceSheet(4_400_000, 18_500_000, 1_350_000, 520_000, 6_100_000, 5_400_000), 7, true),
            new StatementAnalyticsStore.StatementInput("Weserland Agrar eG", "Agrarhandel", 2025,
                    new BalanceSheet(3_000_000, 11_200_000, 620_000, 310_000, 5_900_000, 4_100_000), 5, true),
            new StatementAnalyticsStore.StatementInput("Kessler Kunststoffwerke GmbH", "Kunststoffverarbeitung", 2025,
                    new BalanceSheet(2_600_000, 14_800_000, 550_000, 480_000, 5_200_000, 4_600_000), 8, true),
            new StatementAnalyticsStore.StatementInput("Brückner Elektrotechnik GmbH", "Elektrotechnik", 2025,
                    new BalanceSheet(900_000, 7_600_000, 120_000, 290_000, 3_100_000, 3_600_000), 6, true),
            new StatementAnalyticsStore.StatementInput("Falkenried Handels AG", "Großhandel", 2025,
                    new BalanceSheet(350_000, 6_900_000, -180_000, 340_000, 2_400_000, 3_300_000), 11, true)
    );

    public static StatementAnalyticsStore.Data data() {
        return new StatementAnalyticsStore.Data(COMPANIES);
    }
}
