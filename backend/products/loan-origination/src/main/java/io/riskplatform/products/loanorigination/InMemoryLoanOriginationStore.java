package io.riskplatform.products.loanorigination;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

/** Data set of Core Loan Origination in memory: the seed data, immutable (monolith, as-is state without its own database). */
@Component
@ConditionalOnProperty(name = "platform.db.enabled", havingValue = "false", matchIfMissing = true)
public class InMemoryLoanOriginationStore implements LoanOriginationStore {

    @Override
    public Data load() {
        return LoanOriginationStartbestand.data();
    }
}
