# Docker + IntelliJ IDEA + Java „Hello World" — Schritt-für-Schritt

Diese Anleitung führt dich vollständig durch: Docker einrichten, IntelliJ installieren,
ein Java-Projekt mit Hello-World erstellen, Dockerfile schreiben und den Container lokal starten.

---

## Teil A — Docker einrichten

### A1. Docker installieren

| OS | Vorgehen |
|----|----------|
| **Windows/macOS** | [Docker Desktop](https://www.docker.com/products/docker-desktop/) herunterladen und installieren (WSL2 unter Windows wird automatisch eingerichtet). |
| **Linux** | `sudo apt-get install docker.io docker-compose-plugin` (Debian/Ubuntu) oder die offiziellen Docker-Engine-Pakete. |

### A2. Installation prüfen

```bash
docker --version          # z. B. "Docker version 27.x"
docker compose version    # z. B. "Docker Compose version v2.x"
docker run hello-world    # Test: lädt ein Test-Image und bestätigt die Installation
```

Erwartete Ausgabe bei Erfolg: `Hello from Docker!` mit Erläuterungstext.

---

## Teil B — IntelliJ IDEA einrichten

1. **Download:** [IntelliJ IDEA](https://www.jetbrains.com/idea/download/) — **Community** (kostenlos)
   reicht für Java/Spring; **Ultimate** für Spring-Boot-Assistenten (kostenpflichtig/Test).
2. **JDK 17 installieren** (falls nicht vorhanden):
   - IntelliJ bietet beim ersten Projektstart einen **„Download JDK"-Dialog** an.
   - Alternativ: [Eclipse Temurin JDK 17](https://adoptium.net/) installieren.
3. **Maven** ist in IntelliJ integriert (Bundled); ein separates `mvn` ist optional.
   - Prüfen: `java -version` → „openjdk version 17…".

---

## Teil C — Java-Projekt „Hello World" erstellen

### C1. Neues Projekt in IntelliJ

1. **File → New → Project**
2. Wähle: **Java**, JDK 17, Build-System **Maven**, Projektname z. B. `hello-world`.
3. Gruppe/Artefakt: `io.riskplatform` / `hello-world`.
4. **Create.**

### C2. Hello-World-Code

`src/main/java/io/riskplatform/HelloWorld.java`:

```java
package io.riskplatform;

public class HelloWorld {
    public static void main(String[] args) {
        System.out.println("Hello World from Risk Platform!");
    }
}
```

### C3. Lokal ausführen (ohne Docker)

- Rechtsklick auf `HelloWorld.java` → **Run 'HelloWorld.main()'**.
- Oder Terminal: `mvn -q compile exec:java -Dexec.mainClass=io.riskplatform.HelloWorld`.

---

## Teil D — Dockerfile & Container

### D1. Dockerfile anlegen (im Projekt-Root)

```dockerfile
# Build-Stufe: Maven + JDK 17 kompilieren
FROM maven:3.9-eclipse-temurin-17 AS build
WORKDIR /app
COPY pom.xml .
RUN mvn -q dependency:go-offline
COPY src ./src
RUN mvn -q clean package -DskipTests

# Laufzeit-Stufe: schlankes JRE-Image
FROM eclipse-temurin:17-jre
WORKDIR /app
COPY --from=build /app/target/hello-world-1.0-SNAPSHOT.jar app.jar
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "app.jar"]
```

> Hinweis: Der Multi-Stage-Build (`AS build` → Laufzeit) hält das finale Image klein.

### D2. Image bauen

```bash
cd hello-world
docker build -t risk-hello .
```

### D3. Container lokal starten

```bash
docker run --rm -p 8080:8080 risk-hello
```

- `--rm` entfernt den Container nach dem Stopp automatisch.
- `-p 8080:8080` verbindet Host-Port 8080 mit Container-Port 8080.

### D4. Testen

```bash
curl http://localhost:8080/hello   # bei Spring-Boot-Variante
```

---

## Teil E — Häufige Probleme

| Problem | Lösung |
|---------|--------|
| `docker: permission denied` (Linux) | `sudo usermod -aG docker $USER` + neu anmelden |
| Port 8080 belegt | `-p 8081:8080` verwenden |
| Build langsam | `mvn dependency:go-offline` im Base-Image-Layer nutzen |
| „Daemon nicht erreichbar" | Docker Desktop starten (Windows/macOS) |

---

## Nächste Schritte
- Spring-Boot-Variante (REST-Endpoint `/hello`) siehe [`apps/hello-world`](../../apps/hello-world/).
- Vollständige Docker-Compose-Orchestrierung: [`docker-compose.yml`](../../docker-compose.yml).
