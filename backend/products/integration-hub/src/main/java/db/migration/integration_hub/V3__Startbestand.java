package db.migration.integration_hub;

import io.riskplatform.products.integrationhub.IntegrationHubStartbestand;
import io.riskplatform.products.integrationhub.IntegrationHubStore.AgencyRequest;
import io.riskplatform.products.integrationhub.IntegrationHubStore.ConnectorInput;
import org.flywaydb.core.api.migration.BaseJavaMigration;
import org.flywaydb.core.api.migration.Context;

import java.sql.PreparedStatement;

/** Seed data of Core Integration Hub - the same source as the in-memory store of the monolith. */
public class V3__Startbestand extends BaseJavaMigration {

    @Override
    public void migrate(Context context) throws Exception {
        try (PreparedStatement ps = context.getConnection().prepareStatement("insert into connector (position, id, name, type, "
                + "protocol, messages_per_day, error_rate, p95_ms, seed) values (?, ?, ?, ?, ?, ?, ?, ?, true)")) {
            int pos = 0;
            for (ConnectorInput c : IntegrationHubStartbestand.CONNECTORS) {
                ps.setInt(1, pos++);
                ps.setString(2, c.id());
                ps.setString(3, c.name());
                ps.setString(4, c.type());
                ps.setString(5, c.protocol());
                ps.setLong(6, c.messagesPerDay());
                ps.setDouble(7, c.errorRate());
                ps.setInt(8, c.p95Ms());
                ps.addBatch();
            }
            ps.executeBatch();
        }
        try (PreparedStatement ps = context.getConnection().prepareStatement(
                "insert into agency_request (debtor_no, name, amount, provider, seed) values (?, ?, ?, ?, true)")) {
            for (AgencyRequest q : IntegrationHubStartbestand.REQUESTS) {
                ps.setString(1, q.debtorNo());
                ps.setString(2, q.name());
                ps.setDouble(3, q.amount());
                ps.setString(4, q.provider());
                ps.addBatch();
            }
            ps.executeBatch();
        }
    }
}
