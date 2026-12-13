package io.riskplatform.products.poscredit;

import io.riskplatform.common.De;
import io.riskplatform.common.db.ActivityLog.Event;
import io.riskplatform.products.poscredit.PosCreditStore.Data;
import io.riskplatform.products.poscredit.PosCreditStore.PosRequest;
import io.riskplatform.products.poscredit.PosCreditStore.SiteInput;

import java.util.ArrayList;
import java.util.List;
import java.util.random.RandomGenerator;

/**
 * Simulation of Core POS Credit (ADR-0006) as a pure function. 1 tick = 10 minutes of the business day (7 am to
 * 5 pm): tills send requests at the goods counter (checked by the business rule), customers pay open items, and after
 * 5 pm a new business day begins - the day's usage turns into open items, payments release limit.
 */
public final class PosCreditSimulation {

    /** Ticks per business day: 11 hours of 6 ticks each. */
    public static final int TICKS_PER_DAY = 66;

    public record Step(Data data, List<Event> events) {}

    private PosCreditSimulation() {
    }

    static int hourOf(long tick) {
        return PosCreditService.FIRST_HOUR + (int) ((tick % TICKS_PER_DAY) / 6);
    }

    public static Step step(Data d, long tick, RandomGenerator r) {
        List<Event> events = new ArrayList<>();
        Data current = d;
        if (tick % TICKS_PER_DAY == 0) {
            current = newDay(d, r, events);
        }
        List<PosRequest> requests = new ArrayList<>(current.requests());
        var sites = PosCreditService.buildSites(current).sites();
        int n = 1 + r.nextInt(3);
        for (int i = 0; i < n; i++) {
            var site = sites.get(r.nextInt(sites.size()));
            double amount = Math.round((40 + Math.pow(r.nextDouble(), 3) * 3_500) / 5.0) * 5.0;
            boolean approved = PosCreditService.approve(amount, site.limit(), site.used());
            requests.add(new PosRequest(hourOf(tick), site.site(), amount, approved, 40 + r.nextInt(90)));
            current = new Data(current.sites(), List.copyOf(requests));
            sites = PosCreditService.buildSites(current).sites();
            if (!approved) {
                events.add(Event.warn("POS_DECLINED", "Warenausgabe abgelehnt: " + site.site() + ", Warenkorb "
                        + De.eur(amount) + " übersteigt das freie Limit"));
            } else if (amount >= 1_000) {
                events.add(Event.info("POS_APPROVED", "Warenausgabe freigegeben: " + site.site() + ", " + De.eur(amount)));
            }
        }
        if (r.nextDouble() < 0.08) {
            List<SiteInput> list = new ArrayList<>(current.sites());
            int i = r.nextInt(list.size());
            SiteInput s = list.get(i);
            double paid = Math.round(s.openingUsed() * (0.3 + r.nextDouble() * 0.5));
            if (paid > 0) {
                list.set(i, new SiteInput(s.site(), s.customer(), s.limit(), s.openingUsed() - paid, s.seed()));
                current = new Data(List.copyOf(list), current.requests());
                events.add(Event.info("PAYMENT", "Zahlungseingang " + s.customer() + ": " + De.eur(paid)
                        + " – Limit der " + s.site() + " teilweise frei"));
            }
        }
        return new Step(current, events);
    }

    /** New business day: usage becomes open items, customers pay part of them; requests start from zero. */
    private static Data newDay(Data d, RandomGenerator r, List<Event> events) {
        var built = PosCreditService.buildSites(d).sites();
        List<SiteInput> next = new ArrayList<>();
        for (int i = 0; i < d.sites().size(); i++) {
            SiteInput s = d.sites().get(i);
            double used = built.get(i).used();
            double paid = used * (0.35 + r.nextDouble() * 0.4);
            next.add(new SiteInput(s.site(), s.customer(), s.limit(), Math.round(used - paid), s.seed()));
        }
        events.add(Event.info("NEW_DAY", "Neuer Geschäftstag: Zahlungseingänge gebucht, Baustellenlimite fortgeschrieben"));
        return new Data(List.copyOf(next), List.of());
    }
}
