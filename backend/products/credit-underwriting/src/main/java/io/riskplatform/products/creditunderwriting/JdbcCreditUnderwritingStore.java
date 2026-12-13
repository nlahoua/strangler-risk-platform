package io.riskplatform.products.creditunderwriting;

import io.riskplatform.common.db.ActivityLog.Event;
import io.riskplatform.common.db.ProductSimulation;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.random.RandomGenerator;

/** Data set of Core Credit Underwriting in its own database (ADR-0006). Table: {@code limit_application}. */
@Component
@ConditionalOnProperty(name = "platform.db.enabled", havingValue = "true")
public class JdbcCreditUnderwritingStore implements CreditUnderwritingStore, ProductSimulation {

    private final JdbcClient jdbc;

    public JdbcCreditUnderwritingStore(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public Data load() {
        return new Data(jdbc.sql("select id, buyer, requested_limit, buyer_score, underwriter_note, seed "
                        + "from limit_application order by position")
                .query((rs, i) -> new LimitApplication(rs.getString(1), rs.getString(2), rs.getDouble(3), rs.getInt(4),
                        rs.getString(5), rs.getBoolean(6))).list());
    }

    void save(Data data) {
        jdbc.sql("delete from limit_application").update();
        int pos = 0;
        for (LimitApplication a : data.applications()) {
            jdbc.sql("insert into limit_application (position, id, buyer, requested_limit, buyer_score, underwriter_note, seed) "
                            + "values (?, ?, ?, ?, ?, ?, ?)")
                    .params(pos++, a.id(), a.buyer(), a.requestedLimit(), a.buyerScore(), a.underwriterNote(), a.seed()).update();
        }
    }

    @Override
    public String timeScale() {
        return "1 Takt = 1 Vorgang im Underwriting";
    }

    @Override
    public List<Event> tick(long tick, RandomGenerator random) {
        CreditUnderwritingSimulation.Step step = CreditUnderwritingSimulation.step(load(), tick, random);
        if (!step.events().isEmpty()) {
            save(step.data());
        }
        return step.events();
    }
}
