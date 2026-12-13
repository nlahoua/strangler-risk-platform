package io.riskplatform.products.suretybonds;

import java.util.List;

import static io.riskplatform.products.suretybonds.SuretyBondsService.ANTRAG;
import static io.riskplatform.products.suretybonds.SuretyBondsService.POLICIERUNG;
import static io.riskplatform.products.suretybonds.SuretyBondsService.PRUEFUNG;
import static io.riskplatform.products.suretybonds.SuretyBondsService.URKUNDE;

/** Seed data of Core Surety Bonds - one source for the in-memory store and the database migration. All companies are fictitious. */
public final class SuretyBondsStartbestand {

    private SuretyBondsStartbestand() {
    }

    public static final List<SuretyBondsStore.PrincipalInput> PRINCIPALS = List.of(
            new SuretyBondsStore.PrincipalInput("Musterbau GmbH", 3_000_000, 1.1, true),
            new SuretyBondsStore.PrincipalInput("Rheinbau Technik GmbH", 2_000_000, 1.3, true),
            new SuretyBondsStore.PrincipalInput("Kaufmann Hochbau AG", 5_000_000, 0.9, true),
            new SuretyBondsStore.PrincipalInput("Alpenland Tiefbau GmbH & Co. KG", 1_500_000, 1.5, true),
            new SuretyBondsStore.PrincipalInput("Elbtal Maschinenbau AG", 4_000_000, 0.8, true)
    );

    public static final List<SuretyBondsStore.SuretyInput> SURETIES = List.of(
            new SuretyBondsStore.SuretyInput("S-1001", "Musterbau GmbH", "Vertragserfüllung", 500_000, 24, URKUNDE, "2025-03", 14, true),
            new SuretyBondsStore.SuretyInput("S-1002", "Musterbau GmbH", "Gewährleistung", 180_000, 60, URKUNDE, "2022-09", 9, true),
            new SuretyBondsStore.SuretyInput("S-1003", "Musterbau GmbH", "Vertragserfüllung", 850_000, 30, URKUNDE, "2025-10", 18, true),
            new SuretyBondsStore.SuretyInput("S-1004", "Musterbau GmbH", "Anzahlung", 420_000, 12, POLICIERUNG, "2026-11", null, true),
            new SuretyBondsStore.SuretyInput("S-1005", "Rheinbau Technik GmbH", "Vertragserfüllung", 640_000, 24, URKUNDE, "2025-06", 16, true),
            new SuretyBondsStore.SuretyInput("S-1006", "Rheinbau Technik GmbH", "Gewährleistung", 260_000, 60, URKUNDE, "2023-04", 11, true),
            new SuretyBondsStore.SuretyInput("S-1007", "Rheinbau Technik GmbH", "Vertragserfüllung", 720_000, 18, PRUEFUNG, "2026-12", null, true),
            new SuretyBondsStore.SuretyInput("S-1008", "Kaufmann Hochbau AG", "Vertragserfüllung", 1_200_000, 36, URKUNDE, "2024-11", 22, true),
            new SuretyBondsStore.SuretyInput("S-1009", "Kaufmann Hochbau AG", "Gewährleistung", 450_000, 60, URKUNDE, "2022-12", 12, true),
            new SuretyBondsStore.SuretyInput("S-1010", "Kaufmann Hochbau AG", "Anzahlung", 900_000, 15, URKUNDE, "2026-02", 13, true),
            new SuretyBondsStore.SuretyInput("S-1011", "Kaufmann Hochbau AG", "Vertragserfüllung", 1_100_000, 24, ANTRAG, "2027-01", null, true),
            new SuretyBondsStore.SuretyInput("S-1012", "Alpenland Tiefbau GmbH & Co. KG", "Vertragserfüllung", 380_000, 24, URKUNDE, "2025-01", 15, true),
            new SuretyBondsStore.SuretyInput("S-1013", "Alpenland Tiefbau GmbH & Co. KG", "Gewährleistung", 150_000, 60, URKUNDE, "2023-08", 8, true),
            new SuretyBondsStore.SuretyInput("S-1014", "Alpenland Tiefbau GmbH & Co. KG", "Vertragserfüllung", 640_000, 20, URKUNDE, "2026-04", 17, true),
            new SuretyBondsStore.SuretyInput("S-1015", "Alpenland Tiefbau GmbH & Co. KG", "Anzahlung", 210_000, 12, PRUEFUNG, "2026-12", null, true),
            new SuretyBondsStore.SuretyInput("S-1016", "Elbtal Maschinenbau AG", "Anzahlung", 1_800_000, 18, URKUNDE, "2026-06", 24, true),
            new SuretyBondsStore.SuretyInput("S-1017", "Elbtal Maschinenbau AG", "Anzahlung", 950_000, 24, URKUNDE, "2026-09", 19, true),
            new SuretyBondsStore.SuretyInput("S-1018", "Elbtal Maschinenbau AG", "Gewährleistung", 300_000, 24, POLICIERUNG, "2026-11", null, true),
            new SuretyBondsStore.SuretyInput("S-1019", "Elbtal Maschinenbau AG", "Vertragserfüllung", 600_000, 12, ANTRAG, "2027-01", null, true),
            new SuretyBondsStore.SuretyInput("S-1020", "Musterbau GmbH", "Gewährleistung", 120_000, 60, ANTRAG, "2027-02", null, true),
            new SuretyBondsStore.SuretyInput("S-1021", "Rheinbau Technik GmbH", "Anzahlung", 300_000, 14, URKUNDE, "2026-11", 10, true),
            new SuretyBondsStore.SuretyInput("S-1022", "Kaufmann Hochbau AG", "Gewährleistung", 520_000, 60, URKUNDE, "2023-02", 12, true)
    );

    public static SuretyBondsStore.Data data() {
        return new SuretyBondsStore.Data(PRINCIPALS, SURETIES);
    }
}
