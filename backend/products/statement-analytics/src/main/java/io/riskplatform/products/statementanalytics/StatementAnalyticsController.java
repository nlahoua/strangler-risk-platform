package io.riskplatform.products.statementanalytics;

import io.riskplatform.products.statementanalytics.StatementAnalyticsDtos.AltmanZResult;
import io.riskplatform.products.statementanalytics.StatementAnalyticsDtos.Analysis;
import io.riskplatform.products.statementanalytics.StatementAnalyticsDtos.BalanceAnalysis;
import io.riskplatform.products.statementanalytics.StatementAnalyticsDtos.Portfolio;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * Statement Analytics - SaaS balance sheet analysis (HGB/IFRS ratios + rating).
 */
@RestController
@RequestMapping("/api/statement-analytics")
public class StatementAnalyticsController {

    private final StatementAnalyticsService service;

    public StatementAnalyticsController(StatementAnalyticsService service) {
        this.service = service;
    }

    @GetMapping("/analyses")
    public List<BalanceAnalysis> analyses() {
        return service.analyses();
    }

    @GetMapping("/portfolio")
    public Portfolio portfolio() {
        return service.portfolio();
    }

    /**
     * Example: {@code /analyze?equity=4000000&totalAssets=10000000&ebit=1500000&interest=200000
     * &currentAssets=5000000&currentLiab=2000000}.
     */
    @GetMapping("/analyze")
    public Analysis analyze(@RequestParam("equity") double equity,
                            @RequestParam("totalAssets") double totalAssets,
                            @RequestParam("ebit") double ebit,
                            @RequestParam("interest") double interest,
                            @RequestParam("currentAssets") double currentAssets,
                            @RequestParam("currentLiab") double currentLiab) {
        return service.analyze(equity, totalAssets, ebit, interest, currentAssets, currentLiab);
    }

    /**
     * Altman Z''-Score, implied 1-year logistic PD, ICR modifier and exact closed-form equity injection ΔE.
     * Example: {@code /altman-z?equity=350000&totalAssets=6900000&ebit=-180000&interest=340000&currentAssets=2400000&currentLiab=3300000}.
     */
    @GetMapping("/altman-z")
    public AltmanZResult altmanZ(@RequestParam("equity") double equity,
                                 @RequestParam("totalAssets") double totalAssets,
                                 @RequestParam("ebit") double ebit,
                                 @RequestParam("interest") double interest,
                                 @RequestParam("currentAssets") double currentAssets,
                                 @RequestParam("currentLiab") double currentLiab,
                                 @RequestParam(value = "retainedEarnings", required = false) Double retainedEarnings) {
        return service.altmanZ(equity, totalAssets, ebit, interest, currentAssets, currentLiab, retainedEarnings);
    }
}
