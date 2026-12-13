package db.migration.surety_bonds;

import io.riskplatform.products.suretybonds.SuretyBondsStartbestand;
import io.riskplatform.products.suretybonds.SuretyBondsStore.PrincipalInput;
import io.riskplatform.products.suretybonds.SuretyBondsStore.SuretyInput;
import org.flywaydb.core.api.migration.BaseJavaMigration;
import org.flywaydb.core.api.migration.Context;

import java.sql.PreparedStatement;
import java.sql.Types;

/** Seed data of Core Surety Bonds - the same source as the in-memory store of the monolith. */
public class V3__Startbestand extends BaseJavaMigration {

    @Override
    public void migrate(Context context) throws Exception {
        try (PreparedStatement ps = context.getConnection().prepareStatement(
                "insert into principal (position, principal, facility, fee_rate, seed) values (?, ?, ?, ?, true)")) {
            int pos = 0;
            for (PrincipalInput p : SuretyBondsStartbestand.PRINCIPALS) {
                ps.setInt(1, pos++);
                ps.setString(2, p.principal());
                ps.setDouble(3, p.facility());
                ps.setDouble(4, p.feeRate());
                ps.addBatch();
            }
            ps.executeBatch();
        }
        try (PreparedStatement ps = context.getConnection().prepareStatement("insert into surety (position, id, principal, "
                + "type, amount, term_months, stage, start_month, lead_time_minutes, seed) values (?, ?, ?, ?, ?, ?, ?, ?, ?, true)")) {
            int pos = 0;
            for (SuretyInput s : SuretyBondsStartbestand.SURETIES) {
                ps.setInt(1, pos++);
                ps.setString(2, s.id());
                ps.setString(3, s.principal());
                ps.setString(4, s.type());
                ps.setDouble(5, s.amount());
                ps.setInt(6, s.termMonths());
                ps.setString(7, s.stage());
                ps.setString(8, s.start());
                if (s.leadTimeMinutes() == null) {
                    ps.setNull(9, Types.INTEGER);
                } else {
                    ps.setInt(9, s.leadTimeMinutes());
                }
                ps.addBatch();
            }
            ps.executeBatch();
        }
    }
}
