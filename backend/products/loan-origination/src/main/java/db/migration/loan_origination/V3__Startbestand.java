package db.migration.loan_origination;

import io.riskplatform.products.loanorigination.LoanOriginationStartbestand;
import io.riskplatform.products.loanorigination.LoanOriginationStore.Request;
import org.flywaydb.core.api.migration.BaseJavaMigration;
import org.flywaydb.core.api.migration.Context;

import java.sql.PreparedStatement;

/** Seed data of Core Loan Origination - the same source as the in-memory store of the monolith. */
public class V3__Startbestand extends BaseJavaMigration {

    @Override
    public void migrate(Context context) throws Exception {
        try (PreparedStatement ps = context.getConnection().prepareStatement("insert into application "
                + "(position, request_id, product, amount, rating, collateral_ratio, seed) values (?, ?, ?, ?, ?, ?, true)")) {
            int pos = 0;
            for (Request r : LoanOriginationStartbestand.REQUESTS) {
                ps.setInt(1, pos++);
                ps.setString(2, r.requestId());
                ps.setString(3, r.product());
                ps.setDouble(4, r.amount());
                ps.setString(5, r.rating());
                ps.setDouble(6, r.collateralRatio());
                ps.addBatch();
            }
            ps.executeBatch();
        }
    }
}
