package io.riskplatform.products.suretybonds;

import io.riskplatform.products.suretybonds.SuretyBondsDtos.Issue;
import io.riskplatform.products.suretybonds.SuretyBondsDtos.Portfolio;
import io.riskplatform.products.suretybonds.SuretyBondsDtos.Surety;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * Core Surety Bonds - surety bond lifecycle (application → review → policy issuance → digital certificate).
 */
@RestController
@RequestMapping("/api/surety-bonds")
public class SuretyBondsController {

    private final SuretyBondsService service;

    public SuretyBondsController(SuretyBondsService service) {
        this.service = service;
    }

    @GetMapping("/sureties")
    public List<Surety> sureties() {
        return service.sureties();
    }

    @GetMapping("/portfolio")
    public Portfolio portfolio() {
        return service.portfolio();
    }

    /** Example: {@code /issue?principal=Musterbau GmbH&amount=400000&termMonths=24}; unknown principal → 404. */
    @GetMapping("/issue")
    public Issue issue(@RequestParam("principal") String principal,
                       @RequestParam("amount") double amount,
                       @RequestParam("termMonths") int termMonths) {
        return service.issue(principal, amount, termMonths);
    }
}
