package io.riskplatform.products.loanorigination;

import io.riskplatform.products.loanorigination.LoanOriginationDtos.Decision;
import io.riskplatform.products.loanorigination.LoanOriginationDtos.Pipeline;
import io.riskplatform.products.loanorigination.LoanOriginationDtos.StpDecision;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * Core Loan Origination - STP credit decision (BPMN workflow, fully automated).
 */
@RestController
@RequestMapping("/api/loan-origination")
public class LoanOriginationController {

    private final LoanOriginationService service;

    public LoanOriginationController(LoanOriginationService service) {
        this.service = service;
    }

    @GetMapping("/decisions")
    public List<StpDecision> decisions() {
        return service.decisions();
    }

    @GetMapping("/pipeline")
    public Pipeline pipeline() {
        return service.pipeline();
    }

    /** Example: {@code /decide?amount=250000&rating=A&collateral=0.8}. */
    @GetMapping("/decide")
    public Decision decide(@RequestParam("amount") double amount,
                           @RequestParam("rating") String rating,
                           @RequestParam("collateral") double collateral) {
        return service.decide(amount, rating, collateral);
    }
}
