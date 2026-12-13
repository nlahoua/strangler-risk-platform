package io.riskplatform.products.suretybonds;

import io.riskplatform.common.De;
import io.riskplatform.common.NotFoundException;
import io.riskplatform.common.Num;
import io.riskplatform.common.Params;
import io.riskplatform.products.suretybonds.SuretyBondsDtos.Facility;
import io.riskplatform.products.suretybonds.SuretyBondsDtos.Issue;
import io.riskplatform.products.suretybonds.SuretyBondsDtos.Kpis;
import io.riskplatform.products.suretybonds.SuretyBondsDtos.Maturity;
import io.riskplatform.products.suretybonds.SuretyBondsDtos.Portfolio;
import io.riskplatform.products.suretybonds.SuretyBondsDtos.StageSummary;
import io.riskplatform.products.suretybonds.SuretyBondsDtos.Step;
import io.riskplatform.products.suretybonds.SuretyBondsDtos.Surety;
import io.riskplatform.products.suretybonds.SuretyBondsDtos.SuretyItem;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.time.YearMonth;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Core Surety Bonds - surety bond lifecycle (ported from {@code products/surety-bonds/surety_lifecycle.py}).
 * <p>
 * Rule: a surety bond is only issued if it fits into the principal's free surety facility
 * (used + amount ≤ facility); issued policies and certificates count as used. Bond fee =
 * amount × rate p.a. × term / 12.
 */
@Service
public class SuretyBondsService {

    public static final String ANTRAG = "Antrag";
    public static final String PRUEFUNG = "Prüfung";
    public static final String POLICIERUNG = "Policierung";
    public static final String URKUNDE = "Urkunde";
    public static final List<String> STAGES = List.of(ANTRAG, PRUEFUNG, POLICIERUNG, URKUNDE);
    public static final String ISSUED = "Urkunde ausgestellt";
    public static final String REJECTED = "abgelehnt (Avalrahmen überschritten)";
    public static final List<String> QUARTERS = List.of("Q1 2027", "Q2 2027", "Q3 2027", "Q4 2027",
            "Q1 2028", "Q2 2028", "Q3 2028", "Q4 2028");
    public static final double MAX_AMOUNT = 50_000_000;

    private final SuretyBondsStore store;

    /** With the seed data in memory (unit tests). */
    public SuretyBondsService() {
        this(new InMemorySuretyBondsStore());
    }

    /** Data set from the process's store: in memory in the monolith, from PostgreSQL in the product container (ADR-0006). */
    @Autowired
    public SuretyBondsService(SuretyBondsStore store) {
        this.store = store;
    }

    /** Next free surety bond number, e.g. "S-1023" (issuing through the API does not change the data set). */
    static String nextId(SuretyBondsStore.Data data) {
        int max = data.sureties().stream().mapToInt(x -> Integer.parseInt(x.id().substring(2))).max().orElse(1000);
        return "S-" + (max + 1);
    }

    /** Uses up the surety facility: bonds with an issued policy or certificate. */
    static boolean usesFacility(String stage) {
        return POLICIERUNG.equals(stage) || URKUNDE.equals(stage);
    }

    static String status(String stage) {
        return switch (stage) {
            case ANTRAG -> "beantragt";
            case PRUEFUNG -> "in Prüfung";
            case POLICIERUNG -> "policiert";
            default -> ISSUED;
        };
    }

    static String document(String id) {
        return "urkunde-" + id + ".pdf (digital signiert)";
    }

    /** Maturity quarter from start (YYYY-MM) and term, e.g. "2025-03" + 24 → "Q1 2027". */
    static String maturityQuarter(String start, int termMonths) {
        YearMonth end = YearMonth.parse(start).plusMonths(termMonths);
        return "Q" + ((end.getMonthValue() - 1) / 3 + 1) + " " + end.getYear();
    }

    /** Bond fee for the term. */
    static double fee(double amount, double feeRatePct, int termMonths) {
        return Num.round2(amount * feeRatePct / 100.0 * termMonths / 12.0);
    }

    /** Read model built from the data set; public for simulation and tests. */
    public static Portfolio buildPortfolio(SuretyBondsStore.Data data) {
        List<SuretyItem> items = data.sureties().stream().map(s -> new SuretyItem(s.id(), s.principal(), s.type(),
                s.amount(), s.termMonths(), s.stage(), status(s.stage()),
                URKUNDE.equals(s.stage()) ? document(s.id()) : null, s.start(),
                maturityQuarter(s.start(), s.termMonths()), s.leadTimeMinutes())).toList();

        List<StageSummary> stages = STAGES.stream().map(stage -> new StageSummary(stage,
                (int) items.stream().filter(i -> i.stage().equals(stage)).count(),
                Num.round2(items.stream().filter(i -> i.stage().equals(stage)).mapToDouble(SuretyItem::amount).sum())))
                .toList();

        List<Facility> facilities = new ArrayList<>();
        double facilityTotal = 0;
        double usedTotal = 0;
        for (SuretyBondsStore.PrincipalInput p : data.principals()) {
            double used = items.stream()
                    .filter(i -> i.principal().equals(p.principal()) && usesFacility(i.stage()))
                    .mapToDouble(SuretyItem::amount).sum();
            facilities.add(new Facility(p.principal(), p.facility(), Num.round2(used), Num.round2(p.facility() - used),
                    Num.round4(used / p.facility()), p.feeRate()));
            facilityTotal += p.facility();
            usedTotal += used;
        }

        List<SuretyItem> issued = items.stream().filter(i -> URKUNDE.equals(i.stage())).toList();
        List<Maturity> maturities = QUARTERS.stream().map(q -> new Maturity(q, Num.round2(issued.stream()
                .filter(i -> i.maturityQuarter().equals(q)).mapToDouble(SuretyItem::amount).sum()))).toList();

        double volume = issued.stream().mapToDouble(SuretyItem::amount).sum();
        double avgMinutes = issued.stream().mapToInt(SuretyItem::leadTimeMinutes).average().orElse(0);
        Kpis kpis = new Kpis(issued.size(), Num.round2(volume), Num.round4(usedTotal / facilityTotal),
                Num.round(avgMinutes, 1));
        return new Portfolio(kpis, items, stages, List.copyOf(facilities), maturities);
    }

    public Portfolio portfolio() {
        return buildPortfolio(store.load());
    }

    /** Issue a surety bond: application → check of the surety facility → policy issuance → digital certificate. */
    public Issue issue(String principalName, double amount, int termMonths) {
        String name = Params.text("principal", principalName);
        Params.positive("amount", amount, MAX_AMOUNT);
        Params.range("termMonths", termMonths, 1, 120);
        SuretyBondsStore.Data data = store.load();
        String nextId = nextId(data);
        Facility f = buildPortfolio(data).facilities().stream()
                .filter(x -> x.principal().toLowerCase(Locale.ROOT).equals(name.toLowerCase(Locale.ROOT)))
                .findFirst()
                .orElseThrow(() -> new NotFoundException("Auftraggeber „" + name + "“ ist nicht bekannt."));

        boolean within = f.used() + amount <= f.facility();
        double fee = within ? fee(amount, f.feeRate(), termMonths) : 0.0;
        String document = within ? document(nextId) : null;

        List<Step> steps = List.of(
                new Step(ANTRAG, "Antrag erfasst: " + De.eur(amount) + " für " + termMonths + " Monate", true),
                new Step(PRUEFUNG, "Avalrahmen " + De.eur(f.facility()) + ", belegt " + De.eur(f.used())
                        + ", frei " + De.eur(f.free()) + " → " + (within ? "ausreichend" : "nicht ausreichend"), within),
                new Step(POLICIERUNG, within
                        ? "policiert, Avalprovision " + De.eur(fee) + " (" + De.num(f.feeRate(), 1) + " % p. a.)"
                        : "nicht durchgeführt (Avalrahmen überschritten)", within),
                new Step(URKUNDE, within ? document : "keine Urkunde ausgestellt", within)
        );
        return new Issue(nextId, f.principal(), Num.round2(amount), termMonths, within ? ISSUED : REJECTED,
                document, within, fee, f.feeRate(), f.facility(), f.used(), f.free(), steps);
    }

    /** Existing endpoint: all surety bonds in the old format. */
    public List<Surety> sureties() {
        return portfolio().sureties().stream()
                .map(s -> new Surety(s.id(), s.principal(), s.amount(), s.termMonths(), s.status(), s.document()))
                .toList();
    }
}
