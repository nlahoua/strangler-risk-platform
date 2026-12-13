package db.migration.partner_compliance;

import io.riskplatform.products.partnercompliance.PartnerComplianceStartbestand;
import io.riskplatform.products.partnercompliance.PartnerComplianceStore;
import org.flywaydb.core.api.migration.BaseJavaMigration;
import org.flywaydb.core.api.migration.Context;

import java.sql.PreparedStatement;

/** Seed data of Partner Screening - the same source as the in-memory store of the monolith ({@link PartnerComplianceStartbestand}). */
public class V3__Startbestand extends BaseJavaMigration {

    @Override
    public void migrate(Context context) throws Exception {
        try (PreparedStatement ps = context.getConnection().prepareStatement(
                "insert into watchlist_entry (position, name, list_type, seed) values (?, ?, ?, true)")) {
            int pos = 0;
            for (PartnerComplianceStore.Entry e : PartnerComplianceStartbestand.WATCHLIST) {
                ps.setInt(1, pos++);
                ps.setString(2, e.name());
                ps.setString(3, e.listType());
                ps.addBatch();
            }
            ps.executeBatch();
        }
        try (PreparedStatement ps = context.getConnection().prepareStatement(
                "insert into partner (position, name, country, sector, seed) values (?, ?, ?, ?, true)")) {
            int pos = 0;
            for (PartnerComplianceStore.PartnerInput p : PartnerComplianceStartbestand.PARTNERS) {
                ps.setInt(1, pos++);
                ps.setString(2, p.name());
                ps.setString(3, p.country());
                ps.setString(4, p.sector());
                ps.addBatch();
            }
            ps.executeBatch();
        }
    }
}
