import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Target of the /api proxy in the dev server: locally the Spring Boot backend on port 8080 by default,
// switchable via VITE_API_TARGET (e.g. to the running Nginx container: http://localhost:5173).
const apiTarget = process.env.VITE_API_TARGET ?? 'http://localhost:8080'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': apiTarget,
      // only useful with VITE_API_TARGET pointing at the gateway ("Netzwerk" page: live state of Prometheus and Grafana)
      '/prometheus': apiTarget,
      '/grafana': apiTarget,
      // KI-Auditor (telemetry airlock): status and audit report as behind the gateway
      '/ki-auditor': apiTarget
    }
  }
})
