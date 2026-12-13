package db.migration.trade_credit;

import io.riskplatform.products.tradecredit.TradeCreditStartbestand;
import io.riskplatform.products.tradecredit.TradeCreditStore.DebtorInput;
import org.flywaydb.core.api.migration.BaseJavaMigration;
import org.flywaydb.core.api.migration.Context;

import java.sql.PreparedStatement;

/** Seed data of Core Trade Credit - the same source as the in-memory store of the monolith. */
public class V3__Startbestand extends BaseJavaMigration {

    @Override
    public void migrate(Context context) throws Exception {
        try (PreparedStatement ps = context.getConnection().prepareStatement("insert into debtor "
                + "(position, customer, industry, revenue, score, days_overdue, exposure, seed) values (?, ?, ?, ?, ?, ?, ?, true)")) {
            int pos = 0;
            for (DebtorInput d : TradeCreditStartbestand.DEBTORS) {
                ps.setInt(1, pos++);
                ps.setString(2, d.customer());
                ps.setString(3, d.industry());
                ps.setDouble(4, d.revenue());
                ps.setInt(5, d.score());
                ps.setInt(6, d.daysOverdue());
                ps.setDouble(7, d.exposure());
                ps.addBatch();
            }
            ps.executeBatch();
        }
    }
}
