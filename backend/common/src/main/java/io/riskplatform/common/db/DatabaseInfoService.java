package io.riskplatform.common.db;

import com.zaxxer.hikari.HikariDataSource;
import com.zaxxer.hikari.HikariPoolMXBean;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.MigrationInfo;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

/**
 * Operational data of the product database for {@code service-info} (ADR-0006): container, hosting class, engine, TLS,
 * schema version, size, rows per table, ping and pool. Cached for at most 5 s; {@code status=DOWN} on failure.
 */
@Service
@ConditionalOnProperty(name = "platform.db.enabled", havingValue = "true")
public class DatabaseInfoService {

    /** Rows of one table. */
    public record TableRows(String name, long rows) {}

    /** Connection pool: active, idle and maximum connections. */
    public record Pool(int active, int idle, int max) {}

    /**
     * Operational data of the database.
     *
     * @param container     container name, e.g. "CloudHosting_partner-compliance-db"
     * @param hosting       ON_PREMISES or CLOUD_HOSTING (simulated)
     * @param location      label of the location (simulated)
     * @param status        UP or DOWN
     */
    public record Info(String container, String hosting, String location, String status, String engine, Boolean tls,
                       String tlsVersion, String schemaVersion, Long sizeBytes, Double latencyMs, List<TableRows> tables,
                       Pool pool, Instant checkedAt) {}

    private static final long CACHE_MS = 5_000;

    private final JdbcClient jdbc;
    private final HikariDataSource dataSource;
    private final Flyway flyway;
    private final String container;
    private final String hosting;
    private final Clock clock = Clock.systemUTC();
    private volatile Info cached;
    private volatile long cachedAt;

    public DatabaseInfoService(JdbcClient jdbc, HikariDataSource dataSource, Flyway flyway,
                               @Value("${platform.db.container:}") String container,
                               @Value("${platform.db.hosting:ON_PREMISES}") String hosting) {
        this.jdbc = jdbc;
        this.dataSource = dataSource;
        this.flyway = flyway;
        this.container = container;
        this.hosting = hosting;
    }

    public static String location(String hosting) {
        return "CLOUD_HOSTING".equals(hosting) ? "Cloud-Region EU (simuliert)" : "Rechenzentrum (simuliert)";
    }

    public synchronized Info info() {
        long now = clock.millis();
        if (cached != null && now - cachedAt < CACHE_MS) {
            return cached;
        }
        cached = load();
        cachedAt = now;
        return cached;
    }

    private Info load() {
        Instant at = clock.instant();
        Pool pool = pool();
        try {
            long t0 = System.nanoTime();
            jdbc.sql("select 1").query(Integer.class).single();
            double latency = Math.round((System.nanoTime() - t0) / 10_000.0) / 100.0;
            String version = jdbc.sql("select version()").query(String.class).single();
            String engine = version.replaceFirst("^(PostgreSQL [0-9.]+).*$", "$1");
            List<Object[]> ssl = jdbc.sql("select ssl, version from pg_stat_ssl where pid = pg_backend_pid()")
                    .query((rs, i) -> new Object[]{rs.getBoolean(1), rs.getString(2)}).list();
            boolean tls = !ssl.isEmpty() && (Boolean) ssl.get(0)[0];
            String tlsVersion = tls ? (String) ssl.get(0)[1] : null;
            long size = jdbc.sql("select pg_database_size(current_database())").query(Long.class).single();
            List<TableRows> tables = new ArrayList<>();
            for (String table : jdbc.sql("select table_name from information_schema.tables where table_schema = ? "
                            + "and table_type = 'BASE TABLE' and table_name <> 'flyway_schema_history' order by table_name")
                    .param(DatabaseConfig.SCHEMA).query(String.class).list()) {
                // Table names come from the catalog, never from a request
                long rows = jdbc.sql("select count(*) from " + DatabaseConfig.SCHEMA + ".\"" + table + "\"").query(Long.class).single();
                tables.add(new TableRows(table, rows));
            }
            MigrationInfo current = flyway.info().current();
            return new Info(container, hosting, location(hosting), "UP", engine, tls, tlsVersion,
                    current == null ? null : current.getVersion().getVersion(), size, latency, tables, pool, at);
        } catch (RuntimeException e) {
            return new Info(container, hosting, location(hosting), "DOWN", null, null, null, null, null, null,
                    List.of(), pool, at);
        }
    }

    private Pool pool() {
        HikariPoolMXBean mx = dataSource.getHikariPoolMXBean();
        return mx == null ? new Pool(0, 0, dataSource.getMaximumPoolSize())
                : new Pool(mx.getActiveConnections(), mx.getIdleConnections(), dataSource.getMaximumPoolSize());
    }
}
