package io.riskplatform;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.web.servlet.MockMvc;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.greaterThanOrEqualTo;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class ApiIntegrationTest {

    @Autowired
    private MockMvc mvc;

    @ParameterizedTest
    @ValueSource(strings = {
            "/api/trade-credit/credit-limits", "/api/trade-credit/portfolio",
            "/api/pos-credit/pos", "/api/pos-credit/sites",
            "/api/loan-origination/decisions", "/api/loan-origination/pipeline",
            "/api/credit-underwriting/policies", "/api/credit-underwriting/underwriting",
            "/api/surety-bonds/sureties", "/api/surety-bonds/portfolio",
            "/api/integration-hub/integrations", "/api/integration-hub/topology",
            "/api/statement-analytics/analyses", "/api/statement-analytics/portfolio",
            "/api/partner-compliance/screenings", "/api/partner-compliance/monitoring",
            "/api/default-scoring/predictions", "/api/default-scoring/portfolio",
            "/api/syndicate-desk/allocations", "/api/syndicate-desk/portfolio"})
    void readEndpointsReturnJson(String path) throws Exception {
        mvc.perform(get(path)).andExpect(status().isOk())
                .andExpect(content().contentTypeCompatibleWith("application/json"));
    }

    @Test
    void largeAmountsAreWrittenInPlainNotation() throws Exception {
        mvc.perform(get("/api/syndicate-desk/portfolio"))
                .andExpect(status().isOk())
                .andExpect(content().string(containsString("\"requiredLimit\":13100000")))
                .andExpect(content().string(not(containsString("E7"))));
    }

    @Test
    void legacyCreditLimitsStillContainMusterbau() throws Exception {
        mvc.perform(get("/api/trade-credit/credit-limits"))
                .andExpect(status().isOk())
                .andExpect(content().string(containsString("Musterbau GmbH")))
                .andExpect(jsonPath("$[0].limit").value(460_000.0));
    }

    @Test
    void computeEndpointsHappyPath() throws Exception {
        mvc.perform(get("/api/trade-credit/evaluate").param("revenue", "8000000").param("score", "85")
                        .param("daysOverdue", "5"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.limit").value(642_222.22))
                .andExpect(jsonPath("$.approved").value(true));
        mvc.perform(get("/api/default-scoring/predict").param("daysPastDue", "45").param("cancellations", "5")
                        .param("lateRatio", "0.6"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.defaultProbability").value(0.7311))
                .andExpect(jsonPath("$.band").value("HIGH")).andExpect(jsonPath("$.humanReview").value(true))
                .andExpect(jsonPath("$.contributions[0].feature").value("daysPastDue"));
        mvc.perform(get("/api/pos-credit/check").param("site", "Baustelle Nord").param("amount", "4500"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.result").value("freigegeben"));
        mvc.perform(get("/api/loan-origination/decide").param("amount", "150000").param("rating", "B")
                        .param("collateral", "0.4"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.result").value("REVIEW"));
        mvc.perform(get("/api/credit-underwriting/underwrite").param("requestedLimit", "100000").param("buyerScore", "85"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.autoProcessed").value(true));
        mvc.perform(get("/api/surety-bonds/issue").param("principal", "Musterbau GmbH").param("amount", "400000")
                        .param("termMonths", "24"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.withinFacility").value(true));
        mvc.perform(get("/api/integration-hub/transform").param("debtorNo", "DE-1001").param("name", "Handel Nord GmbH")
                        .param("amount", "120000"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.agency.score").value(45))
                .andExpect(jsonPath("$.canonical.customer.id").value("DE-1001"));
        mvc.perform(get("/api/statement-analytics/analyze").param("equity", "4000000").param("totalAssets", "10000000")
                        .param("ebit", "1500000").param("interest", "200000").param("currentAssets", "5000000")
                        .param("currentLiab", "2000000"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.rating").value("A"))
                .andExpect(jsonPath("$.liquidity3rdDegree").value(2.5));
        mvc.perform(get("/api/partner-compliance/screen").param("name", "Shadow Trading Limited").param("country", "GB"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.matched").value(true))
                .andExpect(jsonPath("$.bestMatch.entry").value("Shadow Trading Ltd"));
        mvc.perform(get("/api/syndicate-desk/allocate").param("totalLimit", "1000000"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.covered").value(500_000.0));

        // 4 quantitative algorithm endpoints
        mvc.perform(get("/api/default-scoring/risk-capital"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.vasicek.totalEad").value(16_000_000.0))
                .andExpect(jsonPath("$.antitheticMc.varianceReductionRatio").value(org.hamcrest.Matchers.greaterThan(1.0)))
                .andExpect(jsonPath("$.stability.psi").value(org.hamcrest.Matchers.greaterThan(0.0)));
        mvc.perform(get("/api/partner-compliance/screen-advanced").param("name", "Mustermann Max").param("country", "DE"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.matched").value(true))
                .andExpect(jsonPath("$.status").value("HIT"))
                .andExpect(jsonPath("$.bestMatch.entry").value("Max Mustermann"))
                .andExpect(jsonPath("$.metrics.tokenSet").value(1.0))
                .andExpect(jsonPath("$.metrics.phoneticScore").value(1.0));
        mvc.perform(get("/api/statement-analytics/altman-z").param("equity", "350000").param("totalAssets", "6900000")
                        .param("ebit", "-180000").param("interest", "340000")
                        .param("currentAssets", "2400000").param("currentLiab", "3300000"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.zone").value("DISTRESS"))
                .andExpect(jsonPath("$.zScoreAfterInjection").value(org.hamcrest.Matchers.closeTo(5.85, 1e-9)));
        mvc.perform(get("/api/syndicate-desk/optimize").param("totalLimit", "1000000").param("riskAversion", "50"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.covered").value(500_000.0))
                .andExpect(jsonPath("$.kktResidual").value(org.hamcrest.Matchers.lessThan(1e-10)));
    }

    @Test
    void invalidInputGives400WithGermanMessage() throws Exception {
        mvc.perform(get("/api/default-scoring/predict").param("daysPastDue", "-1").param("cancellations", "0")
                        .param("lateRatio", "0.1"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Parameter „daysPastDue“ muss zwischen 0 und 365 liegen."));
        mvc.perform(get("/api/trade-credit/evaluate").param("revenue", "abc").param("score", "50")
                        .param("daysOverdue", "0"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value(containsString("ungültiges Format")));
        mvc.perform(get("/api/trade-credit/evaluate").param("revenue", "1000").param("score", "50"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Pflichtparameter „daysOverdue“ fehlt."));
        mvc.perform(get("/api/default-scoring/predict").param("daysPastDue", "1").param("cancellations", "2.5")
                        .param("lateRatio", "0.1"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value(containsString("ganze Zahl")));
        mvc.perform(get("/api/partner-compliance/screen").param("name", "A".repeat(81)).param("country", "DE"))
                .andExpect(status().isBadRequest());
        mvc.perform(get("/api/integration-hub/transform").param("debtorNo", "DE-1").param("name", "X")
                        .param("amount", "NaN"))
                .andExpect(status().isBadRequest());
        mvc.perform(get("/api/default-scoring/risk-capital").param("confidence", "0.5"))
                .andExpect(status().isBadRequest());
        mvc.perform(get("/api/default-scoring/risk-capital").param("scenarios", "100"))
                .andExpect(status().isBadRequest());
        mvc.perform(get("/api/partner-compliance/screen-advanced").param("name", "GmbH").param("country", "DE"))
                .andExpect(status().isBadRequest());
        mvc.perform(get("/api/statement-analytics/altman-z").param("equity", "500").param("totalAssets", "100")
                        .param("ebit", "10").param("interest", "1").param("currentAssets", "50").param("currentLiab", "10"))
                .andExpect(status().isBadRequest());
        mvc.perform(get("/api/syndicate-desk/optimize").param("totalLimit", "1000000").param("riskAversion", "0.5"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void unknownEntityGives404() throws Exception {
        mvc.perform(get("/api/pos-credit/check").param("site", "Baustelle West").param("amount", "100"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error").value("Baustelle „Baustelle West“ ist nicht bekannt."));
        mvc.perform(get("/api/surety-bonds/issue").param("principal", "Unbekannt AG").param("amount", "1000")
                        .param("termMonths", "12"))
                .andExpect(status().isNotFound());
        mvc.perform(get("/api/does-not-exist"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error").value("Endpunkt nicht gefunden."));
    }

    @Test
    void writeMethodsAreRejectedWithoutStackTrace() throws Exception {
        mvc.perform(post("/api/default-scoring/portfolio"))
                .andExpect(status().isMethodNotAllowed())
                .andExpect(content().string(not(containsString("Exception"))));
    }

    @Test
    void platformInfo() throws Exception {
        mvc.perform(get("/api/platform/info"))
                .andExpect(status().isOk())
                // Reports the JVM it runs on: 17 for the monolith image, 21 when the CI tests on JDK 21 (ADR-0004)
                .andExpect(jsonPath("$.javaVersion").value(String.valueOf(Runtime.version().feature())))
                .andExpect(jsonPath("$.springBoot").value("3.5"))
                .andExpect(jsonPath("$.products").value(10))
                .andExpect(jsonPath("$.endpoints").value(35))
                .andExpect(jsonPath("$.uptimeSeconds").value(greaterThanOrEqualTo(0)))
                .andExpect(jsonPath("$.startedAt").isString());
    }

    /** In the monolith, one process serves all ten products - every product reports the same instance. */
    @ParameterizedTest
    @ValueSource(strings = {"trade-credit", "integration-hub", "statement-analytics", "default-scoring", "syndicate-desk"})
    void serviceInfoReportsMonolith(String product) throws Exception {
        mvc.perform(get("/api/" + product + "/service-info"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.product").value(product))
                .andExpect(jsonPath("$.deployment").value("MONOLITH"))
                .andExpect(jsonPath("$.productsInProcess.length()").value(10))
                .andExpect(jsonPath("$.endpointsInProcess").value(35))
                .andExpect(jsonPath("$.instance").value(org.hamcrest.Matchers.matchesPattern("[0-9a-f]{8}")));
    }

    @Test
    void serviceInfoForUnknownProductIs404() throws Exception {
        mvc.perform(get("/api/unbekannt/service-info"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error").value(containsString("läuft nicht in diesem Prozess")));
    }
}
