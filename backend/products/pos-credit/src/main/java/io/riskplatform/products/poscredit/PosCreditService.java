package io.riskplatform.products.poscredit;

import io.riskplatform.common.NotFoundException;
import io.riskplatform.common.Num;
import io.riskplatform.common.Params;
import io.riskplatform.products.poscredit.PosCreditDtos.Check;
import io.riskplatform.products.poscredit.PosCreditDtos.HourlyRequests;
import io.riskplatform.products.poscredit.PosCreditDtos.Kpis;
import io.riskplatform.products.poscredit.PosCreditDtos.PosDecision;
import io.riskplatform.products.poscredit.PosCreditDtos.Site;
import io.riskplatform.products.poscredit.PosCreditDtos.Sites;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Locale;

/**
 * Core POS Credit - POS credit check against the construction site limit
 * (ported from {@code products/pos-credit/pos_check.py}).
 * <p>
 * Rule: a basket is approved if it does not exceed the available site limit (limit - used).
 * The demo data is produced by running a fixed business day with 115 requests through this rule in order;
 * approved purchases consume the limit.
 */
@Service
public class PosCreditService {

    public static final String APPROVED = "freigegeben";
    public static final String DECLINED = "abgelehnt (Limit überschritten)";
    public static final double NEAR_LIMIT = 0.80;
    public static final double MAX_AMOUNT = 1_000_000;
    public static final int FIRST_HOUR = 7;

    /** Last hour of the business day (5 pm). */
    public static final int LAST_HOUR = 17;

    private final PosCreditStore store;

    /** With the seed data in memory (unit tests). */
    public PosCreditService() {
        this(new InMemoryPosCreditStore());
    }

    /** Data set from the process's store: in memory in the monolith, from PostgreSQL in the product container (ADR-0006). */
    @Autowired
    public PosCreditService(PosCreditStore store) {
        this.store = store;
    }

    /** Business rule: approved if the basket does not exceed the available limit. */
    public static boolean approve(double amount, double limit, double used) {
        return amount <= limit - used;
    }

    /** Read model built from the data set: used = open items at the start of the day + purchases approved during the day. */
    public static Sites buildSites(PosCreditStore.Data data) {
        Map<String, Double> used = new LinkedHashMap<>();
        data.sites().forEach(s -> used.put(s.site(), s.openingUsed()));
        int approvedTotal = 0;
        long responseMsTotal = 0;
        for (PosCreditStore.PosRequest r : data.requests()) {
            if (r.approved()) {
                used.merge(r.site(), r.amount(), Double::sum);
                approvedTotal++;
            }
            responseMsTotal += r.responseMs();
        }
        List<HourlyRequests> hourly = new ArrayList<>();
        for (int h = FIRST_HOUR; h <= LAST_HOUR; h++) {
            final int hour = h;
            int approved = (int) data.requests().stream().filter(r -> r.hour() == hour && r.approved()).count();
            int declined = (int) data.requests().stream().filter(r -> r.hour() == hour && !r.approved()).count();
            hourly.add(new HourlyRequests(hour, approved, declined));
        }
        List<Site> list = new ArrayList<>();
        int nearLimit = 0;
        for (PosCreditStore.SiteInput in : data.sites()) {
            double u = used.get(in.site());
            double utilization = u / in.limit();
            if (utilization >= NEAR_LIMIT) {
                nearLimit++;
            }
            list.add(new Site(in.site(), in.customer(), in.limit(), Num.round2(u), Num.round2(in.limit() - u),
                    Num.round4(utilization)));
        }
        int n = data.requests().size();
        Kpis kpis = new Kpis(n, n == 0 ? 0.0 : Num.round4((double) approvedTotal / n),
                n == 0 ? 0.0 : Num.round(responseMsTotal / (double) n, 1), nearLimit);
        return new Sites(kpis, List.copyOf(list), List.copyOf(hourly));
    }

    public Sites sites() {
        return buildSites(store.load());
    }

    /** Check at the goods counter against the current state of the construction site. */
    public Check check(String siteName, double amount) {
        String name = Params.text("site", siteName);
        Params.positive("amount", amount, MAX_AMOUNT);
        Site site = sites().sites().stream()
                .filter(s -> s.site().toLowerCase(Locale.ROOT).equals(name.toLowerCase(Locale.ROOT)))
                .findFirst()
                .orElseThrow(() -> new NotFoundException("Baustelle „" + name + "“ ist nicht bekannt."));
        boolean approved = approve(amount, site.limit(), site.used());
        double remaining = approved ? site.available() - amount : site.available();
        return new Check(site.site(), site.customer(), Num.round2(amount), site.limit(), site.used(),
                site.available(), approved, approved ? APPROVED : DECLINED, Num.round2(remaining));
    }

    /** Existing endpoint: two sample requests against the state of the day. */
    public List<PosDecision> pos() {
        return List.of(posDecision("Baustelle Nord", 4_500), posDecision("Baustelle Süd", 12_000));
    }

    private PosDecision posDecision(String site, double amount) {
        Check c = check(site, amount);
        return new PosDecision(c.site(), c.amount(), c.limit(), c.result());
    }
}
