package io.riskplatform;

import io.riskplatform.common.db.ActivityLog;
import io.riskplatform.common.db.DatabaseConfig;
import io.riskplatform.common.db.ProductSimulation;
import io.riskplatform.common.db.SimulationEngine;
import io.riskplatform.products.defaultscoring.DefaultScoringStartbestand;
import io.riskplatform.products.defaultscoring.JdbcDefaultScoringStore;
import io.riskplatform.products.poscredit.PosCreditStartbestand;
import io.riskplatform.products.poscredit.JdbcPosCreditStore;
import io.riskplatform.products.creditunderwriting.CreditUnderwritingStartbestand;
import io.riskplatform.products.creditunderwriting.JdbcCreditUnderwritingStore;
import io.riskplatform.products.integrationhub.IntegrationHubStartbestand;
import io.riskplatform.products.integrationhub.JdbcIntegrationHubStore;
import io.riskplatform.products.loanorigination.LoanOriginationStartbestand;
import io.riskplatform.products.loanorigination.JdbcLoanOriginationStore;
import io.riskplatform.products.tradecredit.TradeCreditStartbestand;
import io.riskplatform.products.tradecredit.JdbcTradeCreditStore;
import io.riskplatform.products.suretybonds.SuretyBondsStartbestand;
import io.riskplatform.products.suretybonds.JdbcSuretyBondsStore;
import io.riskplatform.products.syndicatedesk.SyndicateDeskStartbestand;
import io.riskplatform.products.syndicatedesk.JdbcSyndicateDeskStore;
import io.riskplatform.products.statementanalytics.StatementAnalyticsStartbestand;
import io.riskplatform.products.statementanalytics.JdbcStatementAnalyticsStore;
import io.riskplatform.products.partnercompliance.JdbcPartnerComplianceStore;
import io.riskplatform.products.partnercompliance.PartnerComplianceStartbestand;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.utility.DockerImageName;

import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.Statement;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.function.Function;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Product databases against real PostgreSQL 17 (ADR-0006, T-1): a separate database for each of the ten products,
 * Flyway migrations, seed data and equality with the in-memory data set (J-5), persisted simulation ticks.
 * Plus one run of the clock with event log and retention.
 */
@Testcontainers
class ProductDatabasesTest {

    @Container
    static final PostgreSQLContainer<?> PG = new PostgreSQLContainer<>(
            DockerImageName.parse("postgres:17.12-alpine").asCompatibleSubstituteFor("postgres"));

    private static DataSource database(String name) throws Exception {
        String db = name.replace('-', '_');
        try (Connection c = PG.createConnection(""); Statement s = c.createStatement()) {
            s.execute("drop database if exists " + db);
            s.execute("create database " + db);
        }
        // One reused connection: the test runs via host.docker.internal, where opening connections is expensive
        SingleConnectionDataSource ds = new SingleConnectionDataSource(
                PG.getJdbcUrl().replaceFirst("/[^/?]+(\\?|$)", "/" + db + "$1"), PG.getUsername(), PG.getPassword(), true);
        ds.setSchema(DatabaseConfig.SCHEMA);
        return ds;
    }

    private static <S, D> void check(String slug, Function<JdbcClient, S> create, D start, Function<S, D> load) throws Exception {
        DataSource ds = database(slug);
        DatabaseConfig.migrations(ds, slug).migrate();
        JdbcClient jdbc = JdbcClient.create(ds);
        S store = create.apply(jdbc);
        // J-5: seed data in the database = seed data in memory (hence also the same read models)
        assertThat(load.apply(store)).as(slug + ": Startbestand").isEqualTo(start);
        // Simulation ticks are stored and read back
        ProductSimulation sim = (ProductSimulation) store;
        List<ActivityLog.Event> events = new ArrayList<>();
        for (long tick = 1; tick <= 40; tick++) {
            events.addAll(sim.tick(tick, new java.util.SplittableRandom(tick)));
        }
        assertThat(events).as(slug + ": Ereignisse nach 40 Takten").isNotEmpty();
        assertThat(load.apply(store)).as(slug + ": Bestand nach der Simulation").isNotEqualTo(start);
        // A second migrate changes nothing (seed data exactly once)
        assertThat(DatabaseConfig.migrations(ds, slug).migrate().migrationsExecuted).isZero();
    }

    @Test
    void everyProductMigratesSeedsEquallyAndPersistsSimulation() throws Exception {
        check("partner-compliance", JdbcPartnerComplianceStore::new, PartnerComplianceStartbestand.data(), JdbcPartnerComplianceStore::load);
        check("trade-credit", JdbcTradeCreditStore::new, TradeCreditStartbestand.data(), JdbcTradeCreditStore::load);
        check("pos-credit", JdbcPosCreditStore::new, PosCreditStartbestand.data(), JdbcPosCreditStore::load);
        check("loan-origination", JdbcLoanOriginationStore::new, LoanOriginationStartbestand.data(), JdbcLoanOriginationStore::load);
        check("credit-underwriting", JdbcCreditUnderwritingStore::new, CreditUnderwritingStartbestand.data(), JdbcCreditUnderwritingStore::load);
        check("surety-bonds", JdbcSuretyBondsStore::new, SuretyBondsStartbestand.data(), JdbcSuretyBondsStore::load);
        check("integration-hub", JdbcIntegrationHubStore::new, IntegrationHubStartbestand.data(), JdbcIntegrationHubStore::load);
        check("statement-analytics", JdbcStatementAnalyticsStore::new, StatementAnalyticsStartbestand.data(), JdbcStatementAnalyticsStore::load);
        check("default-scoring", JdbcDefaultScoringStore::new, DefaultScoringStartbestand.data(), JdbcDefaultScoringStore::load);
        check("syndicate-desk", JdbcSyndicateDeskStore::new, SyndicateDeskStartbestand.data(), JdbcSyndicateDeskStore::load);
    }

    @Test
    void engineLogsEventsKeepsTheTickAndAppliesRetention() throws Exception {
        DataSource ds = database("engine-test");
        DatabaseConfig.migrations(ds, "partner-compliance").migrate();
        JdbcClient jdbc = JdbcClient.create(ds);
        ActivityLog log = new ActivityLog(jdbc);
        TransactionTemplate tx = new TransactionTemplate(new DataSourceTransactionManager(ds));
        SimulationEngine engine = new SimulationEngine(jdbc, tx, log, new JdbcPartnerComplianceStore(jdbc), new SimpleMeterRegistry(),
                "partner-compliance", true, 10, 2026);
        for (int i = 0; i < 25; i++) {
            engine.runOnce();
        }
        assertThat(jdbc.sql("select tick from simulation_state").query(Long.class).single()).isEqualTo(25L);
        assertThat(engine.info().tick()).isEqualTo(25L);
        long logged = jdbc.sql("select count(*) from activity").query(Long.class).single();
        assertThat(logged).isPositive().isEqualTo(engine.info().eventsSinceStart());
        // Retention: at most 2,000 rows
        List<ActivityLog.Event> many = new ArrayList<>();
        for (int i = 0; i < 2_100; i++) {
            many.add(ActivityLog.Event.info("TEST", "Test " + i));
        }
        log.append(many, Instant.now());
        log.purge(Instant.now());
        assertThat(jdbc.sql("select count(*) from activity").query(Long.class).single()).isEqualTo((long) ActivityLog.MAX_ROWS);
        assertThat(log.latest(5)).hasSize(5).first().satisfies(e -> assertThat(e.title()).isEqualTo("Test 2099"));
    }
}
