package io.riskplatform.products.suretybonds;

import java.util.List;

/**
 * JSON structures of the API {@code /api/surety-bonds}. Amounts in €, ratios 0..1.
 * Exception: {@code feeRate} is a percentage p.a. (1.5 = 1.5% p.a.).
 * Lifecycle stages: "Antrag" → "Prüfung" → "Policierung" → "Urkunde" (application, review, issuance, certificate).
 */
public final class SuretyBondsDtos {

    private SuretyBondsDtos() {}

    /** Existing endpoint {@code GET /sureties}; {@code document} is {@code null} as long as no certificate exists. */
    public record Surety(String id, String principal, double amount, int termMonths, String status, String document) {}

    /** {@code GET /portfolio}: surety bond portfolio, lifecycle, surety facilities and maturities. */
    public record Portfolio(Kpis kpis, List<SuretyItem> sureties, List<StageSummary> stages,
                            List<Facility> facilities, List<Maturity> maturities) {}

    /**
     * @param active              active surety bonds (stage "Urkunde")
     * @param volume              bond volume of the active surety bonds in €
     * @param facilityUtilization utilization of all surety facilities 0..1 (used by "Policierung" and "Urkunde")
     * @param avgMinutesDigital   mean digital lead time from application to certificate in minutes
     */
    public record Kpis(int active, double volume, double facilityUtilization, double avgMinutesDigital) {}

    /**
     * @param type            "Vertragserfüllung", "Gewährleistung" or "Anzahlung" (performance, warranty, advance payment)
     * @param stage           "Antrag", "Prüfung", "Policierung" or "Urkunde"
     * @param status          German status: "beantragt", "in Prüfung", "policiert", "Urkunde ausgestellt"
     * @param document        digital certificate, only in stage "Urkunde", otherwise {@code null}
     * @param start           (planned) start, format YYYY-MM
     * @param maturityQuarter maturity as a quarter, e.g. "Q4 2027"
     * @param leadTimeMinutes digital lead time in minutes, only in stage "Urkunde", otherwise {@code null}
     */
    public record SuretyItem(String id, String principal, String type, double amount, int termMonths,
                             String stage, String status, String document, String start,
                             String maturityQuarter, Integer leadTimeMinutes) {}

    /** Count and volume per lifecycle stage. */
    public record StageSummary(String stage, int count, double amount) {}

    /**
     * @param facility    surety facility in €
     * @param used        used (stages "Policierung" and "Urkunde") in €
     * @param free        free = facility - used, in €
     * @param utilization used / facility
     * @param feeRate     agreed bond fee in percent p.a.
     */
    public record Facility(String principal, double facility, double used, double free, double utilization,
                           double feeRate) {}

    /** Volume of the active surety bonds maturing in the quarter ("Q1 2027" ... "Q4 2028"). */
    public record Maturity(String quarter, double amount) {}

    /**
     * {@code GET /issue}: issue a surety bond (simulation, does not change the data set).
     *
     * @param status         "Urkunde ausgestellt" (certificate issued) or "abgelehnt (Avalrahmen überschritten)" (rejected)
     * @param document       digital certificate, or {@code null} if rejected
     * @param withinFacility used + amount ≤ surety facility
     * @param fee            bond fee for the term in € (0 if rejected)
     * @param feeRate        bond fee in percent p.a.
     * @param usedBefore     used surety facility before issuance in €
     * @param freeBefore     free surety facility before issuance in €
     * @param steps          lifecycle steps with their result
     */
    public record Issue(String id, String principal, double amount, int termMonths, String status,
                        String document, boolean withinFacility, double fee, double feeRate, double facility,
                        double usedBefore, double freeBefore, List<Step> steps) {}

    /** @param step "Antrag", "Prüfung", "Policierung" or "Urkunde"; ok = step succeeded */
    public record Step(String step, String detail, boolean ok) {}
}
