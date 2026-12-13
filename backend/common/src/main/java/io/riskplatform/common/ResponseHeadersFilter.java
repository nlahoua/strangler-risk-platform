package io.riskplatform.common;

import io.riskplatform.platform.PlatformService;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;

/**
 * Headers on every response of the process - API and UI of the product app (ADR-0005).
 * <p>
 * A product container is also reachable without the gateway (overlay {@code deploy/docker-compose.direct.yml}), so it
 * sets the same security headers as the gateway itself. Behind the gateway, Nginx hides them and sets its own, so
 * that none appears twice. {@code X-Service-Instance} names the process that answered: this is how the app checks
 * that UI and API come from the same container.
 * <p>
 * UI caching: files under {@code /assets/} carry a hash in their name and may be cached for a long time; the entry
 * page never is, so that a new image takes effect immediately.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
public class ResponseHeadersFilter extends OncePerRequestFilter {

    /** Same policy as in the gateway (frontend/nginx-headers.conf). */
    public static final String CSP = "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; "
            + "script-src 'self'; frame-ancestors 'self'";
    public static final String INSTANCE_HEADER = "X-Service-Instance";

    private final PlatformService platform;

    public ResponseHeadersFilter(PlatformService platform) {
        this.platform = platform;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        response.setHeader("Content-Security-Policy", CSP);
        response.setHeader("X-Content-Type-Options", "nosniff");
        response.setHeader("X-Frame-Options", "SAMEORIGIN");
        response.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
        response.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
        response.setHeader("X-Robots-Tag", "noindex, nofollow");
        response.setHeader(INSTANCE_HEADER, platform.instance());
        String path = request.getRequestURI();
        if (path.startsWith("/assets/")) {
            response.setHeader("Cache-Control", "public, max-age=31536000, immutable");
        } else if (path.equals("/") || path.equals("/index.html")) {
            response.setHeader("Cache-Control", "no-cache");
        }
        chain.doFilter(request, response);
    }
}
