package io.riskplatform.products.integrationhub;

import io.riskplatform.common.De;
import io.riskplatform.common.db.ActivityLog.Event;
import io.riskplatform.products.integrationhub.IntegrationHubStore.AgencyRequest;
import io.riskplatform.products.integrationhub.IntegrationHubStore.ConnectorInput;
import io.riskplatform.products.integrationhub.IntegrationHubStore.Data;

import java.util.ArrayList;
import java.util.List;
import java.util.random.RandomGenerator;

/**
 * Simulation of Core Integration Hub (ADR-0006) as a pure function. 1 tick = 15 minutes of operation: throughput, error rate and
 * P95 latency of the connectors fluctuate around their initial values, occasionally a credit bureau has an incident
 * (status warning or critical) and recovers; new credit bureau requests run through the transformation
 * (IDoc → canonical model).
 */
public final class IntegrationHubSimulation {

    public static final int MAX_SIMULATED_REQUESTS = 30;
    static final String[] DEBTORS = {"Auental Getränke GmbH", "Nordwald Holzhandel GmbH", "Seehafen Logistik Bremen GmbH",
            "Kupferberg Metallhandel AG", "Sonnenfeld Agrar eG", "Talwerk Maschinen GmbH", "Lichtmess Elektronik GmbH",
            "Brückenkopf Bau AG", "Nordwind Logistik GmbH", "Musterbau GmbH", "Elbtal Maschinenbau AG", "Weserland Agrar eG"};

    public record Step(Data data, List<Event> events) {}

    private IntegrationHubSimulation() {
    }

    private static String statusLabel(String s) {
        return switch (s) {
            case IntegrationHubService.CRIT -> "kritisch";
            case IntegrationHubService.WARN -> "Warnung";
            default -> "stabil";
        };
    }

    public static Step step(Data d, long tick, RandomGenerator r) {
        List<Event> events = new ArrayList<>();
        List<ConnectorInput> connectors = new ArrayList<>();
        // Occasionally an incident hits a credit bureau
        String disrupted = null;
        if (r.nextDouble() < 0.06) {
            List<ConnectorInput> agencies = d.connectors().stream().filter(c -> "AUSKUNFTEI".equals(c.type())).toList();
            disrupted = agencies.get(r.nextInt(agencies.size())).id();
        }
        for (ConnectorInput c : d.connectors()) {
            ConnectorInput base = IntegrationHubStartbestand.CONNECTORS.stream().filter(b -> b.id().equals(c.id())).findFirst().orElse(c);
            double noise = 1 + (r.nextDouble() - 0.5) * 0.1;
            long messages = Math.max(0, Math.round((c.messagesPerDay() + 0.3 * (base.messagesPerDay() - c.messagesPerDay())) * noise));
            double error = Math.max(0, c.errorRate() + 0.35 * (base.errorRate() - c.errorRate()) + (r.nextDouble() - 0.5) * base.errorRate() * 0.2);
            int p95 = (int) Math.max(20, Math.round(c.p95Ms() + 0.35 * (base.p95Ms() - c.p95Ms()) + (r.nextDouble() - 0.5) * base.p95Ms() * 0.1));
            if (c.id().equals(disrupted)) {
                error = 0.03 + r.nextDouble() * 0.05;
                p95 = 2_100 + r.nextInt(900);
            }
            ConnectorInput next = new ConnectorInput(c.id(), c.name(), c.type(), c.protocol(), messages,
                    Math.round(error * 10_000) / 10_000.0, p95, c.seed());
            connectors.add(next);
            String before = IntegrationHubService.status(c.errorRate(), c.p95Ms());
            String after = IntegrationHubService.status(next.errorRate(), next.p95Ms());
            if (!before.equals(after)) {
                String title = "Konnektor " + c.name() + ": " + statusLabel(before) + " → " + statusLabel(after)
                        + " (Fehlerquote " + De.pct(next.errorRate()) + ", P95 " + p95 + " ms)";
                events.add(IntegrationHubService.CRIT.equals(after) ? Event.crit("CONNECTOR", title)
                        : IntegrationHubService.WARN.equals(after) ? Event.warn("CONNECTOR", title) : Event.info("CONNECTOR", title));
            }
        }
        List<AgencyRequest> requests = new ArrayList<>(d.requests());
        if (r.nextDouble() < 0.4) {
            String name = DEBTORS[r.nextInt(DEBTORS.length)];
            String provider = IntegrationHubService.PROVIDERS.get(r.nextInt(IntegrationHubService.PROVIDERS.size()));
            double amount = Math.round((20_000 + r.nextDouble() * 900_000) / 1_000.0) * 1_000.0;
            int no = 1 + requests.stream().mapToInt(q -> Integer.parseInt(q.debtorNo().substring(3))).max().orElse(1000);
            if (requests.stream().filter(q -> !q.seed()).count() >= MAX_SIMULATED_REQUESTS) {
                requests.remove(requests.stream().filter(q -> !q.seed()).findFirst().orElseThrow());
            }
            AgencyRequest q = new AgencyRequest("DE-" + no, name, amount, provider, false);
            requests.add(q);
            var t = IntegrationHubService.run(q.debtorNo(), name, amount, provider);
            events.add(Event.info("AGENCY_REQUEST", "IDoc DEBMAS07 empfangen: " + name + " (" + q.debtorNo() + "), Obligo "
                    + De.eur(amount) + " → " + provider + ": Score " + t.agency().score() + ", " + t.agency().recommendation()));
        }
        return new Step(new Data(List.copyOf(connectors), List.copyOf(requests)), events);
    }
}
