package io.riskplatform.products.partnercompliance;

import io.riskplatform.common.db.ActivityLog.Event;
import io.riskplatform.common.db.ProductSimulation;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.random.RandomGenerator;

/**
 * Data set of Partner Screening in its own database (ADR-0006, container "CloudHosting_partner-compliance-db"). Read by the API, written
 * only by the simulation in the same container. Tables: {@code watchlist_entry}, {@code partner}.
 */
@Component
@ConditionalOnProperty(name = "platform.db.enabled", havingValue = "true")
public class JdbcPartnerComplianceStore implements PartnerComplianceStore, ProductSimulation {

    private final JdbcClient jdbc;

    public JdbcPartnerComplianceStore(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public Data load() {
        List<Entry> watchlist = jdbc.sql("select name, list_type, seed from watchlist_entry order by position")
                .query((rs, i) -> new Entry(rs.getString(1), rs.getString(2), rs.getBoolean(3))).list();
        List<PartnerInput> partners = jdbc.sql("select name, country, sector, review, seed from partner order by position")
                .query((rs, i) -> new PartnerInput(rs.getString(1), rs.getString(2), rs.getString(3), rs.getString(4),
                        rs.getBoolean(5))).list();
        return new Data(watchlist, partners);
    }

    /** Writes the complete data set (a few dozen rows); runs in the transaction of the simulation tick. */
    void save(Data data) {
        jdbc.sql("delete from watchlist_entry").update();
        int pos = 0;
        for (Entry e : data.watchlist()) {
            jdbc.sql("insert into watchlist_entry (position, name, list_type, seed) values (?, ?, ?, ?)")
                    .params(pos++, e.name(), e.listType(), e.seed()).update();
        }
        jdbc.sql("delete from partner").update();
        pos = 0;
        for (PartnerInput p : data.partners()) {
            jdbc.sql("insert into partner (position, name, country, sector, review, seed) values (?, ?, ?, ?, ?, ?)")
                    .params(pos++, p.name(), p.country(), p.sector(), p.review(), p.seed()).update();
        }
    }

    @Override
    public String timeScale() {
        return "1 Takt = 1 Prüfvorgang der Compliance";
    }

    @Override
    public List<Event> tick(long tick, RandomGenerator random) {
        PartnerComplianceSimulation.Step step = PartnerComplianceSimulation.step(load(), tick, random);
        if (!step.events().isEmpty()) {
            save(step.data());
        }
        return step.events();
    }
}
