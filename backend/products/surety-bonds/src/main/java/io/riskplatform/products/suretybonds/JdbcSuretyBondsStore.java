package io.riskplatform.products.suretybonds;

import io.riskplatform.common.db.ActivityLog.Event;
import io.riskplatform.common.db.ProductSimulation;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.random.RandomGenerator;

/** Data set of Core Surety Bonds in its own database (ADR-0006). Tables: {@code principal}, {@code surety}. */
@Component
@ConditionalOnProperty(name = "platform.db.enabled", havingValue = "true")
public class JdbcSuretyBondsStore implements SuretyBondsStore, ProductSimulation {

    private final JdbcClient jdbc;

    public JdbcSuretyBondsStore(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public Data load() {
        List<PrincipalInput> principals = jdbc.sql("select principal, facility, fee_rate, seed from principal order by position")
                .query((rs, i) -> new PrincipalInput(rs.getString(1), rs.getDouble(2), rs.getDouble(3), rs.getBoolean(4))).list();
        List<SuretyInput> sureties = jdbc.sql("select id, principal, type, amount, term_months, stage, start_month, "
                        + "lead_time_minutes, seed from surety order by position")
                .query((rs, i) -> new SuretyInput(rs.getString(1), rs.getString(2), rs.getString(3), rs.getDouble(4),
                        rs.getInt(5), rs.getString(6), rs.getString(7), (Integer) rs.getObject(8), rs.getBoolean(9))).list();
        return new Data(principals, sureties);
    }

    void save(Data data) {
        jdbc.sql("delete from surety").update();
        int pos = 0;
        for (SuretyInput s : data.sureties()) {
            jdbc.sql("insert into surety (position, id, principal, type, amount, term_months, stage, start_month, "
                            + "lead_time_minutes, seed) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
                    .params(pos++, s.id(), s.principal(), s.type(), s.amount(), s.termMonths(), s.stage(), s.start(),
                            s.leadTimeMinutes(), s.seed()).update();
        }
    }

    @Override
    public String timeScale() {
        return "1 Takt = 1 Woche";
    }

    @Override
    public List<Event> tick(long tick, RandomGenerator random) {
        SuretyBondsSimulation.Step step = SuretyBondsSimulation.step(load(), tick, random);
        if (!step.events().isEmpty()) {
            save(step.data());
        }
        return step.events();
    }
}
