package io.riskplatform.products.syndicatedesk;

import io.riskplatform.common.De;
import io.riskplatform.common.db.ActivityLog.Event;
import io.riskplatform.products.syndicatedesk.SyndicateDeskStore.CustomerInput;
import io.riskplatform.products.syndicatedesk.SyndicateDeskStore.Data;
import io.riskplatform.products.syndicatedesk.SyndicateDeskStore.InsurerInput;

import java.util.ArrayList;
import java.util.List;
import java.util.random.RandomGenerator;

/**
 * Simulation of Multi-Insurer Desk (ADR-0006) as a pure function: new or changed limit requirement of a customer (allocated via the
 * capped proportional allocation), capacity changes of an insurer with reallocation, a customer leaving. Coverage gaps
 * are logged as a warning. Simulated customers are capped.
 */
public final class SyndicateDeskSimulation {

    public static final int MAX_SIMULATED = 12;
    static final String[] NEW_CUSTOMERS = {"Auental Getränke GmbH", "Nordwald Holzhandel GmbH", "Seehafen Logistik Bremen GmbH",
            "Kupferberg Metallhandel AG", "Sonnenfeld Agrar eG", "Talwerk Maschinen GmbH", "Lichtmess Elektronik GmbH",
            "Brückenkopf Bau AG", "Kranichfeld Möbelwerke GmbH", "Weststrand Handelshaus AG"};

    public record Step(Data data, List<Event> events) {}

    private SyndicateDeskSimulation() {
    }

    /** Limit requirement of a customer in the seed data; simulated customers fluctuate around their current requirement (limited lifetime). */
    static double baseLimit(CustomerInput c) {
        return SyndicateDeskStartbestand.CUSTOMERS.stream().filter(b -> b.customer().equals(c.customer()))
                .mapToDouble(CustomerInput::requiredLimit).findFirst().orElse(c.requiredLimit());
    }

    public static Step step(Data d, long tick, RandomGenerator r) {
        List<CustomerInput> customers = new ArrayList<>(d.customers());
        List<InsurerInput> insurers = new ArrayList<>(d.insurers());
        List<Event> events = new ArrayList<>();
        double gapBefore = SyndicateDeskService.build(d).portfolio().kpis().requiredLimit() - SyndicateDeskService.build(d).portfolio().kpis().covered();
        double roll = r.nextDouble();
        if (roll < 0.3) {
            String name = NEW_CUSTOMERS[r.nextInt(NEW_CUSTOMERS.length)];
            if (customers.stream().noneMatch(c -> c.customer().equals(name))) {
                if (customers.stream().filter(c -> !c.seed()).count() >= MAX_SIMULATED) {
                    customers.remove(customers.stream().filter(c -> !c.seed()).findFirst().orElseThrow());
                }
                double limit = Math.round((150_000 + r.nextDouble() * 1_200_000) / 50_000.0) * 50_000.0;
                customers.add(new CustomerInput(name, limit, false));
                events.add(Event.info("NEW_DEMAND", "Neuer Kunde im Programm: " + name + ", Limitbedarf " + De.eur(limit)));
            }
        } else if (roll < 0.65) {
            int i = r.nextInt(customers.size());
            CustomerInput c = customers.get(i);
            // Fluctuation without a trend (factor 1 on average); customers from the seed data stay between 60% and 160% of their
            // initial requirement - otherwise their limit requirement would grow without bound in a long run
            double factor = 0.85 + r.nextDouble() * 0.3;
            double base = baseLimit(c);
            double limit = Math.max(100_000, Math.round(Math.max(base * 0.6, Math.min(base * 1.6, c.requiredLimit() * factor))
                    / 50_000.0) * 50_000.0);
            if (limit != c.requiredLimit()) {
                customers.set(i, new CustomerInput(c.customer(), limit, c.seed()));
                events.add(Event.info("CHANGED_DEMAND", "Limitbedarf geändert: " + c.customer() + ", " + De.eur(c.requiredLimit())
                        + " → " + De.eur(limit)));
            }
        } else if (roll < 0.8) {
            int i = r.nextInt(insurers.size());
            InsurerInput x = insurers.get(i);
            InsurerInput base = SyndicateDeskStartbestand.INSURERS.get(i);
            double capacity = Math.round(Math.max(base.capacity() * 0.6, Math.min(base.capacity() * 1.3,
                    x.capacity() * (0.9 + r.nextDouble() * 0.2))) / 100_000.0) * 100_000.0;
            if (capacity != x.capacity()) {
                insurers.set(i, new InsurerInput(x.insurer(), capacity, x.seed()));
                String title = (capacity < x.capacity() ? "Kapazität gesenkt: " : "Kapazität erhöht: ") + x.insurer() + ", "
                        + De.eur(x.capacity()) + " → " + De.eur(capacity) + " – Programm neu verteilt";
                events.add(capacity < x.capacity() ? Event.warn("CAPACITY", title) : Event.info("CAPACITY", title));
            }
        } else {
            List<CustomerInput> simulated = customers.stream().filter(c -> !c.seed()).toList();
            if (!simulated.isEmpty()) {
                CustomerInput leaving = simulated.get(r.nextInt(simulated.size()));
                customers.remove(leaving);
                events.add(Event.info("LEFT", "Kunde verlässt das Programm: " + leaving.customer()));
            }
        }
        Data out = new Data(List.copyOf(insurers), List.copyOf(customers));
        var k = SyndicateDeskService.build(out).portfolio().kpis();
        double gapAfter = k.requiredLimit() - k.covered();
        if (gapAfter > gapBefore + 0.5 && !events.isEmpty()) {
            events.add(Event.warn("COVERAGE_GAP", "Deckungslücke im Programm: " + De.eur(gapAfter) + " ungedeckt (Deckungsquote "
                    + De.pct(k.coverageRatio()) + ")"));
        }
        return new Step(out, events);
    }
}
