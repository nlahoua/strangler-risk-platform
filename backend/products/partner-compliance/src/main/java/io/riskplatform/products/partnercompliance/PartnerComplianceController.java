package io.riskplatform.products.partnercompliance;

import io.riskplatform.products.partnercompliance.PartnerComplianceDtos.AdvancedScreening;
import io.riskplatform.products.partnercompliance.PartnerComplianceDtos.Monitoring;
import io.riskplatform.products.partnercompliance.PartnerComplianceDtos.ScreeningResult;
import io.riskplatform.products.partnercompliance.PartnerComplianceDtos.Screening;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * Partner Screening - Partner Screening & Compliance (sanctions/PEP screening, German Supply Chain Act LkSG).
 */
@RestController
@RequestMapping("/api/partner-compliance")
public class PartnerComplianceController {

    private final PartnerComplianceService service;

    public PartnerComplianceController(PartnerComplianceService service) {
        this.service = service;
    }

    @GetMapping("/screenings")
    public List<ScreeningResult> screenings() {
        return service.screenings();
    }

    @GetMapping("/monitoring")
    public Monitoring monitoring() {
        return service.monitoring();
    }

    /** Example: {@code /screen?name=Shadow Trading Limited&country=GB}. */
    @GetMapping("/screen")
    public Screening screen(@RequestParam("name") String name, @RequestParam("country") String country) {
        return service.screen(name, country);
    }

    /**
     * Multi-metric advanced screening (OSA Damerau-Levenshtein, Jaro-Winkler, Token-Set, Kölner Phonetik).
     * Example: {@code /screen-advanced?name=Mustermann Max&country=DE}.
     */
    @GetMapping("/screen-advanced")
    public AdvancedScreening screenAdvanced(@RequestParam("name") String name,
                                            @RequestParam("country") String country) {
        return service.screenAdvanced(name, country);
    }
}
