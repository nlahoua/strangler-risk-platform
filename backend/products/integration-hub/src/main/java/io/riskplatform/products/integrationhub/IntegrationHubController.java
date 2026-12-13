package io.riskplatform.products.integrationhub;

import io.riskplatform.products.integrationhub.IntegrationHubDtos.Integration;
import io.riskplatform.products.integrationhub.IntegrationHubDtos.Topology;
import io.riskplatform.products.integrationhub.IntegrationHubDtos.Transformation;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * Core Integration Hub - Core Integration Hub (SAP IDoc → Core Risk → credit bureau).
 */
@RestController
@RequestMapping("/api/integration-hub")
public class IntegrationHubController {

    private final IntegrationHubService service;

    public IntegrationHubController(IntegrationHubService service) {
        this.service = service;
    }

    @GetMapping("/integrations")
    public List<Integration> integrations() {
        return service.integrations();
    }

    @GetMapping("/topology")
    public Topology topology() {
        return service.topology();
    }

    /**
     * Example: {@code /transform?debtorNo=DE-1001&name=Handel Nord GmbH&amount=120000&provider=Creditreform};
     * {@code provider} is optional (default: Creditreform).
     */
    @GetMapping("/transform")
    public Transformation transform(@RequestParam("debtorNo") String debtorNo,
                                    @RequestParam("name") String name,
                                    @RequestParam("amount") double amount,
                                    @RequestParam(value = "provider", required = false) String provider) {
        return service.transform(debtorNo, name, amount, provider);
    }
}
