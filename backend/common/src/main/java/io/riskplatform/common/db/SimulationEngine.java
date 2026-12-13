package io.riskplatform.common.db;

import io.micrometer.core.instrument.MeterRegistry;
import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.SplittableRandom;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicLong;

/**
 * Clock of the simulation in the product container (ADR-0006). Every tick is one transaction: read the state, advance
 * the product, log the events, apply retention. If the database is down, the tick is skipped and the next one tries
 * again. Writes only to the product's own database; the REST API stays read-only.
 */
@Component
@ConditionalOnProperty(name = "platform.db.enabled", havingValue = "true")
public class SimulationEngine {

    private static final Logger LOG = LoggerFactory.getLogger(SimulationEngine.class);

    /** Operational data of the simulation for {@code service-info}. */
    public record Info(boolean enabled, int intervalSeconds, long tick, long eventsSinceStart, Instant lastEventAt,
                       String timeScale) {}

    private final JdbcClient jdbc;
    private final TransactionTemplate tx;
    private final ActivityLog log;
    private final ProductSimulation simulation;
    private final MeterRegistry meters;
    private final String product;
    private final boolean enabled;
    private final int intervalSeconds;
    private final long seed;
    private final Clock clock = Clock.systemUTC();
    private final AtomicLong events = new AtomicLong();
    private volatile Instant lastEventAt;
    private volatile long lastTick;
    private ScheduledExecutorService executor;

    public SimulationEngine(JdbcClient jdbc, TransactionTemplate tx, ActivityLog log, ProductSimulation simulation,
                            MeterRegistry meters,
                            @Value("${platform.db.product}") String product,
                            @Value("${platform.simulation.enabled:true}") boolean enabled,
                            @Value("${platform.simulation.interval-seconds:10}") int intervalSeconds,
                            @Value("${platform.simulation.seed:2026}") long seed) {
        this.jdbc = jdbc;
        this.tx = tx;
        this.log = log;
        this.simulation = simulation;
        this.meters = meters;
        this.product = product;
        this.enabled = enabled;
        this.intervalSeconds = Math.max(1, intervalSeconds);
        this.seed = seed;
    }

    @EventListener(ApplicationReadyEvent.class)
    public void start() {
        if (!enabled) {
            LOG.info("Simulation für „{}“ ist abgeschaltet (platform.simulation.enabled=false)", product);
            return;
        }
        executor = Executors.newSingleThreadScheduledExecutor(r -> {
            Thread t = new Thread(r, "simulation-" + product);
            t.setDaemon(true);
            return t;
        });
        executor.scheduleWithFixedDelay(this::runSafely, intervalSeconds, intervalSeconds, TimeUnit.SECONDS);
        LOG.info("Simulation für „{}“ läuft alle {} s ({})", product, intervalSeconds, simulation.timeScale());
    }

    @PreDestroy
    public void stop() {
        if (executor != null) {
            executor.shutdownNow();
        }
    }

    private void runSafely() {
        try {
            runOnce();
        } catch (RuntimeException e) {
            // e.g. database briefly unreachable: skip the tick, the next one tries again
            LOG.warn("Simulationstakt für „{}“ ausgelassen: {}", product, e.getMessage());
        }
    }

    /** One tick in one transaction; public for tests. */
    public List<ActivityLog.Event> runOnce() {
        List<ActivityLog.Event> result = tx.execute(status -> {
            long tick = jdbc.sql("select tick from simulation_state where id = 1 for update")
                    .query(Long.class).single() + 1;
            List<ActivityLog.Event> ev = simulation.tick(tick, new SplittableRandom(seed * 1_000_003L + tick));
            Instant now = clock.instant();
            log.append(ev, now);
            log.purge(now);
            jdbc.sql("update simulation_state set tick = ?, updated_at = now() where id = 1").param(tick).update();
            lastTick = tick;
            return ev;
        });
        if (result != null && !result.isEmpty()) {
            events.addAndGet(result.size());
            lastEventAt = clock.instant();
            result.forEach(e -> meters.counter("platform.simulation.events", "product", product, "kind", e.kind()).increment());
        }
        return result == null ? List.of() : result;
    }

    public Info info() {
        return new Info(enabled, intervalSeconds, lastTick, events.get(), lastEventAt, simulation.timeScale());
    }
}
