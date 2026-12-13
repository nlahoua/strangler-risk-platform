package db.migration.pos_credit;

import io.riskplatform.products.poscredit.PosCreditStartbestand;
import io.riskplatform.products.poscredit.PosCreditStore.PosRequest;
import io.riskplatform.products.poscredit.PosCreditStore.SiteInput;
import org.flywaydb.core.api.migration.BaseJavaMigration;
import org.flywaydb.core.api.migration.Context;

import java.sql.PreparedStatement;

/** Seed data of Core POS Credit - the same source as the in-memory store of the monolith. */
public class V3__Startbestand extends BaseJavaMigration {

    @Override
    public void migrate(Context context) throws Exception {
        try (PreparedStatement ps = context.getConnection().prepareStatement(
                "insert into site (position, site, customer, credit_limit, opening_used, seed) values (?, ?, ?, ?, ?, true)")) {
            int pos = 0;
            for (SiteInput s : PosCreditStartbestand.SITES) {
                ps.setInt(1, pos++);
                ps.setString(2, s.site());
                ps.setString(3, s.customer());
                ps.setDouble(4, s.limit());
                ps.setDouble(5, s.openingUsed());
                ps.addBatch();
            }
            ps.executeBatch();
        }
        try (PreparedStatement ps = context.getConnection().prepareStatement(
                "insert into pos_request (hour, site, amount, approved, response_ms) values (?, ?, ?, ?, ?)")) {
            for (PosRequest r : PosCreditStartbestand.REQUESTS) {
                ps.setInt(1, r.hour());
                ps.setString(2, r.site());
                ps.setDouble(3, r.amount());
                ps.setBoolean(4, r.approved());
                ps.setInt(5, r.responseMs());
                ps.addBatch();
            }
            ps.executeBatch();
        }
    }
}
