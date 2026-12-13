package io.riskplatform.products.creditunderwriting;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

/** Data set of Core Credit Underwriting in memory: the seed data, immutable (monolith, as-is state without its own database). */
@Component
@ConditionalOnProperty(name = "platform.db.enabled", havingValue = "false", matchIfMissing = true)
public class InMemoryCreditUnderwritingStore implements CreditUnderwritingStore {

    @Override
    public Data load() {
        return CreditUnderwritingStartbestand.data();
    }
}
