package io.riskplatform.products.tradecredit;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

/** Data set of Core Trade Credit in memory: the seed data, immutable (monolith, as-is state without its own database). */
@Component
@ConditionalOnProperty(name = "platform.db.enabled", havingValue = "false", matchIfMissing = true)
public class InMemoryTradeCreditStore implements TradeCreditStore {

    @Override
    public Data load() {
        return TradeCreditStartbestand.data();
    }
}
