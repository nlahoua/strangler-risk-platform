package io.riskplatform.products.defaultscoring;

import io.riskplatform.common.De;
import io.riskplatform.common.db.ActivityLog.Event;
import io.riskplatform.products.defaultscoring.DefaultScoringStore.Data;
import io.riskplatform.products.defaultscoring.DefaultScoringStore.WeekInput;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.random.RandomGenerator;

/**
 * Simulation of Default Risk AI (ADR-0006) as a pure function. Every {@value #TICKS_PER_WEEK} ticks one week passes: each company
 * gets a new payment experience (fluctuating around its normal level, occasionally a marked deterioration that fades
 * away afterwards), the prediction is recomputed, and a change of risk band raises an early warning. The latest twelve
 * weeks are kept per company.
 * <p>
 * The normal level is the state at the end of the seed data (CW 46), not the start of the sliding window: otherwise the
 * anchor would drift along, deteriorations would add up, and after a few hundred weeks every company would be at 100%.
 */
public final class DefaultScoringSimulation {

    public static final int TICKS_PER_WEEK = 6;

    public record Step(Data data, List<Event> events) {}

    private DefaultScoringSimulation() {
    }

    /** Normal level of a company {days past due, cancellations, late share}: state at the end of the seed data. */
    static double[] normalLevel(String company, WeekInput fallback) {
        return DefaultScoringStartbestand.SERIES.stream().filter(s -> s.company().equals(company)).map(DefaultScoringStartbestand.Series::end)
                .findFirst().orElseGet(() -> new double[] {fallback.daysPastDue(), fallback.cancellations(), fallback.lateRatio()});
    }

    private static String bandLabel(String band) {
        return switch (band) {
            case DefaultScoringService.HIGH -> "hoch";
            case DefaultScoringService.ELEVATED -> "erhöht";
            default -> "niedrig";
        };
    }

    public static Step step(Data d, long tick, RandomGenerator r) {
        if (tick % TICKS_PER_WEEK != 0) {
            return new Step(d, List.of());
        }
        List<WeekInput> weeks = new ArrayList<>(d.weeks());
        List<Event> events = new ArrayList<>();
        int week = 1 + weeks.stream().mapToInt(WeekInput::week).max().orElse(DefaultScoringService.FIRST_WEEK - 1);
        // Occasionally a company deteriorates markedly (e.g. payment stoppage)
        String shocked = r.nextDouble() < 0.15 ? d.companies().get(r.nextInt(d.companies().size())) : null;
        for (String company : d.companies()) {
            List<WeekInput> own = weeks.stream().filter(w -> w.company().equals(company))
                    .sorted(Comparator.comparingInt(WeekInput::week)).toList();
            WeekInput last = own.get(own.size() - 1);
            double[] base = normalLevel(company, own.get(0));
            // Back towards the company's normal level, with fluctuation - this is how deteriorations fade away again
            double days = last.daysPastDue() + 0.2 * (base[0] - last.daysPastDue()) + (r.nextDouble() - 0.5) * 4;
            double late = last.lateRatio() + 0.2 * (base[2] - last.lateRatio()) + (r.nextDouble() - 0.5) * 0.06;
            int cancellations = last.cancellations();
            if (r.nextDouble() < 0.25) {
                cancellations += Integer.signum((int) Math.round(base[1]) - cancellations);
            } else if (r.nextDouble() < 0.1) {
                cancellations += r.nextBoolean() ? 1 : -1;
            }
            if (company.equals(shocked)) {
                days += 12 + r.nextDouble() * 10;
                late += 0.12;
                cancellations += 1;
            }
            WeekInput next = new WeekInput(company, week, Math.round(Math.max(0, Math.min(120, days)) * 10) / 10.0,
                    Math.max(0, Math.min(15, cancellations)), Math.round(Math.max(0, Math.min(1, late)) * 100) / 100.0, false);
            var before = DefaultScoringService.score(last.daysPastDue(), last.cancellations(), last.lateRatio());
            var after = DefaultScoringService.score(next.daysPastDue(), next.cancellations(), next.lateRatio());
            weeks.add(next);
            if (!before.band().equals(after.band())) {
                String title = "Frühwarnung " + DefaultScoringService.weekLabel(week) + ": " + company + " – Risikoband "
                        + bandLabel(before.band()) + " → " + bandLabel(after.band()) + " (" + De.pct(before.defaultProbability())
                        + " → " + De.pct(after.defaultProbability()) + ")";
                boolean worse = List.of(DefaultScoringService.LOW, DefaultScoringService.ELEVATED, DefaultScoringService.HIGH).indexOf(after.band())
                        > List.of(DefaultScoringService.LOW, DefaultScoringService.ELEVATED, DefaultScoringService.HIGH).indexOf(before.band());
                events.add(worse ? (DefaultScoringService.HIGH.equals(after.band()) ? Event.crit("EARLY_WARNING", title) : Event.warn("EARLY_WARNING", title))
                        : Event.info("BAND_IMPROVED", title));
            }
        }
        // Retention: the latest twelve weeks per company
        weeks.removeIf(w -> w.week() <= week - DefaultScoringService.WEEKS);
        events.add(0, Event.info("WEEKLY_RUN", "Wochenlauf " + DefaultScoringService.weekLabel(week) + ": " + d.companies().size()
                + " Prognosen mit Modell " + DefaultScoringService.MODEL_VERSION + " aktualisiert"));
        return new Step(new Data(d.companies(), List.copyOf(weeks)), events);
    }
}
