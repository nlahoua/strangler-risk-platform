package io.riskplatform.products.tradecredit;

import io.riskplatform.common.De;
import io.riskplatform.common.db.ActivityLog.Event;
import io.riskplatform.products.tradecredit.TradeCreditStore.Data;
import io.riskplatform.products.tradecredit.TradeCreditStore.DebtorInput;
import io.riskplatform.products.tradecredit.TradeCreditStore.Posting;

import java.util.ArrayList;
import java.util.List;
import java.util.random.RandomGenerator;

/**
 * Simulation of Core Trade Credit (ADR-0006) as a pure function. 1 tick = 1 business day: overdue items age by one
 * day, invoices increase the open receivables, payments reduce them (and settle the overdue amount), the credit bureau
 * reports score changes around the debtor's initial score (no random walk that drifts to the bounds 20 or 99 in a long
 * run). No debtor joins or leaves; values stay within the bounds checked by the limit calculation.
 */
public final class TradeCreditSimulation {

    public static final int MAX_POSTINGS = 200;
    public static final int MAX_OVERDUE_DAYS = 180;

    public record Step(Data data, List<Event> events) {}

    private TradeCreditSimulation() {
    }

    /** Score of the debtor in the seed data - the credit bureau reports fluctuate around it. */
    static int baseScore(DebtorInput x) {
        return TradeCreditStartbestand.DEBTORS.stream().filter(b -> b.customer().equals(x.customer()))
                .mapToInt(DebtorInput::score).findFirst().orElse(x.score());
    }

    public static Step step(Data d, long tick, RandomGenerator r) {
        List<DebtorInput> debtors = new ArrayList<>();
        // One business day passes: overdue items age
        for (DebtorInput x : d.debtors()) {
            int days = x.daysOverdue() > 0 ? Math.min(MAX_OVERDUE_DAYS, x.daysOverdue() + 1) : x.daysOverdue();
            debtors.add(new DebtorInput(x.customer(), x.industry(), x.revenue(), x.score(), days, x.exposure(), x.seed()));
        }
        List<Posting> postings = new ArrayList<>(d.postings());
        List<Event> events = new ArrayList<>();

        if (r.nextDouble() < 0.6) {
            int i = r.nextInt(debtors.size());
            DebtorInput x = debtors.get(i);
            double amount = Math.round(x.revenue() * (0.002 + r.nextDouble() * 0.008) / 100.0) * 100.0;
            double exposure = Math.min(x.revenue() * 0.3, x.exposure() + amount);
            debtors.set(i, new DebtorInput(x.customer(), x.industry(), x.revenue(), x.score(), x.daysOverdue(), exposure, x.seed()));
            postings.add(new Posting(tick, x.customer(), "INVOICE", amount));
            events.add(Event.info("INVOICE", "Rechnung gestellt: " + x.customer() + ", " + De.eur(amount)));
        }
        if (r.nextDouble() < 0.5) {
            int i = r.nextInt(debtors.size());
            DebtorInput x = debtors.get(i);
            if (x.exposure() > 0) {
                boolean full = r.nextDouble() < 0.35;
                double amount = full ? x.exposure() : Math.round(x.exposure() * (0.2 + r.nextDouble() * 0.5) / 100.0) * 100.0;
                // A payment of more than half of the open items settles the overdue amount
                int days = full || amount >= x.exposure() * 0.5 ? 0 : x.daysOverdue();
                debtors.set(i, new DebtorInput(x.customer(), x.industry(), x.revenue(), x.score(), days,
                        Math.max(0, x.exposure() - amount), x.seed()));
                postings.add(new Posting(tick, x.customer(), "PAYMENT", amount));
                events.add(Event.info("PAYMENT", "Zahlung eingegangen: " + x.customer() + ", " + De.eur(amount)
                        + (days == 0 && x.daysOverdue() > 0 ? " – Überfälligkeit ausgeglichen" : "")));
            }
        }
        if (r.nextDouble() < 0.12) {
            int i = r.nextInt(debtors.size());
            DebtorInput x = debtors.get(i);
            // New overdue amount: an item falls due and is not paid
            if (x.daysOverdue() == 0 && x.exposure() > 0) {
                debtors.set(i, new DebtorInput(x.customer(), x.industry(), x.revenue(), x.score(), 1, x.exposure(), x.seed()));
                events.add(Event.warn("OVERDUE", "Posten überfällig: " + x.customer()));
            }
        }
        if (r.nextDouble() < 0.2) {
            int i = r.nextInt(debtors.size());
            DebtorInput x = debtors.get(i);
            // Return to the initial score plus fluctuation: outliers remain possible, the distribution stays stable
            int delta = (int) Math.round(0.3 * (baseScore(x) - x.score())) + (r.nextBoolean() ? 1 : -1) * (1 + r.nextInt(5));
            int score = Math.max(20, Math.min(99, x.score() + delta));
            if (score != x.score()) {
                debtors.set(i, new DebtorInput(x.customer(), x.industry(), x.revenue(), score, x.daysOverdue(), x.exposure(), x.seed()));
                boolean crossedDown = x.score() >= TradeCreditService.MIN_SCORE && score < TradeCreditService.MIN_SCORE;
                boolean crossedUp = x.score() < TradeCreditService.MIN_SCORE && score >= TradeCreditService.MIN_SCORE;
                String title = "Bonitätsänderung der Auskunftei: " + x.customer() + ", Score " + x.score() + " → " + score
                        + (crossedDown ? " – Limit gesperrt" : crossedUp ? " – Limit wieder freigegeben" : "");
                events.add(crossedDown ? Event.crit("SCORE", title) : crossedUp ? Event.info("SCORE", title)
                        : delta < 0 ? Event.warn("SCORE", title) : Event.info("SCORE", title));
            }
        }
        while (postings.size() > MAX_POSTINGS) {
            postings.remove(0);
        }
        return new Step(new Data(List.copyOf(debtors), List.copyOf(postings)), events);
    }
}
