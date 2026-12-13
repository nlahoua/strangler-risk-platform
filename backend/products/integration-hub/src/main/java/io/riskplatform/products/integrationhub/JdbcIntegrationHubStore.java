package io.riskplatform.products.integrationhub;

import io.riskplatform.common.db.ActivityLog.Event;
import io.riskplatform.common.db.ProductSimulation;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.random.RandomGenerator;

/** Data set of Core Integration Hub in its own database (ADR-0006). Tables: {@code connector}, {@code agency_request}. */
@Component
@ConditionalOnProperty(name = "platform.db.enabled", havingValue = "true")
public class JdbcIntegrationHubStore implements IntegrationHubStore, ProductSimulation {

    private final JdbcClient jdbc;

    public JdbcIntegrationHubStore(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public Data load() {
        List<ConnectorInput> connectors = jdbc.sql("select id, name, type, protocol, messages_per_day, error_rate, p95_ms, seed "
                        + "from connector order by position")
                .query((rs, i) -> new ConnectorInput(rs.getString(1), rs.getString(2), rs.getString(3), rs.getString(4),
                        rs.getLong(5), rs.getDouble(6), rs.getInt(7), rs.getBoolean(8))).list();
        List<AgencyRequest> requests = jdbc.sql("select debtor_no, name, amount, provider, seed from agency_request order by id")
                .query((rs, i) -> new AgencyRequest(rs.getString(1), rs.getString(2), rs.getDouble(3), rs.getString(4),
                        rs.getBoolean(5))).list();
        return new Data(connectors, requests);
    }

    void save(Data data) {
        for (ConnectorInput c : data.connectors()) {
            jdbc.sql("update connector set messages_per_day = ?, error_rate = ?, p95_ms = ? where id = ?")
                    .params(c.messagesPerDay(), c.errorRate(), c.p95Ms(), c.id()).update();
        }
        jdbc.sql("delete from agency_request where not seed").update();
        for (AgencyRequest q : data.requests()) {
            if (!q.seed()) {
                jdbc.sql("insert into agency_request (debtor_no, name, amount, provider, seed) values (?, ?, ?, ?, false)")
                        .params(q.debtorNo(), q.name(), q.amount(), q.provider()).update();
            }
        }
    }

    @Override
    public String timeScale() {
        return "1 Takt = 15 Minuten Betrieb";
    }

    @Override
    public List<Event> tick(long tick, RandomGenerator random) {
        IntegrationHubSimulation.Step step = IntegrationHubSimulation.step(load(), tick, random);
        save(step.data());
        return step.events();
    }
}
