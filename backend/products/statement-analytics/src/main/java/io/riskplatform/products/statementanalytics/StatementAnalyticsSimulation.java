package io.riskplatform.products.statementanalytics;

import io.riskplatform.common.db.ActivityLog.Event;
import io.riskplatform.products.statementanalytics.StatementAnalyticsDtos.BalanceSheet;
import io.riskplatform.products.statementanalytics.StatementAnalyticsStore.Data;
import io.riskplatform.products.statementanalytics.StatementAnalyticsStore.StatementInput;

import java.util.ArrayList;
import java.util.List;
import java.util.random.RandomGenerator;

/**
 * Simulation of Statement Analytics (ADR-0006) as a pure function: new annual financial statements are uploaded and analyzed,
 * existing companies submit the following year (with a possible rating change). Balance sheets always satisfy the
 * rules of the analysis (equity ≤ total assets etc.). Simulated companies are capped.
 * <p>
 * Long run: a following year only exists up to fiscal year {@value #LATEST_FISCAL_YEAR} - otherwise every tick would
 * advance one year (fiscal year 2189 after one day) and total assets would grow without bound. If no following year is
 * due, the mandate of a simulated company ends; it can be imported again later.
 */
public final class StatementAnalyticsSimulation {

    public static final int MAX_SIMULATED = 16;
    /** Latest fiscal year a company can submit (reference date of the demonstrator: November 2026). */
    public static final int LATEST_FISCAL_YEAR = 2026;
    static final String[][] NEW_COMPANIES = {
            {"Auental Getränke GmbH", "Lebensmittel"}, {"Nordwald Holzhandel GmbH", "Großhandel"},
            {"Seehafen Logistik Bremen GmbH", "Logistik"}, {"Kupferberg Metallhandel AG", "Metallhandel"},
            {"Sonnenfeld Agrar eG", "Agrarhandel"}, {"Morgentau Kosmetik GmbH", "Chemie/Pharma"},
            {"Talwerk Maschinen GmbH", "Maschinenbau"}, {"Lichtmess Elektronik GmbH", "Elektrotechnik"},
            {"Brückenkopf Bau AG", "Bau"}, {"Ostwind Finanzberatung GmbH", "Beratung"},
            {"Silberstreif Medien GmbH", "Medien"}, {"Kranichfeld Möbelwerke GmbH", "Möbel"}};

    public record Step(Data data, List<Event> events) {}

    private StatementAnalyticsSimulation() {
    }

    private static double round(double v) {
        return Math.round(v / 10_000.0) * 10_000.0;
    }

    /** Plausible balance sheet within the validation rules of the analysis. */
    static BalanceSheet balance(double totalAssets, double equityRatio, RandomGenerator r) {
        double ta = round(totalAssets);
        double equity = round(ta * equityRatio);
        double currentAssets = round(ta * (0.3 + r.nextDouble() * 0.35));
        double currentLiab = Math.min(round((ta - equity) * (0.3 + r.nextDouble() * 0.5)), ta - equity);
        double ebit = round(ta * (-0.02 + r.nextDouble() * 0.17));
        double interest = round(ta * (0.005 + r.nextDouble() * 0.025));
        return new BalanceSheet(equity, ta, ebit, interest, currentAssets, Math.max(0, currentLiab));
    }

    public static Step step(Data d, long tick, RandomGenerator r) {
        List<StatementInput> list = new ArrayList<>(d.statements());
        List<Event> events = new ArrayList<>();
        if (r.nextDouble() < 0.35) {
            String[] pick = NEW_COMPANIES[r.nextInt(NEW_COMPANIES.length)];
            if (list.stream().noneMatch(c -> c.company().equals(pick[0]))) {
                if (list.stream().filter(c -> !c.seed()).count() >= MAX_SIMULATED) {
                    list.remove(list.stream().filter(c -> !c.seed()).findFirst().orElseThrow());
                }
                BalanceSheet b = balance(2_000_000 + r.nextDouble() * 50_000_000, 0.04 + r.nextDouble() * 0.45, r);
                StatementInput st = new StatementInput(pick[0], pick[1], 2025, b, 3 + r.nextInt(10), false);
                list.add(st);
                var a = StatementAnalyticsService.evaluate(b);
                events.add(Event.info("STATEMENT", "Jahresabschluss " + st.fiscalYear() + " per PDF importiert und analysiert: "
                        + st.company() + " – Rating " + a.rating() + " in " + st.processingMinutes() + " Min."));
            }
        } else if (r.nextDouble() < 0.6) {
            List<Integer> due = new ArrayList<>();
            for (int k = 0; k < list.size(); k++) {
                if (list.get(k).fiscalYear() < LATEST_FISCAL_YEAR) {
                    due.add(k);
                }
            }
            if (due.isEmpty()) {
                // No following year due: a simulated mandate ends, the company can be imported again later
                List<StatementInput> simulated = list.stream().filter(x -> !x.seed()).toList();
                if (!simulated.isEmpty()) {
                    StatementInput gone = simulated.get(r.nextInt(simulated.size()));
                    list.remove(gone);
                    events.add(Event.info("MANDATE_ENDED", "Mandat beendet: " + gone.company() + " – Jahresabschlüsse archiviert"));
                }
                return new Step(new Data(List.copyOf(list)), events);
            }
            int i = due.get(r.nextInt(due.size()));
            StatementInput c = list.get(i);
            double ratio = Math.max(0.02, Math.min(0.6, c.balance().equity() / c.balance().totalAssets() + (r.nextDouble() - 0.5) * 0.1));
            BalanceSheet b = balance(c.balance().totalAssets() * (0.92 + r.nextDouble() * 0.2), ratio, r);
            StatementInput next = new StatementInput(c.company(), c.industry(), c.fiscalYear() + 1, b, 3 + r.nextInt(10), c.seed());
            list.set(i, next);
            String before = StatementAnalyticsService.evaluate(c.balance()).rating();
            String after = StatementAnalyticsService.evaluate(b).rating();
            String title = "Folgejahr " + next.fiscalYear() + " analysiert: " + c.company()
                    + (before.equals(after) ? " – Rating " + after + " bestätigt" : " – Rating " + before + " → " + after);
            events.add(after.compareTo(before) > 0 ? Event.warn("FOLLOW_UP", title) : Event.info("FOLLOW_UP", title));
        }
        return new Step(new Data(List.copyOf(list)), events);
    }
}
