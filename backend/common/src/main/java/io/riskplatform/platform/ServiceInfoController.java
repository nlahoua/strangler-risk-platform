package io.riskplatform.platform;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

/**
 * Operational data per product under the product's own path, e.g. {@code /api/integration-hub/service-info}.
 * <p>
 * Because the path belongs to the product, the request reaches - through the gateway (Nginx) - exactly the process
 * that serves the product, whether that is the monolith or its own container. This lets the dashboard show live how
 * the platform is sliced.
 */
@RestController
public class ServiceInfoController {

    private final PlatformService service;

    public ServiceInfoController(PlatformService service) {
        this.service = service;
    }

    @GetMapping("/api/{product}/service-info")
    public ServiceInfo serviceInfo(@PathVariable String product) {
        return service.serviceInfo(product);
    }
}
