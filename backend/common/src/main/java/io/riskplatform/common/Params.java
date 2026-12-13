package io.riskplatform.common;

import java.util.List;
import java.util.Locale;

/**
 * Validation of query parameters. Every violation throws a {@link ValidationException}
 * with a German message, which the {@link ApiExceptionHandler} returns as HTTP 400.
 */
public final class Params {

    /** Maximum length of free-text input. */
    public static final int MAX_TEXT_LENGTH = 80;

    private Params() {}

    /** Number in the closed interval [min, max]; NaN and +/-infinity are invalid. */
    public static double range(String name, double value, double min, double max) {
        if (!Double.isFinite(value) || value < min || value > max) {
            throw new ValidationException("Parameter „" + name + "“ muss zwischen "
                    + De.plain(min) + " und " + De.plain(max) + " liegen.");
        }
        return value;
    }

    /** Integer in the closed interval [min, max]. */
    public static int range(String name, int value, int min, int max) {
        if (value < min || value > max) {
            throw new ValidationException("Parameter „" + name + "“ muss zwischen "
                    + De.plain(min) + " und " + De.plain(max) + " liegen.");
        }
        return value;
    }

    /** Amount greater than 0 and at most max. */
    public static double positive(String name, double value, double max) {
        if (!Double.isFinite(value) || value <= 0 || value > max) {
            throw new ValidationException("Parameter „" + name + "“ muss größer als 0 und höchstens "
                    + De.plain(max) + " sein.");
        }
        return value;
    }

    /** Non-empty text with at most {@link #MAX_TEXT_LENGTH} characters; returns the trimmed value. */
    public static String text(String name, String value) {
        String v = value == null ? "" : value.strip();
        if (v.isEmpty()) {
            throw new ValidationException("Parameter „" + name + "“ darf nicht leer sein.");
        }
        if (v.length() > MAX_TEXT_LENGTH) {
            throw new ValidationException("Parameter „" + name + "“ darf höchstens "
                    + MAX_TEXT_LENGTH + " Zeichen lang sein.");
        }
        return v;
    }

    /** Text matching one of the allowed values (case-insensitive); returns the canonical spelling. */
    public static String oneOf(String name, String value, List<String> allowed) {
        String v = text(name, value);
        for (String a : allowed) {
            if (a.toLowerCase(Locale.ROOT).equals(v.toLowerCase(Locale.ROOT))) {
                return a;
            }
        }
        throw new ValidationException("Parameter „" + name + "“ muss einer der Werte "
                + String.join(", ", allowed) + " sein.");
    }

    /** Text that fully matches the regular expression. */
    public static String pattern(String name, String value, String regex, String hint) {
        String v = text(name, value);
        if (!v.matches(regex)) {
            throw new ValidationException("Parameter „" + name + "“ ist ungültig (" + hint + ").");
        }
        return v;
    }
}
