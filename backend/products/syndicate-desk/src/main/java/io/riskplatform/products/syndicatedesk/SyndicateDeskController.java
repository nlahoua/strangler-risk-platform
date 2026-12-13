package io.riskplatform.products.syndicatedesk;

import io.riskplatform.products.syndicatedesk.SyndicateDeskDtos.Allocation;
import io.riskplatform.products.syndicatedesk.SyndicateDeskDtos.AllocationResult;
import io.riskplatform.products.syndicatedesk.SyndicateDeskDtos.OptimizationResult;
import io.riskplatform.products.syndicatedesk.SyndicateDeskDtos.Portfolio;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * Multi-Insurer Desk - Syndicate Trade Credit Desk (multi-insurer management).
 */
@RestController
@RequestMapping("/api/syndicate-desk")
public class SyndicateDeskController {

    private final SyndicateDeskService service;

    public SyndicateDeskController(SyndicateDeskService service) {
        this.service = service;
    }

    @GetMapping("/allocations")
    public List<Allocation> allocations() {
        return service.allocations();
    }

    @GetMapping("/portfolio")
    public Portfolio portfolio() {
        return service.portfolio();
    }

    /** Example: {@code /allocate?totalLimit=1000000}. */
    @GetMapping("/allocate")
    public AllocationResult allocate(@RequestParam("totalLimit") double totalLimit) {
        return service.allocateAdditional(totalLimit);
    }

    /**
     * Convex quadratic concentration-penalized syndicate optimization via 80-iteration KKT dual bisection.
     * Example: {@code /optimize?totalLimit=1000000&riskAversion=50}.
     */
    @GetMapping("/optimize")
    public OptimizationResult optimize(
            @RequestParam("totalLimit") double totalLimit,
            @RequestParam(value = "riskAversion", defaultValue = "50.0") double riskAversion) {
        return service.optimize(totalLimit, riskAversion);
    }
}
