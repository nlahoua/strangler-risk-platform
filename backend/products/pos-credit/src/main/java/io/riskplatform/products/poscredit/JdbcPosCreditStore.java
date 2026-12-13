package io.riskplatform.products.poscredit;

import io.riskplatform.common.db.ActivityLog.Event;
import io.riskplatform.common.db.ProductSimulation;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.random.RandomGenerator;

/** Data set of Core POS Credit in its own database (ADR-0006). Tables: {@code site}, {@code pos_request}. */
@Component
@ConditionalOnProperty(name = "platform.db.enabled", havingValue = "true")
public class JdbcPosCreditStore implements PosCreditStore, ProductSimulation {

    private final JdbcClient jdbc;

    public JdbcPosCreditStore(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public Data load() {
        List<SiteInput> sites = jdbc.sql("select site, customer, credit_limit, opening_used, seed from site order by position")
                .query((rs, i) -> new SiteInput(rs.getString(1), rs.getString(2), rs.getDouble(3), rs.getDouble(4),
                        rs.getBoolean(5))).list();
        List<PosRequest> requests = jdbc.sql("select hour, site, amount, approved, response_ms from pos_request order by id")
                .query((rs, i) -> new PosRequest(rs.getInt(1), rs.getString(2), rs.getDouble(3), rs.getBoolean(4),
                        rs.getInt(5))).list();
        return new Data(sites, requests);
    }

    void save(Data data) {
        for (SiteInput s : data.sites()) {
            jdbc.sql("update site set opening_used = ? where site = ?").params(s.openingUsed(), s.site()).update();
        }
        jdbc.sql("delete from pos_request").update();
        for (PosRequest r : data.requests()) {
            jdbc.sql("insert into pos_request (hour, site, amount, approved, response_ms) values (?, ?, ?, ?, ?)")
                    .params(r.hour(), r.site(), r.amount(), r.approved(), r.responseMs()).update();
        }
    }

    @Override
    public String timeScale() {
        return "1 Takt = 10 Minuten Geschäftstag (07–17 Uhr)";
    }

    @Override
    public List<Event> tick(long tick, RandomGenerator random) {
        PosCreditSimulation.Step step = PosCreditSimulation.step(load(), tick, random);
        save(step.data());
        return step.events();
    }
}
