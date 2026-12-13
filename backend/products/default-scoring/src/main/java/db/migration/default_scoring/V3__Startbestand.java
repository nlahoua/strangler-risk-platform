package db.migration.default_scoring;

import io.riskplatform.products.defaultscoring.DefaultScoringStartbestand;
import io.riskplatform.products.defaultscoring.DefaultScoringStore.WeekInput;
import org.flywaydb.core.api.migration.BaseJavaMigration;
import org.flywaydb.core.api.migration.Context;

import java.sql.PreparedStatement;

/** Seed data of Default Risk AI - the same source as the in-memory store of the monolith. */
public class V3__Startbestand extends BaseJavaMigration {

    @Override
    public void migrate(Context context) throws Exception {
        try (PreparedStatement ps = context.getConnection().prepareStatement("insert into company (position, name) values (?, ?)")) {
            int pos = 0;
            for (String c : DefaultScoringStartbestand.COMPANIES) {
                ps.setInt(1, pos++);
                ps.setString(2, c);
                ps.addBatch();
            }
            ps.executeBatch();
        }
        try (PreparedStatement ps = context.getConnection().prepareStatement("insert into payment_experience "
                + "(company, week, days_past_due, cancellations, late_ratio, seed) values (?, ?, ?, ?, ?, true)")) {
            for (WeekInput w : DefaultScoringStartbestand.WEEK_INPUTS) {
                ps.setString(1, w.company());
                ps.setInt(2, w.week());
                ps.setDouble(3, w.daysPastDue());
                ps.setInt(4, w.cancellations());
                ps.setDouble(5, w.lateRatio());
                ps.addBatch();
            }
            ps.executeBatch();
        }
    }
}
