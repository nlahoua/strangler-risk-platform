package io.riskplatform.products.statementanalytics;

import io.riskplatform.products.statementanalytics.StatementAnalyticsDtos.BalanceSheet;

import java.util.List;

/**
 * Data set of Statement Analytics (ADR-0006): analyzed annual financial statements, the latest one per company. In memory in the
 * monolith, in "CloudHosting_statement-analytics-db" in the product container.
 */
public interface StatementAnalyticsStore {

    record StatementInput(String company, String industry, int fiscalYear, BalanceSheet balance, int processingMinutes,
                          boolean seed) {}

    record Data(List<StatementInput> statements) {}

    Data load();
}
