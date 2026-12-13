package db.migration.syndicate_desk;

import io.riskplatform.products.syndicatedesk.SyndicateDeskStartbestand;
import io.riskplatform.products.syndicatedesk.SyndicateDeskStore.CustomerInput;
import io.riskplatform.products.syndicatedesk.SyndicateDeskStore.InsurerInput;
import org.flywaydb.core.api.migration.BaseJavaMigration;
import org.flywaydb.core.api.migration.Context;

import java.sql.PreparedStatement;

/** Seed data of Multi-Insurer Desk - the same source as the in-memory store of the monolith. */
public class V3__Startbestand extends BaseJavaMigration {

    @Override
    public void migrate(Context context) throws Exception {
        try (PreparedStatement ps = context.getConnection().prepareStatement(
                "insert into insurer (position, insurer, capacity, seed) values (?, ?, ?, true)")) {
            int pos = 0;
            for (InsurerInput x : SyndicateDeskStartbestand.INSURERS) {
                ps.setInt(1, pos++);
                ps.setString(2, x.insurer());
                ps.setDouble(3, x.capacity());
                ps.addBatch();
            }
            ps.executeBatch();
        }
        try (PreparedStatement ps = context.getConnection().prepareStatement(
                "insert into customer (position, customer, required_limit, seed) values (?, ?, ?, true)")) {
            int pos = 0;
            for (CustomerInput c : SyndicateDeskStartbestand.CUSTOMERS) {
                ps.setInt(1, pos++);
                ps.setString(2, c.customer());
                ps.setDouble(3, c.requiredLimit());
                ps.addBatch();
            }
            ps.executeBatch();
        }
    }
}
