package io.riskplatform;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.autoconfigure.flyway.FlywayAutoConfiguration;
import org.springframework.boot.autoconfigure.jdbc.DataSourceAutoConfiguration;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/**
 * Risk Platform platform (simulation) - shared entry point for the monolith and all product services.
 * <p>
 * Each product is a separate Maven module with the package {@code io.riskplatform.products.*}. The classpath alone
 * decides which products a process serves: the monolith includes all ten modules, a product service exactly one.
 * The product code is identical in both deployment modes.
 * <p>
 * Database per product (ADR-0006): Spring Boot's DataSource and Flyway auto-configuration are disabled so that the
 * monolith starts without a database. Product containers with {@code platform.db.enabled=true} get their pool and
 * migrations from {@code io.riskplatform.common.db.DatabaseConfig}.
 */
@SpringBootApplication(exclude = {DataSourceAutoConfiguration.class, FlywayAutoConfiguration.class})
public class PlatformApplication {

    public static void main(String[] args) {
        SpringApplication.run(PlatformApplication.class, args);
    }

    /** Allows the React dev UI (localhost:5173) to call the API during development. */
    @Configuration
    static class WebConfig implements WebMvcConfigurer {
        @Override
        public void addCorsMappings(CorsRegistry registry) {
            registry.addMapping("/api/**").allowedOrigins("http://localhost:5173");
        }
    }
}
