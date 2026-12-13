package io.riskplatform.products.defaultscoring;

import io.riskplatform.common.Num;
import io.riskplatform.products.defaultscoring.DefaultScoringDtos.Inputs;

import java.util.ArrayList;
import java.util.List;

import static io.riskplatform.products.defaultscoring.DefaultScoringService.FIRST_WEEK;
import static io.riskplatform.products.defaultscoring.DefaultScoringService.WEEKS;

/** Seed data of Default Risk AI - single source for the in-memory store and the database migration: twelve weeks (CW 35-46) per company. */
public final class DefaultScoringStartbestand {

    private DefaultScoringStartbestand() {
    }

    /** Companies with their payment history at the start (CW 35) and at the end (CW 46) of the observation period. */
    record Series(String company, double[] start, double[] end) {}

    static final List<Series> SERIES = List.of(
            new Series("Lindenhof Pharma GmbH", new double[] {2, 0, 0.03}, new double[] {2, 0, 0.03}),
            new Series("Musterbau GmbH", new double[] {4, 0, 0.06}, new double[] {4, 0, 0.06}),
            new Series("Elbtal Maschinenbau AG", new double[] {5, 1, 0.08}, new double[] {6, 1, 0.10}),
            new Series("Weserland Agrar eG", new double[] {17, 1, 0.24}, new double[] {18, 1, 0.25}),
            new Series("Kessler Kunststoffwerke GmbH", new double[] {25, 2, 0.35}, new double[] {10, 1, 0.15}),
            new Series("Brückner Elektrotechnik GmbH", new double[] {12, 1, 0.15}, new double[] {40, 4, 0.55}),
            new Series("Alpenblick Holzbau GmbH", new double[] {8, 0, 0.10}, new double[] {30, 2, 0.40}),
            new Series("Falkenried Handels AG", new double[] {55, 3, 0.50}, new double[] {62, 3, 0.55})
    );

    /** Fixed weekly fluctuation of the average days past due (deterministic, no random numbers). */
    private static final double[] WEEKLY_NOISE_DAYS = {0.0, 0.6, -0.4, 0.3, -0.2, 0.5, -0.5, 0.2, 0.4, -0.3, 0.1, 0.0};

    /** Inputs of week {@code i} (0..11): linear progression from start to end plus a fixed fluctuation. */
    static Inputs weekInputs(Series s, int i) {
        double t = i / (double) (WEEKS - 1);
        double days = Num.round(Math.max(0, s.start()[0] + (s.end()[0] - s.start()[0]) * t + WEEKLY_NOISE_DAYS[i]), 1);
        int cancellations = (int) Math.round(s.start()[1] + (s.end()[1] - s.start()[1]) * t);
        double late = Num.round2(s.start()[2] + (s.end()[2] - s.start()[2]) * t);
        return new Inputs(days, cancellations, late);
    }

    public static final List<String> COMPANIES = SERIES.stream().map(Series::company).toList();

    public static final List<DefaultScoringStore.WeekInput> WEEK_INPUTS = generate();

    private static List<DefaultScoringStore.WeekInput> generate() {
        List<DefaultScoringStore.WeekInput> out = new ArrayList<>();
        for (Series s : SERIES) {
            for (int i = 0; i < WEEKS; i++) {
                Inputs in = weekInputs(s, i);
                out.add(new DefaultScoringStore.WeekInput(s.company(), FIRST_WEEK + i, in.daysPastDue(), in.cancellations(), in.lateRatio(), true));
            }
        }
        return List.copyOf(out);
    }

    public static DefaultScoringStore.Data data() {
        return new DefaultScoringStore.Data(COMPANIES, WEEK_INPUTS);
    }
}
