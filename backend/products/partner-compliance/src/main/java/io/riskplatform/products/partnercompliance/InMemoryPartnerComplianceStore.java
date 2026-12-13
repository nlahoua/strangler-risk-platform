package io.riskplatform.products.partnercompliance;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

/** Data set in memory: the seed data, immutable (monolith, as-is state without its own database). */
@Component
@ConditionalOnProperty(name = "platform.db.enabled", havingValue = "false", matchIfMissing = true)
public class InMemoryPartnerComplianceStore implements PartnerComplianceStore {

    @Override
    public Data load() {
        return PartnerComplianceStartbestand.data();
    }
}
