package io.riskplatform.platform;

import io.riskplatform.common.NotFoundException;
import io.riskplatform.common.db.DatabaseInfoService;
import io.riskplatform.common.db.SimulationEngine;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.SpringBootVersion;
import org.springframework.context.ApplicationContext;
import org.springframework.stereotype.Service;
import org.springframework.web.servlet.mvc.method.RequestMappingInfo;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;

import java.lang.management.ManagementFactory;
import java.lang.management.MemoryUsage;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.HexFormat;
import java.util.List;
import java.util.concurrent.ThreadLocalRandom;
import java.util.function.Supplier;

/**
 * Operational data of the running process. Products and endpoints are counted from the registered request mappings,
 * not hard-wired: in the monolith there are ten products, in a product service exactly one.
 */
@Service
public class PlatformService {

    public static final String APPLICATION = "Risk-Plattform (Demonstrator)";
    private static final String API_PREFIX = "/api/";
    private static final String PLATFORM_SEGMENT = "platform";

    private final Supplier<List<String>> apiPaths;
    private final Clock clock;
    private final Instant startedAt;
    /** Identifier of this process (random per start) - shows in the dashboard which products share a process. */
    private final String instance;

    /** Database and simulation of the product (ADR-0006); not present in the monolith. */
    private Supplier<DatabaseInfoService.Info> database = () -> null;
    private Supplier<SimulationEngine.Info> simulation = () -> null;

    @Autowired
    public PlatformService(ApplicationContext context, ObjectProvider<DatabaseInfoService> database,
                           ObjectProvider<SimulationEngine> simulation) {
        this(() -> mappedPaths(context.getBean("requestMappingHandlerMapping", RequestMappingHandlerMapping.class)),
                Clock.systemUTC(),
                Instant.ofEpochMilli(ManagementFactory.getRuntimeMXBean().getStartTime()));
        this.database = () -> {
            DatabaseInfoService db = database.getIfAvailable();
            return db == null ? null : db.info();
        };
        this.simulation = () -> {
            SimulationEngine sim = simulation.getIfAvailable();
            return sim == null ? null : sim.info();
        };
    }

    /** For tests: fixed paths, fixed clock, fixed start time. */
    PlatformService(Supplier<List<String>> apiPaths, Clock clock, Instant startedAt) {
        this.apiPaths = apiPaths;
        this.clock = clock;
        this.startedAt = startedAt.truncatedTo(ChronoUnit.SECONDS);
        this.instance = HexFormat.of().toHexDigits(ThreadLocalRandom.current().nextInt());
    }

    /** Identifier of this process (random per start). */
    public String instance() {
        return instance;
    }

    private static List<String> mappedPaths(RequestMappingHandlerMapping mapping) {
        return mapping.getHandlerMethods().keySet().stream()
                .map(RequestMappingInfo::getPatternValues)
                .flatMap(java.util.Set::stream)
                .toList();
    }

    /** Business API paths; generic paths such as /api/{product}/service-info do not count as a separate product. */
    private List<String> apiEndpoints() {
        return apiPaths.get().stream()
                .filter(p -> p.startsWith(API_PREFIX))
                .filter(p -> !firstSegment(p).startsWith("{"))
                .distinct()
                .toList();
    }

    private static String firstSegment(String path) {
        return path.substring(API_PREFIX.length()).split("/")[0];
    }

    /** Product identifiers (path segment after /api/) running in this process - sorted. */
    public List<String> productsInProcess() {
        return apiEndpoints().stream()
                .map(PlatformService::firstSegment)
                .filter(segment -> !segment.isEmpty() && !segment.equals(PLATFORM_SEGMENT))
                .distinct()
                .sorted()
                .toList();
    }

    public PlatformInfo info() {
        MemoryUsage heap = ManagementFactory.getMemoryMXBean().getHeapMemoryUsage();
        return new PlatformInfo(APPLICATION, String.valueOf(Runtime.version().feature()),
                majorMinor(SpringBootVersion.getVersion()), startedAt.toString(), uptimeSeconds(),
                productsInProcess().size(), apiEndpoints().size(), toMb(heap.getUsed()), toMb(heap.getMax()));
    }

    /**
     * Operational data from the perspective of one product. If a product is requested that does not run in this process,
     * the process answers with 404 - the gateway only forwards what the process actually serves.
     */
    public ServiceInfo serviceInfo(String product) {
        List<String> products = productsInProcess();
        if (!products.contains(product)) {
            throw new NotFoundException("Produkt „" + product + "“ läuft nicht in diesem Prozess.");
        }
        MemoryUsage heap = ManagementFactory.getMemoryMXBean().getHeapMemoryUsage();
        return new ServiceInfo(product, ProductCatalog.name(product),
                products.size() > 1 ? ServiceInfo.MONOLITH : ServiceInfo.SERVICE, instance, products,
                apiEndpoints().size(), String.valueOf(Runtime.version().feature()),
                majorMinor(SpringBootVersion.getVersion()), startedAt.toString(), uptimeSeconds(),
                toMb(heap.getUsed()), toMb(heap.getMax()), database.get(), simulation.get());
    }

    private long uptimeSeconds() {
        return Math.max(0, Duration.between(startedAt, clock.instant()).getSeconds());
    }

    /** "3.5.16" → "3.5"; unknown → "3.x". */
    static String majorMinor(String version) {
        if (version == null || version.isBlank()) {
            return "3.x";
        }
        String[] parts = version.split("\\.");
        return parts.length >= 2 ? parts[0] + "." + parts[1] : version;
    }

    private static long toMb(long bytes) {
        return bytes < 0 ? -1 : Math.round(bytes / (1024.0 * 1024.0));
    }
}
