package io.riskplatform.products.poscredit;

import io.riskplatform.products.poscredit.PosCreditStore.PosRequest;
import io.riskplatform.products.poscredit.PosCreditStore.SiteInput;

import java.util.ArrayList;
import java.util.List;

/**
 * Seed data of Core POS Credit - one source for the in-memory store and the database migration. The POS requests of
 * the business day are generated deterministically (fixed order and baskets) and run through the business rule.
 */
public final class PosCreditStartbestand {

    private PosCreditStartbestand() {
    }

    public static final List<SiteInput> SITES = List.of(
            new SiteInput("Baustelle Nord", "Musterbau GmbH", 10_000, 1_800, true),
            new SiteInput("Baustelle Süd", "Musterbau GmbH", 10_000, 7_600, true),
            new SiteInput("Schulzentrum West", "Rheinbau Technik GmbH", 40_000, 14_500, true),
            new SiteInput("Wohnquartier Lindenallee", "Rheinbau Technik GmbH", 25_000, 17_800, true),
            new SiteInput("Brückensanierung Talweg", "Alpenland Tiefbau GmbH & Co. KG", 60_000, 22_000, true),
            new SiteInput("Gewerbepark Ost", "Kaufmann Hochbau AG", 35_000, 24_900, true),
            new SiteInput("Ärztehaus am Markt", "Kaufmann Hochbau AG", 20_000, 6_300, true),
            new SiteInput("Altbausanierung Kirchgasse", "Sommer Malerbetrieb GmbH", 8_000, 900, true)
    );

    /** Requests per hour from 7 am to 5 pm (morning peak, midday dip, afternoon peak). */
    private static final int[] REQUESTS_PER_HOUR = {14, 18, 15, 11, 9, 7, 10, 12, 9, 6, 4};
    /** Order in which the construction sites send requests (index into {@link #SITES}). */
    private static final int[] SITE_ORDER = {2, 4, 5, 3, 6, 1, 4, 2, 7, 5, 3, 4, 6, 2, 5, 0, 4, 3, 1, 7};
    /** Basket amounts in €, used cyclically. */
    private static final double[] BASKETS = {85, 240, 120, 460, 310, 1_250, 95, 540, 180, 2_100, 260,
            390, 150, 720, 210, 1_480, 330, 65, 610, 275, 3_400, 140};

    public static final List<PosRequest> REQUESTS = generate();

    private static List<PosRequest> generate() {
        double[] used = SITES.stream().mapToDouble(SiteInput::openingUsed).toArray();
        List<PosRequest> out = new ArrayList<>();
        int request = 0;
        for (int h = 0; h < REQUESTS_PER_HOUR.length; h++) {
            for (int i = 0; i < REQUESTS_PER_HOUR[h]; i++) {
                int s = SITE_ORDER[request % SITE_ORDER.length];
                double amount = BASKETS[(request * 7) % BASKETS.length];
                boolean approved = PosCreditService.approve(amount, SITES.get(s).limit(), used[s]);
                if (approved) {
                    used[s] += amount;
                }
                out.add(new PosRequest(PosCreditService.FIRST_HOUR + h, SITES.get(s).site(), amount, approved,
                        45 + (int) ((request * 37L) % 70)));
                request++;
            }
        }
        return List.copyOf(out);
    }

    public static PosCreditStore.Data data() {
        return new PosCreditStore.Data(SITES, REQUESTS);
    }
}
