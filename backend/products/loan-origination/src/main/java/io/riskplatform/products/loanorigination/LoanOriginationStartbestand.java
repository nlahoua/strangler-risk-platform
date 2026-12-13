package io.riskplatform.products.loanorigination;

import io.riskplatform.products.loanorigination.LoanOriginationStore.Request;

import java.util.List;

/** Seed data of Core Loan Origination - one source for the in-memory store and the database migration. */
public final class LoanOriginationStartbestand {

    private LoanOriginationStartbestand() {
    }

    public static final List<Request> REQUESTS = List.of(
            new Request("L-1001", "Kredit", 250_000, "A", 0.80, null, true),
            new Request("L-1002", "Leasing", 500_000, "C", 0.30, null, true),
            new Request("L-1003", "Factoring", 150_000, "B", 0.40, null, true),
            new Request("L-1004", "Leasing", 85_000, "A", 0.65, null, true),
            new Request("L-1005", "Kredit", 1_200_000, "B", 0.55, null, true),
            new Request("L-1006", "Factoring", 420_000, "A", 0.35, null, true),
            new Request("L-1007", "Kredit", 60_000, "C", 0.90, null, true),
            new Request("L-1008", "Leasing", 230_000, "B", 0.70, null, true),
            new Request("L-1009", "Kredit", 2_500_000, "A", 0.60, null, true),
            new Request("L-1010", "Factoring", 310_000, "B", 0.20, null, true),
            new Request("L-1011", "Leasing", 145_000, "A", 0.75, null, true),
            new Request("L-1012", "Kredit", 780_000, "B", 0.45, null, true),
            new Request("L-1013", "Factoring", 95_000, "C", 0.50, null, true),
            new Request("L-1014", "Leasing", 360_000, "A", 0.50, null, true)
    );

    public static LoanOriginationStore.Data data() {
        return new LoanOriginationStore.Data(REQUESTS);
    }
}
