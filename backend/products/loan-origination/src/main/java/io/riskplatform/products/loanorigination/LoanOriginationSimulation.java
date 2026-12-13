package io.riskplatform.products.loanorigination;

import io.riskplatform.common.De;
import io.riskplatform.common.db.ActivityLog.Event;
import io.riskplatform.products.loanorigination.LoanOriginationStore.Data;
import io.riskplatform.products.loanorigination.LoanOriginationStore.Request;

import java.util.ArrayList;
import java.util.List;
import java.util.random.RandomGenerator;

/**
 * Simulation of Core Loan Origination (ADR-0006) as a pure function: new applications run through the STP decision,
 * case handlers close manual review cases (approval or rejection). Simulated applications are capped.
 */
public final class LoanOriginationSimulation {

    public static final int MAX_SIMULATED = 42;
    private static final String[] PRODUCTS = {"Kredit", "Leasing", "Factoring"};

    public record Step(Data data, List<Event> events) {}

    private LoanOriginationSimulation() {
    }

    public static Step step(Data d, long tick, RandomGenerator r) {
        List<Request> list = new ArrayList<>(d.requests());
        List<Event> events = new ArrayList<>();
        if (r.nextDouble() < 0.7) {
            String product = PRODUCTS[r.nextInt(PRODUCTS.length)];
            double amount = Math.round((20_000 + Math.pow(r.nextDouble(), 2) * 2_000_000) / 5_000.0) * 5_000.0;
            double x = r.nextDouble();
            String rating = x < 0.45 ? "A" : x < 0.85 ? "B" : "C";
            double collateral = Math.round(r.nextDouble() * 20) / 20.0;
            int next = 1001 + list.stream().mapToInt(q -> Integer.parseInt(q.requestId().substring(2))).max().orElse(1000) - 1000;
            Request req = new Request("L-" + next, product, amount, rating, collateral, null, false);
            if (list.stream().filter(q -> !q.seed()).count() >= MAX_SIMULATED) {
                list.remove(list.stream().filter(q -> !q.seed()).findFirst().orElseThrow());
            }
            list.add(req);
            var decision = LoanOriginationService.evaluate(amount, rating, collateral);
            String title = "Neuer " + product + "-Antrag " + req.requestId() + " über " + De.eur(amount) + " (Rating " + rating
                    + "): " + LoanOriginationService.label(decision.result()) + " in "
                    + De.num(decision.seconds(), 1) + " s";
            events.add(LoanOriginationService.DECLINE.equals(decision.result()) ? Event.warn("APPLICATION", title)
                    : Event.info("APPLICATION", title));
        }
        if (r.nextDouble() < 0.3) {
            List<Request> open = list.stream().filter(q -> q.manualResult() == null
                    && LoanOriginationService.REVIEW.equals(
                    LoanOriginationService.evaluate(q.amount(), q.rating(), q.collateralRatio()).result())).toList();
            if (!open.isEmpty()) {
                Request q = open.get(0);
                String result = r.nextDouble() < 0.65 ? LoanOriginationService.APPROVE : LoanOriginationService.DECLINE;
                list.set(list.indexOf(q), new Request(q.requestId(), q.product(), q.amount(), q.rating(), q.collateralRatio(),
                        result, q.seed()));
                events.add(Event.info("REVIEW_DONE", "Manuelle Prüfung abgeschlossen: " + q.requestId() + " – "
                        + LoanOriginationService.label(result)));
            }
        }
        return new Step(new Data(List.copyOf(list)), events);
    }
}
