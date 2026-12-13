package db.migration.statement_analytics;

import io.riskplatform.products.statementanalytics.StatementAnalyticsDtos.BalanceSheet;
import io.riskplatform.products.statementanalytics.StatementAnalyticsStartbestand;
import io.riskplatform.products.statementanalytics.StatementAnalyticsStore.StatementInput;
import org.flywaydb.core.api.migration.BaseJavaMigration;
import org.flywaydb.core.api.migration.Context;

import java.sql.PreparedStatement;

/** Seed data of Statement Analytics - the same source as the in-memory store of the monolith. */
public class V3__Startbestand extends BaseJavaMigration {

    @Override
    public void migrate(Context context) throws Exception {
        try (PreparedStatement ps = context.getConnection().prepareStatement("insert into financial_statement (position, company, "
                + "industry, fiscal_year, equity, total_assets, ebit, interest, current_assets, current_liab, processing_minutes, seed) "
                + "values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, true)")) {
            int pos = 0;
            for (StatementInput s : StatementAnalyticsStartbestand.COMPANIES) {
                BalanceSheet b = s.balance();
                ps.setInt(1, pos++);
                ps.setString(2, s.company());
                ps.setString(3, s.industry());
                ps.setInt(4, s.fiscalYear());
                ps.setDouble(5, b.equity());
                ps.setDouble(6, b.totalAssets());
                ps.setDouble(7, b.ebit());
                ps.setDouble(8, b.interest());
                ps.setDouble(9, b.currentAssets());
                ps.setDouble(10, b.currentLiab());
                ps.setInt(11, s.processingMinutes());
                ps.addBatch();
            }
            ps.executeBatch();
        }
    }
}
