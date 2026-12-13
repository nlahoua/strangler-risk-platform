package io.riskplatform.products.statementanalytics;

import io.riskplatform.common.db.ActivityLog.Event;
import io.riskplatform.common.db.ProductSimulation;
import io.riskplatform.products.statementanalytics.StatementAnalyticsDtos.BalanceSheet;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.random.RandomGenerator;

/** Data set of Statement Analytics in its own database (ADR-0006). Table: {@code financial_statement}. */
@Component
@ConditionalOnProperty(name = "platform.db.enabled", havingValue = "true")
public class JdbcStatementAnalyticsStore implements StatementAnalyticsStore, ProductSimulation {

    private final JdbcClient jdbc;

    public JdbcStatementAnalyticsStore(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public Data load() {
        return new Data(jdbc.sql("select company, industry, fiscal_year, equity, total_assets, ebit, interest, current_assets, "
                        + "current_liab, processing_minutes, seed from financial_statement order by position")
                .query((rs, i) -> new StatementInput(rs.getString(1), rs.getString(2), rs.getInt(3),
                        new BalanceSheet(rs.getDouble(4), rs.getDouble(5), rs.getDouble(6), rs.getDouble(7), rs.getDouble(8),
                                rs.getDouble(9)), rs.getInt(10), rs.getBoolean(11))).list());
    }

    void save(Data data) {
        jdbc.sql("delete from financial_statement").update();
        int pos = 0;
        for (StatementInput s : data.statements()) {
            BalanceSheet b = s.balance();
            jdbc.sql("insert into financial_statement (position, company, industry, fiscal_year, equity, total_assets, ebit, "
                            + "interest, current_assets, current_liab, processing_minutes, seed) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
                    .params(pos++, s.company(), s.industry(), s.fiscalYear(), b.equity(), b.totalAssets(), b.ebit(), b.interest(),
                            b.currentAssets(), b.currentLiab(), s.processingMinutes(), s.seed()).update();
        }
    }

    @Override
    public String timeScale() {
        return "1 Takt = 1 Eingang in der Bilanzanalyse";
    }

    @Override
    public List<Event> tick(long tick, RandomGenerator random) {
        StatementAnalyticsSimulation.Step step = StatementAnalyticsSimulation.step(load(), tick, random);
        if (!step.events().isEmpty()) {
            save(step.data());
        }
        return step.events();
    }
}
