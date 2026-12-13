package db.migration.credit_underwriting;

import io.riskplatform.products.creditunderwriting.CreditUnderwritingStartbestand;
import io.riskplatform.products.creditunderwriting.CreditUnderwritingStore.LimitApplication;
import org.flywaydb.core.api.migration.BaseJavaMigration;
import org.flywaydb.core.api.migration.Context;

import java.sql.PreparedStatement;

/** Seed data of Core Credit Underwriting - the same source as the in-memory store of the monolith. */
public class V3__Startbestand extends BaseJavaMigration {

    @Override
    public void migrate(Context context) throws Exception {
        try (PreparedStatement ps = context.getConnection().prepareStatement("insert into limit_application "
                + "(position, id, buyer, requested_limit, buyer_score, seed) values (?, ?, ?, ?, ?, true)")) {
            int pos = 0;
            for (LimitApplication a : CreditUnderwritingStartbestand.APPLICATIONS) {
                ps.setInt(1, pos++);
                ps.setString(2, a.id());
                ps.setString(3, a.buyer());
                ps.setDouble(4, a.requestedLimit());
                ps.setInt(5, a.buyerScore());
                ps.addBatch();
            }
            ps.executeBatch();
        }
    }
}
