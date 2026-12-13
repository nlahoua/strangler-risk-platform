package io.riskplatform.products.poscredit;

import io.riskplatform.products.poscredit.PosCreditDtos.Check;
import io.riskplatform.products.poscredit.PosCreditDtos.PosDecision;
import io.riskplatform.products.poscredit.PosCreditDtos.Sites;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * Core POS Credit - POS credit check (construction site limit, instant decision).
 */
@RestController
@RequestMapping("/api/pos-credit")
public class PosCreditController {

    private final PosCreditService service;

    public PosCreditController(PosCreditService service) {
        this.service = service;
    }

    @GetMapping("/pos")
    public List<PosDecision> pos() {
        return service.pos();
    }

    @GetMapping("/sites")
    public Sites sites() {
        return service.sites();
    }

    /** Example: {@code /check?site=Baustelle Nord&amount=4500}; unknown site → 404. */
    @GetMapping("/check")
    public Check check(@RequestParam("site") String site, @RequestParam("amount") double amount) {
        return service.check(site, amount);
    }
}
