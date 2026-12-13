package io.riskplatform.products.loanorigination;

import io.riskplatform.common.db.ActivityLog.Event;
import io.riskplatform.common.db.ProductSimulation;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.random.RandomGenerator;

/** Data set of Core Loan Origination in its own database (ADR-0006). Table: {@code application}. */
@Component
@ConditionalOnProperty(name = "platform.db.enabled", havingValue = "true")
public class JdbcLoanOriginationStore implements LoanOriginationStore, ProductSimulation {

    private final JdbcClient jdbc;

    public JdbcLoanOriginationStore(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public Data load() {
        return new Data(jdbc.sql("select request_id, product, amount, rating, collateral_ratio, manual_result, seed "
                        + "from application order by position")
                .query((rs, i) -> new Request(rs.getString(1), rs.getString(2), rs.getDouble(3), rs.getString(4),
                        rs.getDouble(5), rs.getString(6), rs.getBoolean(7))).list());
    }

    void save(Data data) {
        jdbc.sql("delete from application").update();
        int pos = 0;
        for (Request r : data.requests()) {
            jdbc.sql("insert into application (position, request_id, product, amount, rating, collateral_ratio, manual_result, seed) "
                            + "values (?, ?, ?, ?, ?, ?, ?, ?)")
                    .params(pos++, r.requestId(), r.product(), r.amount(), r.rating(), r.collateralRatio(), r.manualResult(), r.seed())
                    .update();
        }
    }

    @Override
    public String timeScale() {
        return "1 Takt = 1 Arbeitsschritt der Antragsstrecke";
    }

    @Override
    public List<Event> tick(long tick, RandomGenerator random) {
        LoanOriginationSimulation.Step step = LoanOriginationSimulation.step(load(), tick, random);
        if (!step.events().isEmpty()) {
            save(step.data());
        }
        return step.events();
    }
}
