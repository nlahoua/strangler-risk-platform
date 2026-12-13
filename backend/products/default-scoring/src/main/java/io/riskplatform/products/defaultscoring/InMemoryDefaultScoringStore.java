package io.riskplatform.products.defaultscoring;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

/** Data set of Default Risk AI in memory: the seed data, immutable (monolith, as-is state without its own database). */
@Component
@ConditionalOnProperty(name = "platform.db.enabled", havingValue = "false", matchIfMissing = true)
public class InMemoryDefaultScoringStore implements DefaultScoringStore {

    @Override
    public Data load() {
        return DefaultScoringStartbestand.data();
    }
}
