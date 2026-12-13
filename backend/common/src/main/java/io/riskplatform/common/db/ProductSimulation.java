package io.riskplatform.common.db;

import java.util.List;
import java.util.random.RandomGenerator;

/**
 * Simulation of one product (ADR-0006): a tick loads the data set from the product's own database, advances it with
 * the product's business logic and stores it. The {@link SimulationEngine} calls the tick inside a transaction and
 * logs the returned events.
 */
public interface ProductSimulation {

    /** Time scale for display, e.g. "1 Takt = 1 Geschäftstag" (one tick = one business day). */
    String timeScale();

    /**
     * One simulation tick.
     *
     * @param tick   sequence number of the tick (persisted in the database, so a restart continues from there)
     * @param random randomness of this tick (derived from the seed and the tick number, hence reproducible)
     * @return the events of this tick (may be empty)
     */
    List<ActivityLog.Event> tick(long tick, RandomGenerator random);
}
