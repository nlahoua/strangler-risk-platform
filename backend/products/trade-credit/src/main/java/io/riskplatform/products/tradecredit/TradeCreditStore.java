package io.riskplatform.products.tradecredit;

import java.util.List;

/**
 * Data set of Core Trade Credit (ADR-0006): debtors with open receivables and postings (invoices, payments).
 * In memory in the monolith, in its own database "OnPremises_trade-credit-db" in the product container.
 */
public interface TradeCreditStore {

    /** Debtor: master data, credit bureau score, days overdue and sum of the open items; seed = part of the seed data. */
    record DebtorInput(String customer, String industry, double revenue, int score, int daysOverdue, double exposure,
                       boolean seed) {}

    /** Posting (transaction data): invoice or payment on a business day of the simulation. */
    record Posting(long day, String customer, String kind, double amount) {}

    record Data(List<DebtorInput> debtors, List<Posting> postings) {}

    Data load();
}
