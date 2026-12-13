package io.riskplatform.common.db;

import io.riskplatform.common.NotFoundException;
import io.riskplatform.common.Params;
import io.riskplatform.platform.PlatformService;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * Latest events of a product, e.g. {@code /api/partner-compliance/activity?limit=20} (ADR-0006). In the product container they come
 * from its own database; the monolith has no database and no simulation - there the result is an empty list with
 * source {@code IN_MEMORY}. Same code in both deployment modes.
 */
@RestController
public class ActivityController {

    /** Response: data source and events, newest first. */
    public record Activity(String product, String source, List<ActivityLog.Entry> events) {}

    private final PlatformService platform;
    private final ObjectProvider<ActivityLog> log;

    public ActivityController(PlatformService platform, ObjectProvider<ActivityLog> log) {
        this.platform = platform;
        this.log = log;
    }

    @GetMapping("/api/{product}/activity")
    public Activity activity(@PathVariable String product, @RequestParam(value = "limit", defaultValue = "20") int limit) {
        if (!platform.productsInProcess().contains(product)) {
            throw new NotFoundException("Produkt „" + product + "“ läuft nicht in diesem Prozess.");
        }
        int n = Params.range("limit", limit, 1, 100);
        ActivityLog activity = log.getIfAvailable();
        return activity == null
                ? new Activity(product, "IN_MEMORY", List.of())
                : new Activity(product, "DATABASE", activity.latest(n));
    }
}
