package io.riskplatform.products.tradecredit;

import io.riskplatform.products.tradecredit.TradeCreditDtos.CreditDecision;
import io.riskplatform.products.tradecredit.TradeCreditDtos.Evaluation;
import io.riskplatform.products.tradecredit.TradeCreditDtos.Portfolio;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * Core Risk Industry &amp; Trade - credit check + credit limit (real-time scoring).
 * Returns simulated data (no real credit bureau calls).
 */
@RestController
@RequestMapping("/api/trade-credit")
public class TradeCreditController {

    private final TradeCreditService service;

    public TradeCreditController(TradeCreditService service) {
        this.service = service;
    }

    @GetMapping("/credit-limits")
    public List<CreditDecision> creditLimits() {
        return service.creditLimits();
    }

    @GetMapping("/portfolio")
    public Portfolio portfolio() {
        return service.portfolio();
    }

    /** Example: {@code /evaluate?revenue=5000000&score=92&daysOverdue=0}. */
    @GetMapping("/evaluate")
    public Evaluation evaluate(@RequestParam("revenue") double revenue,
                               @RequestParam("score") int score,
                               @RequestParam("daysOverdue") int daysOverdue) {
        return service.evaluate(revenue, score, daysOverdue);
    }
}
