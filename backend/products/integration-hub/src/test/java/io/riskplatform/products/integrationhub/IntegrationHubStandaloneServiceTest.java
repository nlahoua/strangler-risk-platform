package io.riskplatform.products.integrationhub;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.web.servlet.MockMvc;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The product module starts on its own as a standalone service: only Core Integration Hub is on the classpath, so the process
 * serves only Core Integration Hub - with the same entry point as the monolith and no additional code.
 */
@SpringBootTest
@AutoConfigureMockMvc
class IntegrationHubStandaloneServiceTest {

    @Autowired
    private MockMvc mvc;

    @Test
    void servesOnlyItsOwnProduct() throws Exception {
        mvc.perform(get("/api/integration-hub/topology")).andExpect(status().isOk());
        mvc.perform(get("/api/integration-hub/service-info"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.deployment").value("SERVICE"))
                .andExpect(jsonPath("$.productsInProcess.length()").value(1))
                .andExpect(jsonPath("$.productsInProcess[0]").value("integration-hub"));
        mvc.perform(get("/api/statement-analytics/portfolio")).andExpect(status().isNotFound());
        mvc.perform(get("/api/statement-analytics/service-info")).andExpect(status().isNotFound());
    }
}
