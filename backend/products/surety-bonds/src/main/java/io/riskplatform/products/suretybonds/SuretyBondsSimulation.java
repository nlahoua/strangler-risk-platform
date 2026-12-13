package io.riskplatform.products.suretybonds;

import io.riskplatform.common.De;
import io.riskplatform.common.db.ActivityLog.Event;
import io.riskplatform.products.suretybonds.SuretyBondsStore.Data;
import io.riskplatform.products.suretybonds.SuretyBondsStore.SuretyInput;

import java.time.YearMonth;
import java.util.ArrayList;
import java.util.List;
import java.util.random.RandomGenerator;

/**
 * Simulation of Core Surety Bonds (ADR-0006) as a pure function. 1 tick = 1 week: new applications, stage transitions
 * application → review → policy issuance → certificate (checked against the free surety facility, otherwise rejected),
 * release of issued surety bonds. The seed data is preserved; simulated surety bonds are capped.
 * <p>
 * Long run: applications arrive less often than the pipeline processes them (otherwise it backs up to the cap), a bond
 * from the seed data whose facility is insufficient does not block the following ones, and the calendar of new
 * applications runs in a rolling window of {@value #CALENDAR_MONTHS} months from November 2026.
 */
public final class SuretyBondsSimulation {

    public static final int MAX_SIMULATED = 44;
    /** Rolling window for the start of new applications - without a bound, maturities would land in the 23rd century within days. */
    public static final int CALENDAR_MONTHS = 24;
    public static final YearMonth CALENDAR_START = YearMonth.of(2026, 11);
    private static final String[] TYPES = {"Vertragserfüllung", "Gewährleistung", "Anzahlung"};

    public record Step(Data data, List<Event> events) {}

    private SuretyBondsSimulation() {
    }

    /** Does the surety bond fit into its principal's free surety facility? */
    private static boolean fits(SuretyInput s, List<SuretyBondsDtos.Facility> facilities) {
        return facilities.stream().filter(f -> f.principal().equals(s.principal())).findFirst()
                .map(f -> f.used() + s.amount() <= f.facility()).orElse(false);
    }

    public static Step step(Data d, long tick, RandomGenerator r) {
        List<SuretyInput> list = new ArrayList<>(d.sureties());
        List<Event> events = new ArrayList<>();
        String month = CALENDAR_START.plusMonths((tick / 4) % CALENDAR_MONTHS).toString();
        if (r.nextDouble() < 0.15) {
            var p = d.principals().get(r.nextInt(d.principals().size()));
            String type = TYPES[r.nextInt(TYPES.length)];
            double amount = Math.round((80_000 + r.nextDouble() * 900_000) / 10_000.0) * 10_000.0;
            int term = new int[]{12, 18, 24, 36, 60}[r.nextInt(5)];
            if (list.stream().filter(x -> !x.seed()).count() >= MAX_SIMULATED) {
                list.remove(list.stream().filter(x -> !x.seed()).findFirst().orElseThrow());
            }
            String id = SuretyBondsService.nextId(new Data(d.principals(), list));
            list.add(new SuretyInput(id, p.principal(), type, amount, term, SuretyBondsService.ANTRAG, month, null, false));
            events.add(Event.info("APPLICATION", "Neuer Bürgschaftsantrag " + id + ": " + p.principal() + ", " + type + ", "
                    + De.eur(amount) + " für " + term + " Monate"));
        }
        if (r.nextDouble() < 0.6) {
            var facilities = SuretyBondsService.buildPortfolio(new Data(d.principals(), list)).facilities();
            // Next surety bond in the pipeline; a seed bond without free surety facility waits without blocking the pipeline
            SuretyInput s = list.stream().filter(x -> !SuretyBondsService.URKUNDE.equals(x.stage()))
                    .filter(x -> !(x.seed() && SuretyBondsService.PRUEFUNG.equals(x.stage()) && !fits(x, facilities)))
                    .findFirst().orElse(null);
            if (s != null) {
                int i = list.indexOf(s);
                switch (s.stage()) {
                    case SuretyBondsService.ANTRAG -> {
                        list.set(i, withStage(s, SuretyBondsService.PRUEFUNG, null));
                        events.add(Event.info("STAGE", s.id() + " in Prüfung: Bonität und freier Avalrahmen"));
                    }
                    case SuretyBondsService.PRUEFUNG -> {
                        if (fits(s, facilities)) {
                            list.set(i, withStage(s, SuretyBondsService.POLICIERUNG, null));
                            events.add(Event.info("STAGE", s.id() + " policiert: Avalrahmen von " + s.principal() + " ausreichend"));
                        } else if (!s.seed()) {
                            list.remove(i);
                            events.add(Event.warn("REJECTED", s.id() + " abgelehnt: Avalrahmen von " + s.principal() + " überschritten"));
                        }
                    }
                    default -> {
                        list.set(i, withStage(s, SuretyBondsService.URKUNDE, 8 + r.nextInt(18)));
                        events.add(Event.info("ISSUED", "Digitale Urkunde ausgestellt: " + s.id() + " (" + s.principal() + ", "
                                + De.eur(s.amount()) + ")"));
                    }
                }
            }
        }
        if (r.nextDouble() < 0.15) {
            List<SuretyInput> released = list.stream().filter(x -> !x.seed() && SuretyBondsService.URKUNDE.equals(x.stage())).toList();
            if (!released.isEmpty()) {
                SuretyInput s = released.get(r.nextInt(released.size()));
                list.remove(s);
                events.add(Event.info("RELEASED", "Enthaftung: " + s.id() + " zurückgegeben – Avalrahmen von " + s.principal()
                        + " um " + De.eur(s.amount()) + " frei"));
            }
        }
        return new Step(new Data(d.principals(), List.copyOf(list)), events);
    }

    private static SuretyInput withStage(SuretyInput s, String stage, Integer leadTime) {
        return new SuretyInput(s.id(), s.principal(), s.type(), s.amount(), s.termMonths(), stage, s.start(), leadTime, s.seed());
    }
}
