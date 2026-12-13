/** Behind the gateway the app lives under /apps/<slug>/; only then are dashboard and cockpit reachable. */
export const viaGateway = () => window.location.pathname.startsWith('/apps/')

/** Notice in the footer of every app (mandatory: synthetic data, not a real product UI). */
export const DISCLAIMER =
  'Illustrative Demo-Oberfläche mit synthetischen Daten – sie bildet keine reale Produktumgebung ab, sondern ein unabhängiges B2B-FinTech-Referenzportfolio. ' +
  'Genannte Auskunfteien und Versicherer sind öffentlich bekannte Integrationspartner; alle Unternehmen, Beträge und Kennzahlen sind frei erfunden.'
