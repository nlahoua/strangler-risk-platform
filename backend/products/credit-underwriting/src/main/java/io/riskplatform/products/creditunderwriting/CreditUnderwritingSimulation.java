package io.riskplatform.products.creditunderwriting;

import io.riskplatform.common.De;
import io.riskplatform.common.db.ActivityLog.Event;
import io.riskplatform.products.creditunderwriting.CreditUnderwritingStore.Data;
import io.riskplatform.products.creditunderwriting.CreditUnderwritingStore.LimitApplication;

import java.util.ArrayList;
import java.util.List;
import java.util.random.RandomGenerator;

/**
 * Simulation of Core Credit Underwriting (ADR-0006) as a pure function: new limit applications (underwritten by the underwriting
 * logic), score changes of a buyer with re-underwriting, underwriter decisions for open manual applications.
 */
public final class CreditUnderwritingSimulation {

    public static final int MAX_SIMULATED = 36;
    static final String[] BUYERS = {"Auental Getränke GmbH", "Nordwald Holzhandel GmbH", "Seehafen Logistik Bremen GmbH",
            "Kupferberg Metallhandel AG", "Sonnenfeld Agrar eG", "Morgentau Kosmetik GmbH", "Talwerk Maschinen GmbH",
            "Lichtmess Elektronik GmbH", "Brückenkopf Bau AG", "Falkenried Handels AG", "Rheinbau Technik GmbH",
            "Kaufmann Hochbau AG"};

    public record Step(Data data, List<Event> events) {}

    private CreditUnderwritingSimulation() {
    }

    /** Buyer score of an application in the seed data (for simulated applications, the current score). */
    static int baseScore(LimitApplication a) {
        return CreditUnderwritingStartbestand.APPLICATIONS.stream().filter(b -> b.id().equals(a.id()))
                .mapToInt(LimitApplication::buyerScore).findFirst().orElse(a.buyerScore());
    }

    public static Step step(Data d, long tick, RandomGenerator r) {
        List<LimitApplication> list = new ArrayList<>(d.applications());
        List<Event> events = new ArrayList<>();
        double roll = r.nextDouble();
        if (roll < 0.55) {
            String buyer = BUYERS[r.nextInt(BUYERS.length)];
            double requested = Math.round((20_000 + Math.pow(r.nextDouble(), 2) * 700_000) / 5_000.0) * 5_000.0;
            int score = 30 + r.nextInt(68);
            int next = 1 + list.stream().mapToInt(a -> Integer.parseInt(a.id().substring(2))).max().orElse(2400);
            LimitApplication a = new LimitApplication("A-" + next, buyer, requested, score, null, false);
            if (list.stream().filter(x -> !x.seed()).count() >= MAX_SIMULATED) {
                list.remove(list.stream().filter(x -> !x.seed()).findFirst().orElseThrow());
            }
            list.add(a);
            var res = CreditUnderwritingService.evaluate(requested, score);
            String title = "Neuer Limitantrag: " + buyer + ", " + De.eur(requested) + " (Score " + score + ") – "
                    + (res.autoProcessed() ? "dunkel gezeichnet, " + De.eur(res.grantedLimit()) : "an den Underwriter");
            events.add(res.autoProcessed() ? Event.info("APPLICATION", title) : Event.warn("APPLICATION", title));
        } else if (roll < 0.8) {
            int i = r.nextInt(list.size());
            LimitApplication a = list.get(i);
            // Applications from the seed data stay forever: their score returns to its initial value instead of drifting to the
            // bounds 20 or 99 in a long run; simulated applications are replaced after a while anyway
            int pull = a.seed() ? (int) Math.round(0.3 * (baseScore(a) - a.buyerScore())) : 0;
            int delta = pull + (r.nextBoolean() ? 1 : -1) * (2 + r.nextInt(8));
            int score = Math.max(20, Math.min(99, a.buyerScore() + delta));
            if (score != a.buyerScore()) {
                list.set(i, new LimitApplication(a.id(), a.buyer(), a.requestedLimit(), score, null, a.seed()));
                var before = CreditUnderwritingService.evaluate(a.requestedLimit(), a.buyerScore());
                var after = CreditUnderwritingService.evaluate(a.requestedLimit(), score);
                String title = "Neuzeichnung nach Score-Änderung: " + a.buyer() + ", Score " + a.buyerScore() + " → " + score
                        + ", Limit " + De.eur(before.grantedLimit()) + " → " + De.eur(after.grantedLimit());
                events.add(after.grantedLimit() < before.grantedLimit() ? Event.warn("RESCORE", title) : Event.info("RESCORE", title));
            }
        } else {
            List<LimitApplication> open = list.stream().filter(a -> a.underwriterNote() == null
                    && !CreditUnderwritingService.evaluate(a.requestedLimit(), a.buyerScore()).autoProcessed()).toList();
            if (!open.isEmpty()) {
                LimitApplication a = open.get(0);
                boolean granted = a.buyerScore() >= 40 && r.nextDouble() < 0.7;
                String note = granted ? "Underwriter: gezeichnet nach Prüfung der Unterlagen" : "Underwriter: abgelehnt";
                list.set(list.indexOf(a), new LimitApplication(a.id(), a.buyer(), a.requestedLimit(), a.buyerScore(), note, a.seed()));
                events.add(Event.info("UNDERWRITER", "Underwriter-Entscheidung " + a.id() + " (" + a.buyer() + "): "
                        + (granted ? "gezeichnet" : "abgelehnt")));
            }
        }
        return new Step(new Data(List.copyOf(list)), events);
    }
}
