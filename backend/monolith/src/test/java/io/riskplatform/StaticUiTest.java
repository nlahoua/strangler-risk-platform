package io.riskplatform;

import io.riskplatform.common.ResponseHeadersFilter;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Product app in the container (ADR-0005): if a UI directory is configured, the process serves the UI under /, the
 * API answers unchanged, unknown paths stay 404 as JSON. Real HTTP requests, so that the start page (welcome page)
 * and the filter chain run exactly as in the container.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = "spring.web.resources.static-locations=classpath:/test-ui/")
class StaticUiTest {

    @Autowired
    private TestRestTemplate http;

    @Test
    void rootServesTheAppWithoutCaching() {
        ResponseEntity<String> r = http.getForEntity("/", String.class);
        assertThat(r.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(r.getBody()).contains("TEST-UI");
        assertThat(r.getHeaders().getCacheControl()).isEqualTo("no-cache");
        assertSecurityHeaders(r.getHeaders());
    }

    @Test
    void hashedAssetsAreCachedLong() {
        ResponseEntity<String> r = http.getForEntity("/assets/app-test.js", String.class);
        assertThat(r.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(r.getHeaders().getCacheControl()).contains("immutable");
    }

    @Test
    void apiStillAnswersAndCarriesTheSameHeaders() {
        ResponseEntity<String> r = http.getForEntity("/api/partner-compliance/monitoring", String.class);
        assertThat(r.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertSecurityHeaders(r.getHeaders());
    }

    @Test
    void unknownPathIsJson404() {
        ResponseEntity<String> r = http.getForEntity("/gibt-es-nicht.js", String.class);
        assertThat(r.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(r.getBody()).contains("\"error\"");
    }

    private static void assertSecurityHeaders(HttpHeaders h) {
        assertThat(h.getFirst("Content-Security-Policy")).isEqualTo(ResponseHeadersFilter.CSP);
        assertThat(h.getFirst("X-Content-Type-Options")).isEqualTo("nosniff");
        assertThat(h.getFirst("X-Frame-Options")).isEqualTo("SAMEORIGIN");
        assertThat(h.getFirst("Referrer-Policy")).isEqualTo("strict-origin-when-cross-origin");
        assertThat(h.getFirst("X-Robots-Tag")).isEqualTo("noindex, nofollow");
        assertThat(h.getFirst(ResponseHeadersFilter.INSTANCE_HEADER)).matches("[0-9a-f]{8}");
    }
}
