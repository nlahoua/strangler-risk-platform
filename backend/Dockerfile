# One recipe for both deployment modes (selected by the build target):
#   target: monolith (default)  -> modular monolith with all ten products, without UI
#   target: service             -> one product as a standalone service with its own UI (ADR-0005)
#                                  build args: JAR=products/<product>/target/<product>-exec.jar, UI=<product>
#                                  additional build context "frontend" (docker-compose.yml: additional_contexts)
# The build stages are the same for all images; Docker builds them once and reuses them from the cache. For the
# monolith, the UI stage is not built at all.
# Java (ADR-0004): the code is compiled once for Java 17. The monolith (as-is) runs it on the Java 17 runtime; every
# carved-out product service runs the identical bytecode on the Java 21 LTS runtime - the first step of the Java
# migration, taken per product together with the container cut.

# Build stage: one Maven reactor build for all modules (the tests run in CI)
FROM maven:3.9-eclipse-temurin-17 AS build
WORKDIR /app
COPY . .
RUN --mount=type=cache,target=/root/.m2 mvn -B -q -DskipTests package

# UI stage: build all ten product apps (one bundle each in dist-apps/<product>/) and check their isolation
FROM node:20-alpine AS ui
WORKDIR /ui
COPY --from=frontend package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund
COPY --from=frontend app.html tsconfig.json ./
COPY --from=frontend scripts ./scripts
COPY --from=frontend src ./src
RUN node scripts/build-apps.mjs && node scripts/check-app-isolation.mjs

# Runtime bases: slim JRE images, run as a non-root user - Java 17 for the monolith, Java 21 for the product services
FROM eclipse-temurin:17-jre AS runtime-17
WORKDIR /app
RUN useradd --system --uid 10001 --no-create-home --shell /usr/sbin/nologin app
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=75 -XX:+ExitOnOutOfMemoryError"
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "app.jar"]

FROM eclipse-temurin:21-jre AS runtime-21
WORKDIR /app
RUN useradd --system --uid 10001 --no-create-home --shell /usr/sbin/nologin app
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=75 -XX:+ExitOnOutOfMemoryError"
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "app.jar"]

# Product service: the service JAR of one product and exactly its own UI, on the Java 21 runtime
FROM runtime-21 AS service
ARG JAR
ARG UI
RUN test -n "${JAR}" -a -n "${UI}" || (echo "Build-Argumente JAR und UI fehlen" >&2 && exit 1)
COPY --from=build /app/${JAR} app.jar
COPY --from=ui /ui/dist-apps/${UI}/ /app/ui/
# Spring Boot serves the UI from this directory (/ -> index.html, /assets/...)
ENV SPRING_WEB_RESOURCES_STATIC_LOCATIONS=file:/app/ui/
USER app

# Monolith (default target, last stage): all ten product modules, no product UI, on the as-is Java 17 runtime
FROM runtime-17 AS monolith
COPY --from=build /app/monolith/target/app.jar app.jar
USER app
