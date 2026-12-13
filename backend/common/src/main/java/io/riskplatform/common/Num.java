package io.riskplatform.common;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.List;

/** Rounding rules of the API: monetary amounts to 2, ratios (0..1) to 4 decimal places. */
public final class Num {

    private Num() {}

    public static double round(double value, int scale) {
        if (!Double.isFinite(value)) {
            return value;
        }
        return BigDecimal.valueOf(value).setScale(scale, RoundingMode.HALF_UP).doubleValue();
    }

    /** Monetary amounts and metrics with two decimal places. */
    public static double round2(double value) {
        return round(value, 2);
    }

    /** Ratios 0..1, log-odds, similarities. */
    public static double round4(double value) {
        return round(value, 4);
    }

    /** Like {@link #round2(double)}, but passes {@code null} (undefined metric) through. */
    public static Double round2OrNull(Double value) {
        return value == null ? null : round2(value);
    }

    /** Median of a non-empty list. */
    public static double median(List<Double> values) {
        if (values.isEmpty()) {
            throw new IllegalStateException("Median einer leeren Liste");
        }
        double[] sorted = values.stream().mapToDouble(Double::doubleValue).sorted().toArray();
        int mid = sorted.length / 2;
        return sorted.length % 2 == 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2.0;
    }
}
