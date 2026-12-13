package io.riskplatform.products.syndicatedesk;

import io.riskplatform.common.db.ActivityLog.Event;
import io.riskplatform.common.db.ProductSimulation;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.random.RandomGenerator;

/** Data set of Multi-Insurer Desk in its own database (ADR-0006). Tables: {@code insurer}, {@code customer}. */
@Component
@ConditionalOnProperty(name = "platform.db.enabled", havingValue = "true")
public class JdbcSyndicateDeskStore implements SyndicateDeskStore, ProductSimulation {

    private final JdbcClient jdbc;

    public JdbcSyndicateDeskStore(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public Data load() {
        List<InsurerInput> insurers = jdbc.sql("select insurer, capacity, seed from insurer order by position")
                .query((rs, i) -> new InsurerInput(rs.getString(1), rs.getDouble(2), rs.getBoolean(3))).list();
        List<CustomerInput> customers = jdbc.sql("select customer, required_limit, seed from customer order by position")
                .query((rs, i) -> new CustomerInput(rs.getString(1), rs.getDouble(2), rs.getBoolean(3))).list();
        return new Data(insurers, customers);
    }

    void save(Data data) {
        for (InsurerInput x : data.insurers()) {
            jdbc.sql("update insurer set capacity = ? where insurer = ?").params(x.capacity(), x.insurer()).update();
        }
        jdbc.sql("delete from customer").update();
        int pos = 0;
        for (CustomerInput c : data.customers()) {
            jdbc.sql("insert into customer (position, customer, required_limit, seed) values (?, ?, ?, ?)")
                    .params(pos++, c.customer(), c.requiredLimit(), c.seed()).update();
        }
    }

    @Override
    public String timeScale() {
        return "1 Takt = 1 Vorgang im Versicherungsprogramm";
    }

    @Override
    public List<Event> tick(long tick, RandomGenerator random) {
        SyndicateDeskSimulation.Step step = SyndicateDeskSimulation.step(load(), tick, random);
        if (!step.events().isEmpty()) {
            save(step.data());
        }
        return step.events();
    }
}
