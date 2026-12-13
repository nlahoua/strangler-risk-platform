package io.riskplatform.common.db;

import com.zaxxer.hikari.HikariDataSource;
import org.flywaydb.core.Flyway;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.core.simple.JdbcClient;

import javax.sql.DataSource;

/**
 * Database per product (ADR-0006) - active only with {@code platform.db.enabled=true}. docker-compose.yml sets this for
 * the product containers; the monolith stays without a database (as-is state) and never loads this configuration.
 * <p>
 * Spring Boot's own DataSource and Flyway auto-configuration is disabled in {@code PlatformApplication}: otherwise it
 * would require a database in the monolith as well. Pool and migrations are created explicitly here.
 */
@Configuration
@ConditionalOnProperty(name = "platform.db.enabled", havingValue = "true")
public class DatabaseConfig {

    private static final Logger LOG = LoggerFactory.getLogger(DatabaseConfig.class);
    /** Schema of the app role in every product database (deploy/db/init). */
    public static final String SCHEMA = "app";

    @Bean(destroyMethod = "close")
    public HikariDataSource dataSource(@Value("${spring.datasource.url}") String url,
                                       @Value("${spring.datasource.username}") String user,
                                       @Value("${spring.datasource.password}") String password,
                                       @Value("${platform.db.product}") String product) {
        HikariDataSource ds = new HikariDataSource();
        ds.setPoolName("db-" + product);
        ds.setJdbcUrl(url);
        ds.setUsername(user);
        ds.setPassword(password);
        ds.setSchema(SCHEMA);
        // Small and fail-fast: if the database goes down, the API answers with 503 after at most 2 s
        ds.setMaximumPoolSize(5);
        ds.setMinimumIdle(1);
        ds.setConnectionTimeout(2_000);
        ds.setValidationTimeout(1_000);
        // The pool starts even if the database is briefly unreachable; Flyway waits below with retries
        ds.setInitializationFailTimeout(-1);
        return ds;
    }

    /** Schema migrations: shared tables (events, simulation state) and the product's own tables. */
    @Bean
    public Flyway flyway(DataSource dataSource, @Value("${platform.db.product}") String product) {
        Flyway flyway = migrations(dataSource, product);
        try {
            flyway.migrate();
        } catch (RuntimeException e) {
            LOG.error("Datenbank von „{}“ nicht erreichbar oder Migration fehlgeschlagen – der Container startet neu: {}",
                    product, e.getMessage());
            throw e;
        }
        return flyway;
    }

    /** Flyway for one product; also used by the integration tests. */
    public static Flyway migrations(DataSource dataSource, String product) {
        return Flyway.configure()
                .dataSource(dataSource)
                .schemas(SCHEMA)
                .defaultSchema(SCHEMA)
                .locations("classpath:db/migration/common", "classpath:db/migration/" + product.replace('-', '_'))
                .connectRetries(30)
                .load();
    }

    @Bean
    public JdbcClient jdbcClient(DataSource dataSource, Flyway flyway) {
        // Depends on flyway: allow queries only after the migrations have run
        return JdbcClient.create(dataSource);
    }
}
