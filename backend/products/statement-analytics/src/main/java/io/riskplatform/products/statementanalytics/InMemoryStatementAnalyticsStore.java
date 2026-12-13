package io.riskplatform.products.statementanalytics;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

/** Data set of Statement Analytics in memory: the seed data, immutable (monolith, as-is state without its own database). */
@Component
@ConditionalOnProperty(name = "platform.db.enabled", havingValue = "false", matchIfMissing = true)
public class InMemoryStatementAnalyticsStore implements StatementAnalyticsStore {

    @Override
    public Data load() {
        return StatementAnalyticsStartbestand.data();
    }
}
