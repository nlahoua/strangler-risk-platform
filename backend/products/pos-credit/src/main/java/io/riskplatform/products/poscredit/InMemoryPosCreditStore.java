package io.riskplatform.products.poscredit;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

/** Data set of Core POS Credit in memory: the seed data, immutable (monolith, as-is state without its own database). */
@Component
@ConditionalOnProperty(name = "platform.db.enabled", havingValue = "false", matchIfMissing = true)
public class InMemoryPosCreditStore implements PosCreditStore {

    @Override
    public Data load() {
        return PosCreditStartbestand.data();
    }
}
