package io.riskplatform.products.defaultscoring;

import java.util.List;

/**
 * Data set of Default Risk AI (ADR-0006): payment experiences per company and week (the latest twelve weeks). The prediction is
 * derived from it with the model in {@link DefaultScoringService}. In memory in the monolith, in "CloudHosting_default-scoring-db" in the
 * product container.
 */
public interface DefaultScoringStore {

    /** Payment experience of one week; week = running calendar week (35 = CW 35/2026, 53 = CW 1/2027 ...). */
    record WeekInput(String company, int week, double daysPastDue, int cancellations, double lateRatio, boolean seed) {}

    record Data(List<String> companies, List<WeekInput> weeks) {}

    Data load();
}
