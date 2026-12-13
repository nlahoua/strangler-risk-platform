package io.riskplatform.products.creditunderwriting;

import io.riskplatform.products.creditunderwriting.CreditUnderwritingDtos.Policy;
import io.riskplatform.products.creditunderwriting.CreditUnderwritingDtos.Result;
import io.riskplatform.products.creditunderwriting.CreditUnderwritingDtos.Underwriting;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * Core Credit Underwriting - underwriting / straight-through policy processing.
 */
@RestController
@RequestMapping("/api/credit-underwriting")
public class CreditUnderwritingController {

    private final CreditUnderwritingService service;

    public CreditUnderwritingController(CreditUnderwritingService service) {
        this.service = service;
    }

    @GetMapping("/policies")
    public List<Policy> policies() {
        return service.policies();
    }

    @GetMapping("/underwriting")
    public Underwriting underwriting() {
        return service.underwriting();
    }

    /** Example: {@code /underwrite?requestedLimit=100000&buyerScore=85}. */
    @GetMapping("/underwrite")
    public Result underwrite(@RequestParam("requestedLimit") double requestedLimit,
                             @RequestParam("buyerScore") int buyerScore) {
        return service.underwrite(requestedLimit, buyerScore);
    }
}
