package io.riskplatform.products.defaultscoring;

import io.riskplatform.products.defaultscoring.DefaultScoringDtos.Portfolio;
import io.riskplatform.products.defaultscoring.DefaultScoringDtos.Prediction;
import io.riskplatform.products.defaultscoring.DefaultScoringDtos.PredictionResult;
import io.riskplatform.products.defaultscoring.DefaultScoringDtos.RiskCapitalResult;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * Default Risk AI - AI platform: default prediction from payment experiences (explainable AI).
 */
@RestController
@RequestMapping("/api/default-scoring")
public class DefaultScoringController {

    private final DefaultScoringService service;

    public DefaultScoringController(DefaultScoringService service) {
        this.service = service;
    }

    @GetMapping("/predictions")
    public List<Prediction> predictions() {
        return service.predictions();
    }

    @GetMapping("/portfolio")
    public Portfolio portfolio() {
        return service.portfolio();
    }

    /** Example: {@code /predict?daysPastDue=45&cancellations=5&lateRatio=0.6}. */
    @GetMapping("/predict")
    public PredictionResult predict(@RequestParam("daysPastDue") double daysPastDue,
                                    @RequestParam("cancellations") int cancellations,
                                    @RequestParam("lateRatio") double lateRatio) {
        return service.predict(daysPastDue, cancellations, lateRatio);
    }

    /**
     * Basel III IRB Vasicek capital model &amp; Antithetic-Variates Gaussian Copula Monte-Carlo tail-risk simulation.
     * Example: {@code /risk-capital?confidence=0.999&scenarios=10000&lgd=0.45&maturityYears=2.5}.
     */
    @GetMapping("/risk-capital")
    public RiskCapitalResult riskCapital(
            @RequestParam(value = "confidence", defaultValue = "0.999") double confidence,
            @RequestParam(value = "scenarios", defaultValue = "10000") int scenarios,
            @RequestParam(value = "lgd", defaultValue = "0.45") double lgd,
            @RequestParam(value = "maturityYears", defaultValue = "2.5") double maturityYears) {
        return service.riskCapital(confidence, scenarios, lgd, maturityYears);
    }
}
