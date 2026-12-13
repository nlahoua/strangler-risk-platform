package io.riskplatform.products.integrationhub;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

/** Data set of Core Integration Hub in memory: the seed data, immutable (monolith, as-is state without its own database). */
@Component
@ConditionalOnProperty(name = "platform.db.enabled", havingValue = "false", matchIfMissing = true)
public class InMemoryIntegrationHubStore implements IntegrationHubStore {

    @Override
    public Data load() {
        return IntegrationHubStartbestand.data();
    }
}
