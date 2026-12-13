package io.riskplatform;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.util.UriComponentsBuilder;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

/**
 * Product apps (ADR-0005), taking over a row from the work list: for every row of every read model, the compute
 * endpoint must answer with that row's values (status 200). The app passes the same fields to its core function
 * ({@code frontend/src/apps/<product>.tsx}).
 */
@SpringBootTest
@AutoConfigureMockMvc
class RowToComputeTest {

    @Autowired
    private MockMvc mvc;
    @Autowired
    private ObjectMapper json;

    private JsonNode read(String path) throws Exception {
        return json.readTree(mvc.perform(get(path)).andReturn().getResponse().getContentAsString());
    }

    private void everyRow(String readPath, String listField, String computePath, Function<JsonNode, Map<String, Object>> params)
            throws Exception {
        JsonNode root = read(readPath);
        JsonNode rows = listField == null ? root : root.get(listField);
        assertThat(rows.size()).as(readPath + " " + listField).isPositive();
        List<String> failed = new ArrayList<>();
        for (JsonNode row : rows) {
            UriComponentsBuilder b = UriComponentsBuilder.fromPath(computePath);
            params.apply(row).forEach(b::queryParam);
            // URI instead of String: MockMvc would encode a String again ("%20" would become "%2520")
            java.net.URI uri = b.encode().build().toUri();
            int status = mvc.perform(get(uri)).andReturn().getResponse().getStatus();
            if (status != 200) {
                failed.add(uri + " → " + status);
            }
        }
        assertThat(failed).as("Zeilen aus " + readPath + ", die " + computePath + " ablehnt").isEmpty();
    }

    private static Map<String, Object> p(Object... kv) {
        Map<String, Object> m = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) {
            m.put((String) kv[i], kv[i + 1]);
        }
        return m;
    }

    private static String num(JsonNode n) {
        return n.asText();
    }

    @Test
    void tradeCredit() throws Exception {
        everyRow("/api/trade-credit/portfolio", "debtors", "/api/trade-credit/evaluate",
                r -> p("revenue", num(r.get("revenue")), "score", num(r.get("score")), "daysOverdue", num(r.get("daysOverdue"))));
    }

    @Test
    void posCredit() throws Exception {
        everyRow("/api/pos-credit/sites", "sites", "/api/pos-credit/check",
                r -> p("site", r.get("site").asText(), "amount", "4500"));
    }

    @Test
    void loanOrigination() throws Exception {
        everyRow("/api/loan-origination/pipeline", "applications", "/api/loan-origination/decide",
                r -> p("amount", num(r.get("amount")), "rating", r.get("rating").asText(), "collateral", num(r.get("collateralRatio"))));
    }

    @Test
    void creditUnderwriting() throws Exception {
        everyRow("/api/credit-underwriting/underwriting", "applications", "/api/credit-underwriting/underwrite",
                r -> p("requestedLimit", num(r.get("requestedLimit")), "buyerScore", num(r.get("buyerScore"))));
    }

    @Test
    void suretyBonds() throws Exception {
        everyRow("/api/surety-bonds/portfolio", "sureties", "/api/surety-bonds/issue",
                r -> p("principal", r.get("principal").asText(), "amount", num(r.get("amount")), "termMonths", num(r.get("termMonths"))));
    }

    @Test
    void integrationHub() throws Exception {
        everyRow("/api/integration-hub/integrations", null, "/api/integration-hub/transform",
                r -> p("debtorNo", r.get("debtorNo").asText(), "name", r.get("customer").asText(),
                        "amount", num(r.get("exposure")), "provider", r.get("provider").asText()));
    }

    @Test
    void statementAnalytics() throws Exception {
        everyRow("/api/statement-analytics/portfolio", "companies", "/api/statement-analytics/analyze", r -> {
            JsonNode b = r.get("balance");
            return p("equity", num(b.get("equity")), "totalAssets", num(b.get("totalAssets")), "ebit", num(b.get("ebit")),
                    "interest", num(b.get("interest")), "currentAssets", num(b.get("currentAssets")), "currentLiab", num(b.get("currentLiab")));
        });
    }

    @Test
    void partnerCompliance() throws Exception {
        everyRow("/api/partner-compliance/monitoring", "partners", "/api/partner-compliance/screen",
                r -> p("name", r.get("name").asText(), "country", r.get("country").asText()));
    }

    @Test
    void defaultScoring() throws Exception {
        everyRow("/api/default-scoring/portfolio", "companies", "/api/default-scoring/predict",
                r -> p("daysPastDue", num(r.get("daysPastDue")), "cancellations", num(r.get("cancellations")), "lateRatio", num(r.get("lateRatio"))));
    }

    @Test
    void syndicateDesk() throws Exception {
        everyRow("/api/syndicate-desk/portfolio", "customers", "/api/syndicate-desk/allocate", r -> p("totalLimit", num(r.get("requiredLimit"))));
    }
}
