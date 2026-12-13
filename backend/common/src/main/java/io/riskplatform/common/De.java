package io.riskplatform.common;

import java.math.RoundingMode;
import java.text.NumberFormat;
import java.util.Locale;

/** German number formats for free-text API output (reasons, audit trails): "1.234,5", "460.000 €", "35 %". */
public final class De {

    private De() {}

    /** Number with a fixed number of decimal places, German separators. */
    public static String num(double value, int decimals) {
        NumberFormat f = NumberFormat.getNumberInstance(Locale.GERMANY);
        f.setGroupingUsed(true);
        f.setMinimumFractionDigits(decimals);
        f.setMaximumFractionDigits(decimals);
        f.setRoundingMode(RoundingMode.HALF_UP);
        return f.format(value);
    }

    /** Number without superfluous decimal places (at most 2): "10.000.000.000", "0,5", "1,25". */
    public static String plain(double value) {
        NumberFormat f = NumberFormat.getNumberInstance(Locale.GERMANY);
        f.setGroupingUsed(true);
        f.setMinimumFractionDigits(0);
        f.setMaximumFractionDigits(2);
        f.setRoundingMode(RoundingMode.HALF_UP);
        return f.format(value);
    }

    /** Amount in euros, whole amounts without cents: "460.000 €", "642.222,22 €". */
    public static String eur(double value) {
        boolean whole = Math.abs(value - Math.rint(value)) < 0.005;
        return num(value, whole ? 0 : 2) + " €";
    }

    /**
     * Ratio 0..1 as a percentage with at most two decimal places: "80 %", "21,43 %", "49,99 %"
     * (two places, so that a value just below a threshold does not appear as the threshold itself in the audit trail).
     */
    public static String pct(double ratio) {
        return plain(ratio * 100.0) + " %";
    }
}
