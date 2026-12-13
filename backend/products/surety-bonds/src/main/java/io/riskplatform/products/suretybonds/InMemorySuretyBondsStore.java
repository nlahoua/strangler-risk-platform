package io.riskplatform.products.suretybonds;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

/** Data set of Core Surety Bonds in memory: the seed data, immutable (monolith, as-is state without its own database). */
@Component
@ConditionalOnProperty(name = "platform.db.enabled", havingValue = "false", matchIfMissing = true)
public class InMemorySuretyBondsStore implements SuretyBondsStore {

    @Override
    public Data load() {
        return SuretyBondsStartbestand.data();
    }
}
