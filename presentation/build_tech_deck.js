// Generates the technical perspective (for the technical lead) from the same sources as the dashboard and the
// management presentation:
//   analysis/output/baseline_results.json   as-is analysis, platform comparison, KPI catalog, roadmap
//   frontend/public/data/network.json       26 containers and 13 networks from docker-compose.yml
//   frontend/public/data/compliance.json    regulation: metrics L01-L09, audit findings, hosting
//   frontend/src/data/radar.ts              technology radar (35 entries)
//   cd presentation && npm run build:tech
const fs = require("fs");
const path = require("path");
const { postprocess } = require("./lib/postprocess");
const { THEME, X, HEX, W, ML, CW, HEAD, nf, pct, pctLt1, times, createDeck } = require("./lib/design");

const ROOT = path.resolve(__dirname, "..");
const read = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), "utf8"));
const D = read("analysis/output/baseline_results.json");
const NET = read("frontend/public/data/network.json");
const COMP = read("frontend/public/data/compliance.json");
const RADAR_SRC = fs.readFileSync(path.join(ROOT, "frontend/src/data/radar.ts"), "utf8");
const BLIPS = [...RADAR_SRC.matchAll(/nr: (\d+), name: '([^']+)', quadrant: '(\w+)', ring: '(\w+)'/g)]
  .map((m) => ({ nr: Number(m[1]), name: m[2], quadrant: m[3], ring: m[4] }));
if (BLIPS.length < 30) throw new Error(`Technologie-Radar: nur ${BLIPS.length} Einträge aus radar.ts gelesen`);

const OUT_DIR = path.join(__dirname, "output");
const OUT = path.join(OUT_DIR, "RiskPlatform_Technische_Perspektive.pptx");
const SLIDES_JSON = path.join(OUT_DIR, "slides-tech.json");

const deck = createDeck({
  title: "Enterprise Risk Platform — Cloud-Native Strangler Transformation – Technische Perspektive",
  subject: "Architektur, Plattform und Migrationsmechanik für die technische Leitung – Demonstrator mit synthetischen Daten",
});
const { pres, C, txt, box, square, arrow } = deck;

// ---------- Derived metrics ----------
const pv = Object.fromEntries(D.plattform_vergleich.map((p) => [p.kpi, p]));
const KPI = Object.fromEntries(D.kpi_katalog.map((k) => [k.kpi, k]));
const CATS = ["Performance", "Security", "Zuverlässigkeit", "Code-Qualität", "Test & DevOps"];
const redShare = (mods, cat) => {
  let red = 0, n = 0;
  mods.forEach((m) => { const k = m.kategorien[cat]; red += k.ROT; n += k.ROT + k.GELB + k["GRÜN"]; });
  return n ? red / n : 0;
};
const legacyMods = D.module.filter((m) => m.legacy);
const contMods = D.module.filter((m) => !m.legacy);
const debt = Object.fromEntries(CATS.map((c) => [c, { legacy: redShare(legacyMods, c), container: redShare(contMods, c) }]));
const deployX = pv.T03.container / pv.T03.legacy;
const buildX = pv.T04.legacy / pv.T04.container;
const cfrDown = (pv.T05.legacy - pv.T05.container) / pv.T05.legacy;
const mttrDown = (pv.R04.legacy - pv.R04.container) / pv.R04.legacy;
const p95Down = (pv.P01.legacy - pv.P01.container) / pv.P01.legacy;

const containers = NET.containers;
const nets = NET.networks.filter((n) => !n.overlay);
const pairNets = nets.filter((n) => n.kind === "pair");
const inGroup = (g) => containers.filter((c) => c.group === g);
const mb = (s) => parseInt(s, 10) * (/g$/i.test(s) ? 1024 : 1);
const IST = COMP.szenarien[0];
const L = IST.kpis;
const openAudit = COMP.audit.filter((a) => !a.geschlossen_am);
const dateDe = (iso) => (iso ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}` : "–");
const PRODUKTE = COMP.produkte;
const cloud = PRODUKTE.filter((p) => p.tls).length, onprem = PRODUKTE.length - cloud;
const RM = D.roadmap;
const JAVA_ROW = RM.querschnitt.find((q) => q.id === "JAVA");
const monthLabel = (m) => `${String(((m - 1) % 12) + 1).padStart(2, "0")}/${RM.start_jahr + Math.floor((m - 1) / 12)}`;
const exitText = RM.exit_kriterium.replace(/^Exit-Kriterium je Welle:\s*/, "").replace(/\.$/, "");
const ring = (id) => BLIPS.filter((b) => b.ring === id);
const SHORT_P = {
  "trade-credit": "Trade Credit", "pos-credit": "POS Credit", "loan-origination": "Loan Orig.", "credit-underwriting": "Credit UW",
  "surety-bonds": "Surety Bonds", "integration-hub": "Integr. Hub", "statement-analytics": "Statement Analytics", "partner-compliance": "Partner Screening", "default-scoring": "Default Risk AI", "syndicate-desk": "Multi-Insurer",
};
const modsOf = (names) => D.module.filter((m) => names.includes(m.produkt)).length;
const KERN = ["Core Trade Credit", "Core POS Credit", "Core Loan Origination", "Core Credit Underwriting", "Core Surety Bonds"];

// Oracle Java SE Support Roadmap (Premier/Extended Support)
const JAVA = { j17: ["09/2026", "09/2029"], j21: ["09/2028", "09/2031"], j25: ["09/2030", "09/2033"] };
// Measured with docker stats on 2026-11-19 after a little more than one day of uptime (README, section on resources)
const MESSUNG = { datum: "19.11.2026", gesamt: "≈ 2,7 GB", product: "198–228 MB", database: "15–22 MB", monolith: "231 MB", gateway: "14 MB", monitoring: "≈ 180 MB", auditor: "64 MB" };

// Target of a KPI from the catalog in short form, e.g. "≥ 80 %"
const SHORT_K = {
  T01: "Unit-Test-Coverage", T02: "Integrations-Coverage", T03: "Deploy-Frequenz", T04: "Build-Dauer", T05: "Change Failure Rate",
  S01: "Kritische CVEs", S02: "Veraltete Dependencies", S03: "SAST-Blocker", S04: "Secrets im Code", Q01: "Zyklomat. Komplexität",
  Q02: "Technical Debt Ratio", Q03: "Code-Duplikation", Q05: "Bugs (Blocker/Critical)", P01: "Antwortzeit P95", R01: "Verfügbarkeit",
  R02: "Fehlerrate", R04: "MTTR",
};
const unitOf = (k) => ({ Anzahl: "", Wert: "", Score: "", "Deploys/Woche": "/Woche", "%": " %" }[k.einheit] ?? ` ${k.einheit}`);
function target(id) {
  const k = KPI[id];
  if (k.soll === 0) return "0";
  if (k.einheit === "%" && k.soll === 100) return "100 %";
  return `${k.besser === "Hoch" ? "≥" : "≤"} ${nf(k.soll, k.soll % 1 ? 1 : 0)}${unitOf(k)}`;
}
const gate = (id) => [{ text: `${id} `, options: { bold: true, color: C.text2 } }, { text: `${SHORT_K[id]} ${target(id)}` }];

// Small building blocks of this deck
function numbered(s, n, x, y, size = 0.42, fill = C.text2) {
  s.addShape(pres.shapes.OVAL, { x, y, w: size, h: size, fill: { color: fill }, line: { type: "none" } });
  txt(s, String(n), { x, y, w: size, h: size, fontFace: HEAD, fontSize: size > 0.5 ? 20 : 15, color: "FFFFFF", align: "center", valign: "middle" });
}
function card(s, x, y, w, h, head, body, { fill = C.background2, headColor = C.text2, size = 12 } = {}) {
  box(s, x, y, w, h, fill, head);
  txt(s, [{ text: head, options: { bold: true, color: headColor, breakLine: true, fontSize: size + 1 } }, { text: body, options: { fontSize: size, color: HEX.ink2 } }],
    { x: x + 0.16, y: y + 0.1, w: w - 0.3, h: h - 0.18, paraSpaceAfter: 3 });
}
/** Bullet list with a bold lead-in per item: [["Lead-in:", "rest of the sentence"], ...]. */
const bullets = (items, size = 13) => items.flatMap(([lead, rest], j) => [
  { text: `${lead} `, options: { bold: true, color: C.text2, bullet: { indent: 14 }, fontSize: size } },
  { text: rest, options: { fontSize: size, breakLine: j < items.length - 1 } },
]);

// =====================================================================
// 1  Title
// =====================================================================
deck.sec("Einleitung");
{
  const s = deck.titleSlide({
    kicker: "TECHNISCHE PERSPEKTIVE · FÜR DIE TECHNISCHE LEITUNG",
    title: "Enterprise Risk Platform",
    subtitle: "Architektur, Plattform und Migrationsmechanik – wie die Zielarchitektur technisch trägt",
    meta: [
      { text: "Lahouague Nizar · Architektur-Referenzstudie, 2026", options: { breakLine: true, bold: true, color: HEX.onNavy } },
      { text: `Demonstrator mit ${containers.length} Containern in ${nets.length} Netzen und synthetischen Daten – Referenzarchitektur-Studie ohne reale Unternehmenskennzahlen` },
    ],
    manifestTitle: "Enterprise Risk Platform – Technische Perspektive: Architektur, Plattform und Migrationsmechanik",
  });
  // Motif: gateway, ten product containers with one database each, the monolith as fallback
  const gx = 8.55, gw = 4.0, tw = 0.68, gap = (gw - 5 * tw) / 4;
  box(s, gx, 1.45, gw, 0.5, HEX.navy2, "Gateway");
  txt(s, "Gateway · Strangler-Routing", { x: gx, y: 1.45, w: gw, h: 0.5, fontSize: 12, bold: true, color: "FFFFFF", align: "center", valign: "middle" });
  PRODUKTE.forEach((p, i) => {
    const x = gx + (i % 5) * (tw + gap), y = 2.3 + Math.floor(i / 5) * 1.25;
    s.addShape(pres.shapes.LINE, { x: x + tw / 2, y: y - 0.3, w: 0, h: 0.3, line: { color: "4A6286", width: 1 } });
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w: tw, h: 0.5, rectRadius: 0.05, fill: { color: X.accent1 }, line: { type: "none" }, objectName: `Container ${p.slug}` });
    txt(s, SHORT_P[p.slug], { x, y, w: tw, h: 0.5, fontSize: 8, bold: true, color: "FFFFFF", align: "center", valign: "middle" });
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: x + 0.08, y: y + 0.58, w: tw - 0.16, h: 0.26, rectRadius: 0.04, fill: { color: p.tls ? HEX.blueLight : HEX.stab }, line: { type: "none" }, objectName: `Datenbank ${p.slug}` });
  });
  box(s, gx, 4.9, gw, 0.42, X.accent2, "Monolith");
  txt(s, "Modularer Monolith · Rückfall je Produkt", { x: gx, y: 4.9, w: gw, h: 0.42, fontSize: 11, bold: true, color: "FFFFFF", align: "center", valign: "middle" });
  [[X.accent1, "Produkt-Container"], [HEX.blueLight, "DB Cloud · TLS"], [HEX.stab, "DB On-Prem"]].forEach(([c, label], i) => {
    const x = gx + i * 1.38;
    square(s, x, 5.58, 0.16, c);
    txt(s, label, { x: x + 0.22, y: 5.52, w: 1.15, h: 0.28, fontSize: 10, color: HEX.onNavy, valign: "middle" });
  });
  s.addNotes("Diese Perspektive richtet sich an die technische Leitung: Wie trägt die Zielarchitektur, wie läuft die Migration mechanisch, woran messen wir Qualität, und welche Entscheidungen braucht der Start? Alles, was hier gezeigt wird, läuft als Demonstrator – mit synthetischen Daten, aber echter Technik.");
}

// =====================================================================
// 2  Executive summary (technical)
// =====================================================================
{
  const td = debt["Test & DevOps"], cq = debt["Code-Qualität"], zu = debt["Zuverlässigkeit"];
  const s = deck.newSlide("INHALT_DATEN", {
    tracker: "Executive Summary",
    title: `Die technische Schuld liegt in der Änderungsfähigkeit, nicht im Betrieb – das Zielbild läuft bereits als Demonstrator mit ${containers.length} Containern`,
    quelle: `Quelle: Ist-Analyse-Arbeitsmappe, Stichtag KW ${D.meta.stichtag_kw}/2026 (Legacy ${legacyMods.length}, Container ${contMods.length} Module); docker-compose.yml und network.json; Roadmap ab M1 = Januar ${RM.start_jahr}`,
    notes: "Drei Botschaften für die technische Leitung: Erstens – der Laufbetrieb ist nicht das Problem, die Änderungsfähigkeit ist es: Tests, Pipeline, Code-Qualität. Zweitens – das Zielbild ist kein Foliensatz, es läuft: jedes Produkt im eigenen Container mit eigener Datenbank hinter einem Gateway mit Rückfall. Drittens – der Weg ist inkrementell und messbar.",
  });
  const rows = [
    ["Befund", `Legacy-Module sind in Test & DevOps zu ${pct(td.legacy)} und in Code-Qualität zu ${pct(cq.legacy)} rot, in der Zuverlässigkeit nur zu ${pct(zu.legacy)}. Containerisierte Module liefern ${times(deployX)} häufiger aus – bei ${times(buildX)} kürzeren Builds.`],
    ["Zielbild", `Ein Produkt = ein Container, eine Datenbank, eine Oberfläche (ADR-0002, ADR-0005, ADR-0006). Das Gateway leitet je Produkt an den Container, sonst an den Monolithen (ADR-0001) – lauffähig in ${containers.length} Containern und ${nets.length} Netzen.`],
    ["Weg", `Strangler-Fig je Modul in drei Wellen über ${RM.monate} Monate, Qualitäts-Gates aus dem KPI-Katalog in der Pipeline, Java 17 → 21 als Querschnitt bis ${monthLabel(JAVA_ROW.bis)}.`],
  ];
  rows.forEach(([label, body], i) => {
    const y = 1.9 + i * 1.6;
    numbered(s, i + 1, ML, y + 0.02);
    txt(s, label, { x: ML + 0.6, y: y + 0.05, w: 1.7, h: 0.4, fontSize: 15, bold: true, color: C.text2 });
    txt(s, body, { x: ML + 2.35, y: y + 0.05, w: 5.55, h: 1.45, fontSize: 14 });
  });
  box(s, 8.85, 1.9, 3.88, 4.7, C.background2, "Kennzahlen");
  [
    [pct(td.legacy), "der Test-&-DevOps-Messungen im Legacy-Betrieb sind rot"],
    [times(deployX), "höhere Deploy-Frequenz der containerisierten Produkte"],
    [`${containers.length} · ${nets.length}`, "Container und Netze – das Zielbild als lauffähiger Demonstrator"],
  ].forEach(([big, label], i) => {
    const y = 2.1 + i * 1.5;
    txt(s, big, { x: 9.15, y, w: 3.3, h: 0.7, fontFace: HEAD, fontSize: 36, color: C.text2 });
    txt(s, label, { x: 9.15, y: y + 0.72, w: 3.3, h: 0.6, fontSize: 12, color: HEX.ink2 });
  });
}

// =====================================================================
// 3  As-is architecture and technical debt
// =====================================================================
deck.sec("Architektur");
{
  const td = debt["Test & DevOps"];
  const s = deck.newSlide("INHALT_DATEN", {
    tracker: "Ist-Architektur · technische Schuld",
    title: `Legacy-Module sind in Test & DevOps zu ${pct(td.legacy)} rot, Container-Module zu ${pctLt1(td.container)} – die Schuld steckt in Pipeline, Tests und Code`,
    quelle: `Quelle: Ist-Analyse-Arbeitsmappe, Stichtag KW ${D.meta.stichtag_kw}/2026; Anteil roter Messungen je Dimension über alle KPIs der Module; Stack laut Produktkatalog (docs/products), teils Annahmen`,
    notes: "Die Schuld ist nicht gleich verteilt: Im Laufbetrieb liegen Legacy und Container nah beieinander, in Test & DevOps und Code-Qualität klafft die Lücke. Genau dort setzt die Migration an – nicht beim Austausch funktionierender Laufzeit, sondern bei Pipeline, Testautomatisierung und Entkopplung.",
  });
  txt(s, "Anteil roter KPI-Messungen je Dimension", { x: ML, y: 1.8, w: 6.9, h: 0.3, fontSize: 13, bold: true, color: C.text2 });
  s.addChart(pres.charts.BAR, [
    { name: `Legacy-Module (${legacyMods.length})`, labels: CATS, values: CATS.map((c) => debt[c].legacy) },
    { name: `Container-Module (${contMods.length})`, labels: CATS, values: CATS.map((c) => debt[c].container) },
  ], deck.chartBase({
    x: ML, y: 2.15, w: 6.9, h: 4.5, barDir: "bar", barGrouping: "clustered", chartColors: [X.accent2, X.accent1],
    showValue: true, dataLabelPosition: "outEnd", dataLabelFormatCode: "0 %", dataLabelFontBold: true,
    valAxisHidden: true, valAxisMinVal: 0, valAxisMaxVal: 1.08, catAxisOrientation: "maxMin", barGapWidthPct: 45,
    showLegend: true, legendPos: "t", catAxisLabelFontSize: 13,
  }));
  const stack = [
    [X.accent2, `Core-Kern · modularer Monolith · ${modsOf(KERN)} Module`, "Java 17, Spring, BPMN-Workflow-Engine; Oracle/MS SQL (revisionssicher); Oberflächen in GWT und Angular"],
    [X.accent2, `Core Integration Hub · Integrationsschicht · ${modsOf(["Core Integration Hub"])} Module`, "REST, SOAP, XML, MQ und SAP-Konnektoren zu 45+ Auskunfteien – On-Prem-Middleware"],
    [X.accent2, `Multi-Insurer Desk · VM-Hosting · ${modsOf(["Multi-Insurer Desk"])} Module`, "Core-Stack im mandantenfähigen Hosting, Kooperation mit Konsortialmakler"],
    [X.accent1, `Statement Analytics · Partner Screening · Default Risk AI · Kubernetes · ${contMods.length} Module`, "Java/Spring und React/TypeScript; Default Risk AI mit Python, MLOps und erklärbaren Modellen"],
  ];
  txt(s, "Ist-Stack je Cluster", { x: 7.85, y: 1.8, w: 4.88, h: 0.3, fontSize: 13, bold: true, color: C.text2 });
  stack.forEach(([color, head, body], i) => {
    const y = 2.2 + i * 1.12;
    box(s, 7.85, y, 4.88, 1.0, C.background2, head);
    box(s, 7.85, y, 0.08, 1.0, color, `${head} Kennung`);
    txt(s, [{ text: head, options: { bold: true, color: C.text2, breakLine: true, fontSize: 12 } }, { text: body, options: { fontSize: 11, color: HEX.ink2 } }],
      { x: 8.08, y: y + 0.08, w: 4.55, h: 0.86, paraSpaceAfter: 2 });
  });
}

// =====================================================================
// 4  Target architecture
// =====================================================================
{
  const s = deck.newSlide("INHALT", {
    tracker: "Zielarchitektur",
    title: "Ein Produkt = ein Container, eine Datenbank, eine Oberfläche – das Gateway entscheidet je Produkt, wer antwortet",
    quelle: `Quelle: docker-compose.yml und frontend/public/data/network.json (${containers.length} Container, ${nets.length} Netze); Entscheidungsvorlagen in docs/architecture/adr`,
    notes: "So sieht das Zielbild technisch aus – und so läuft es im Demonstrator: ein öffentlicher Zugang über das Gateway, je Produkt ein Container mit eigener Oberfläche und eigener Datenbank in einem eigenen Netz, der Monolith als Rückfall. Betrieb und KI-Auditor hängen daneben, ohne Zugang zu den Fachdaten.",
  });
  const dw = 8.6;
  box(s, ML, 1.85, dw, 0.42, HEX.tint2, "Zugang");
  txt(s, "Browser · Partner-Portale · Kunden-ERP (SAP) · Auskunfteien und Versicherer", { x: ML, y: 1.85, w: dw, h: 0.42, fontSize: 11, color: HEX.ink2, align: "center", valign: "middle" });
  arrow(s, ML + dw / 2, 2.29, 0, 0.2);
  box(s, ML, 2.5, dw, 0.62, C.text2, "Gateway");
  txt(s, [{ text: "Gateway (Nginx) ", options: { bold: true, color: "FFFFFF" } }, { text: "· /api/<produkt> → Container, Rückfall Monolith · /apps/<produkt>/ → Oberfläche aus dem Container · ein öffentlicher Port", options: { color: HEX.onNavy } }],
    { x: ML + 0.2, y: 2.5, w: dw - 0.4, h: 0.62, fontSize: 11, valign: "middle" });
  const tw = (dw - 9 * 0.1) / 10;
  PRODUKTE.forEach((p, i) => {
    const x = ML + i * (tw + 0.1);
    s.addShape(pres.shapes.LINE, { x: x + tw / 2, y: 3.12, w: 0, h: 0.28, line: { color: HEX.gray, width: 1 } });
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y: 3.4, w: tw, h: 0.62, rectRadius: 0.05, fill: { color: X.accent1 }, line: { type: "none" }, objectName: `Container ${p.slug}` });
    txt(s, [{ text: SHORT_P[p.slug], options: { bold: true, breakLine: true } }, { text: "API + UI", options: { fontSize: 8, color: "DCE9F9" } }],
      { x, y: 3.4, w: tw, h: 0.62, fontSize: 9, color: "FFFFFF", align: "center", valign: "middle" });
    s.addShape(pres.shapes.LINE, { x: x + tw / 2, y: 4.02, w: 0, h: 0.16, line: { color: HEX.gray, width: 1 } });
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: x + 0.06, y: 4.18, w: tw - 0.12, h: 0.42, rectRadius: 0.05, fill: { color: p.tls ? HEX.blueLight : HEX.stab }, line: { type: "none" }, objectName: `Datenbank ${p.slug}` });
    txt(s, [{ text: "DB", options: { bold: true, breakLine: true } }, { text: p.tls ? "TLS" : "ohne TLS", options: { fontSize: 7.5 } }],
      { x: x + 0.06, y: 4.18, w: tw - 0.12, h: 0.42, fontSize: 8.5, color: X.dk1, align: "center", valign: "middle" });
  });
  txt(s, `Je Produkt ein internes Paar-Netz Container ↔ Datenbank (ADR-0006) · ${cloud} × Cloud-Hosting mit TLS, ${onprem} × On-Premises ohne TLS (Feststellung F07)`,
    { x: ML, y: 4.68, w: dw, h: 0.3, fontSize: 10, color: HEX.muted });
  box(s, ML, 5.08, dw, 0.5, X.accent2, "Monolith");
  txt(s, [{ text: "Modularer Monolith (Ist) ", options: { bold: true } }, { text: "· beantwortet jedes Produkt, dessen Container nicht läuft – Strangler-Rückfall (ADR-0001)" }],
    { x: ML + 0.2, y: 5.08, w: dw - 0.4, h: 0.5, fontSize: 11, color: "FFFFFF", valign: "middle" });
  const rx = 9.45, rw = W - ML - rx;
  card(s, rx, 1.85, rw, 1.25, "Betrieb & Monitoring", "Actuator auf :8081 je Prozess → Prometheus (alle 5 s) → Grafana nur lesend; Lastgenerator für Messwerte", { size: 11 });
  card(s, rx, 3.2, rw, 1.25, "KI-Auditor · Airlock", "liest nur Metadaten im Netz backend; Online-LLM nur über llm-egress; keine Route zu den Datenbanken", { size: 11 });
  card(s, rx, 4.55, rw, 1.03, `${nets.length} Netze`, `edge (öffentlich), backend (intern), llm-egress und ${pairNets.length} Paar-Netze db-<produkt> (intern)`, { size: 11 });
  const adrs = [["ADR-0001", "Strangler-Fig"], ["ADR-0002", "Container-first"], ["ADR-0005", "Oberfläche + API je Produkt"], ["ADR-0006", "Datenbank je Service"], ["ADR-0003", "DB-Technologie (offen)"]];
  const aw = (CW - 4 * 0.12) / 5;
  adrs.forEach(([id, t], i) => {
    const x = ML + i * (aw + 0.12);
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y: 5.85, w: aw, h: 0.55, rectRadius: 0.08, fill: { color: "FFFFFF" }, line: { color: i === 4 ? X.accent4 : HEX.hair, width: 1 }, objectName: id });
    txt(s, [{ text: `${id} `, options: { bold: true, color: C.text2 } }, { text: t, options: { color: HEX.ink2 } }], { x: x + 0.12, y: 5.85, w: aw - 0.2, h: 0.55, fontSize: 11, valign: "middle" });
  });
}

// =====================================================================
// 5  Strangler fig mechanics
// =====================================================================
{
  const s = deck.newSlide("INHALT", {
    tracker: "Migrationsmechanik",
    title: "Strangler-Fig ohne Big Bang: Das Gateway schaltet je Produkt zwischen Container und Monolith um – ohne Neustart, jederzeit umkehrbar",
    quelle: "Quelle: frontend/nginx.conf (je Produkt eine Upstream-Gruppe: Container zuerst, Monolith als backup), ADR-0001; Exit-Kriterium aus analysis/roadmap_model.py",
    notes: "Das ist der Kern der Migrationsmechanik: Jedes Produkt hat am Gateway eine eigene Upstream-Gruppe. Läuft der Container, antwortet er; läuft er nicht, übernimmt der Monolith – ohne Neustart und ohne Wartungsfenster. Damit wird jede Umstellung umkehrbar, und wir migrieren Modul für Modul statt per Stichtag.",
  });
  const lw = 5.9;
  box(s, ML, 1.85, lw, 0.45, HEX.tint2, "Anfrage");
  txt(s, "Anfrage  GET /api/partner-compliance/…", { x: ML, y: 1.85, w: lw, h: 0.45, fontSize: 12, color: HEX.ink2, align: "center", valign: "middle", fontFace: "Consolas" });
  arrow(s, ML + lw / 2, 2.32, 0, 0.22);
  box(s, ML, 2.56, lw, 0.66, C.text2, "Upstream");
  txt(s, [{ text: "Gateway · Upstream je Produkt", options: { bold: true, breakLine: true, color: "FFFFFF" } }, { text: "Container zuerst, Monolith als backup – Namen werden laufend neu aufgelöst", options: { fontSize: 11, color: HEX.onNavy } }],
    { x: ML + 0.2, y: 2.56, w: lw - 0.4, h: 0.66, fontSize: 13, valign: "middle", align: "center" });
  const bw = (lw - 0.3) / 2;
  arrow(s, ML + bw / 2, 3.24, 0, 0.3);
  arrow(s, ML + bw + 0.3 + bw / 2, 3.24, 0, 0.3, HEX.gray, true);
  card(s, ML, 3.56, bw, 1.15, "Container läuft", "Der Produkt-Container antwortet – mit eigener Datenbank und eigener Oberfläche.", { fill: "DCE9F9", size: 11 });
  card(s, ML + bw + 0.3, 3.56, bw, 1.15, "Container gestoppt", "Der Monolith antwortet (Rückfall) – automatisch, ohne Neustart des Gateways.", { fill: "FBE3D8", size: 11 });
  box(s, ML, 4.95, lw, 1.6, C.text2, "Vorführung");
  txt(s, [
    { text: "Im Demonstrator vorführbar", options: { bold: true, color: "FFFFFF", breakLine: true, fontSize: 12 } },
    { text: "docker compose stop partner-compliance", options: { fontFace: "Consolas", color: "DCE9F9", breakLine: true } },
    { text: "→ Partner Screening antwortet weiter, jetzt aus dem Monolithen", options: { color: HEX.onNavy, breakLine: true } },
    { text: "docker compose --profile services up -d partner-compliance", options: { fontFace: "Consolas", color: "DCE9F9", breakLine: true } },
    { text: "→ der Container übernimmt wieder, sobald er gesund ist", options: { color: HEX.onNavy } },
  ], { x: ML + 0.25, y: 5.02, w: lw - 0.5, h: 1.48, fontSize: 11, valign: "middle", paraSpaceAfter: 2 });
  const steps = [
    ["API-Vertrag festschreiben", "Endpunkte und Antworten als Contract-Tests – der Monolith ist die Referenz"],
    ["Container-Image und Pipeline", "Build, Tests, Scans und Image je Modul – Blaupause aus Welle 1"],
    ["Routing über das Gateway", "Upstream mit Rückfall: umschalten ohne Big Bang, jederzeit zurück"],
    ["Daten übernehmen", "eigene Datenbank je Produkt (ADR-0006), Schema über Flyway, Bestand migriert"],
    ["Altfunktion abschalten", `erst wenn das Exit-Kriterium erfüllt ist: ${exitText}`],
  ];
  const sx = 6.85, sw = W - ML - sx;
  txt(s, "Fünf Schritte je Modul", { x: sx, y: 1.85, w: sw, h: 0.3, fontSize: 13, bold: true, color: C.text2 });
  steps.forEach(([h, t], i) => {
    const y = 2.28 + i * 0.86;
    numbered(s, i + 1, sx, y + 0.02, 0.4, C.accent1);
    txt(s, [{ text: h, options: { bold: true, color: C.text2, breakLine: true, fontSize: 13 } }, { text: t, options: { fontSize: 11.5, color: HEX.ink2 } }],
      { x: sx + 0.55, y, w: sw - 0.55, h: 0.82 });
  });
}

// =====================================================================
// 6  Data and isolation
// =====================================================================
{
  const f07 = COMP.audit.find((a) => a.feststellung_id === "F07");
  const s = deck.newSlide("INHALT_DATEN", {
    tracker: "Daten · Isolation",
    title: `Database per Service: ${PRODUKTE.length} Datenbanken in ${pairNets.length} internen Netzen – fällt eine aus, ist nur ihr Produkt betroffen`,
    quelle: "Quelle: ADR-0006; docker-compose.yml (Paar-Netze db-<produkt> mit internal: true); compliance.json (Hosting-Klassen, Feststellung F07) – Hosting im Demonstrator simuliert",
    notes: "Erst mit eigenen Daten ist ein Produkt wirklich eigenständig. Jede Datenbank hängt nur in ihrem Paar-Netz; nicht einmal das Gateway kommt heran. Der Preis ist bekannt: keine Joins über Produktgrenzen. Die Technologiefrage – Oracle/MS SQL oder PostgreSQL – ist bewusst offen und wird nach dem Inventar entschieden.",
  });
  const gw2 = 6.7, cw2 = (gw2 - 4 * 0.12) / 5, ch2 = 2.05;
  // Break long product names at a sensible point (the tiles are narrow)
  const BROKEN = {
    "Core Trade Credit": ["Core Trade", "Credit"],
    "Core POS Credit": ["Core POS", "Credit"],
    "Core Loan Origination": ["Core Loan", "Origination"],
    "Core Credit Underwriting": ["Core Credit", "Underwriting"],
    "Core Surety Bonds": ["Core Surety", "Bonds"],
    "Core Integration Hub": ["Core Integra-", "tion Hub"],
    "Statement Analytics": ["Statement", "Analytics"],
    "Partner Screening": ["Partner", "Screening"],
    "Multi-Insurer Desk": ["Multi-Insurer", "Desk"],
  };
  const nameRuns = (n) => (BROKEN[n] || [n]).map((t, k, a) => ({ text: t, options: { breakLine: k < a.length - 1 } }));
  PRODUKTE.forEach((p, i) => {
    const x = ML + (i % 5) * (cw2 + 0.12), y = 1.88 + Math.floor(i / 5) * (ch2 + 0.15);
    box(s, x, y, cw2, ch2, C.background2, p.name);
    txt(s, nameRuns(p.name), { x: x + 0.12, y: y + 0.1, w: cw2 - 0.16, h: 0.5, fontSize: 10.5, bold: true, color: C.text2 });
    txt(s, `Netz db-${p.slug}`, { x: x + 0.12, y: y + 0.62, w: cw2 - 0.2, h: 0.42, fontSize: 9, color: HEX.muted });
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: x + 0.1, y: y + 1.12, w: cw2 - 0.2, h: 0.8, rectRadius: 0.06, fill: { color: p.tls ? HEX.blueLight : "E3E1DA" }, line: { type: "none" }, objectName: `Datenbank ${p.slug}` });
    txt(s, [{ text: p.tls ? "Cloud-Hosting" : "On-Premises", options: { bold: true, breakLine: true } }, { text: p.tls ? "TLS erzwungen" : "ohne TLS", options: { color: p.tls ? X.dk1 : X.accent5 } }],
      { x: x + 0.14, y: y + 1.12, w: cw2 - 0.26, h: 0.8, fontSize: 9, color: X.dk1, valign: "middle" });
  });
  const rx = 7.65, rw = W - ML - rx;
  txt(s, bullets([
    ["Isolation im Netz:", "Jede Datenbank hängt nur in ihrem Paar-Netz – kein anderes Produkt, nicht einmal das Gateway, erreicht sie."],
    ["Rechte:", "Die App verbindet sich mit eigener Rolle ohne Administratorrechte; das Schema verwaltet Flyway."],
    ["Ausfall begrenzt:", `Fällt eine Datenbank aus, antwortet nur ihr Produkt mit HTTP 503 – die übrigen ${PRODUKTE.length - 1} laufen weiter.`],
    ["Preis:", "keine Joins über Produktgrenzen – Auswertungen über Ereignisse oder Replikation."],
    ["Offen (ADR-0003):", "Technologie – Oracle/MS SQL im Bestand, PostgreSQL für neue Dienste im Radar auf „Erproben“."],
    ["Lücke (F07):", `${onprem} On-Prem-Datenbanken ohne TLS – Frist ${dateDe(f07 && f07.frist)}.`],
  ], 12.5), { x: rx, y: 1.88, w: rw, h: 4.75, paraSpaceAfter: 7 });
}

// =====================================================================
// 7  Engineering metrics (DORA)
// =====================================================================
deck.sec("Engineering");
{
  const s = deck.newSlide("INHALT_DATEN", {
    tracker: "Engineering-Kennzahlen",
    title: `Die DORA-Kennzahlen trennen Legacy und Container um Faktoren – ${times(deployX)} häufigere Deploys, ${pct(cfrDown)} weniger fehlgeschlagene Änderungen`,
    quelle: `Quelle: Ist-Analyse-Arbeitsmappe, Stichtag KW ${D.meta.stichtag_kw}/2026; Median je Gruppe (Legacy ${legacyMods.length}, Container ${contMods.length} Module); Kennzahlen angelehnt an DORA`,
    notes: "Für die technische Leitung zählen die vier DORA-Kennzahlen plus Testabdeckung und Antwortzeit. Die rechte Spalte ist der eigentliche Punkt: Jede Zahl hat einen konkreten Hebel in der Pipeline oder im Betrieb – und jede wird zum Exit-Kriterium der Wellen.",
  });
  const fmt = (p, v) => {
    const u = p.einheit === "Deploys/Woche" ? "/Wo." : p.einheit === "%" ? " %" : ` ${p.einheit}`;
    return `${nf(v, p.kpi === "T03" ? 1 : 0)}${u}`;
  };
  const lever = {
    T03: [times(deployX) + " häufiger", "Trunk-basiert, kleine Änderungen, Deploy automatisiert aus der Pipeline"],
    T04: [times(buildX) + " schneller", "Build-Cache, parallele Tests, schlanke Basis-Images"],
    T05: [`−${pct(cfrDown)}`, "Contract-Tests, schrittweises Umschalten am Gateway, sofortiger Rückfall"],
    R04: [`−${pct(mttrDown)}`, "Health-Checks, Alarme aus Prometheus, Rückfall auf den Monolithen statt Hotfix unter Druck"],
    T01: [`+${nf((pv.T01.container - pv.T01.legacy))} Pp`, "Coverage-Gate in der Pipeline (JaCoCo), Tests Teil der Definition of Done"],
    P01: [`−${pct(p95Down)}`, "Lasttest (k6) je Release, P95 als Gate vor dem Umschalten"],
  };
  const H = { fill: { color: X.dk2 }, color: "FFFFFF", bold: true, fontSize: 12, valign: "middle" };
  const rows = [[
    { text: "Kennzahl", options: H }, { text: "Legacy", options: { ...H, align: "right" } }, { text: "Container", options: { ...H, align: "right" } },
    { text: "Soll", options: { ...H, align: "right" } }, { text: "Abstand", options: { ...H, align: "right" } }, { text: "Hebel in Pipeline und Betrieb", options: H },
  ]];
  ["T03", "T04", "T05", "R04", "T01", "P01"].forEach((k, i) => {
    const p = pv[k], f = i % 2 ? {} : { fill: { color: HEX.tint2 } };
    rows.push([
      { text: p.metrik, options: { ...f, bold: true, color: X.dk2 } },
      { text: fmt(p, p.legacy), options: { ...f, align: "right" } },
      { text: fmt(p, p.container), options: { ...f, align: "right", bold: true, color: X.dk2 } },
      { text: target(k), options: { ...f, align: "right", color: HEX.ink2 } },
      { text: lever[k][0], options: { ...f, align: "right", bold: true, color: X.accent1 } },
      { text: lever[k][1], options: { ...f, color: HEX.ink2 } },
    ]);
  });
  s.addTable(rows, {
    x: ML, y: 1.9, w: CW, colW: [2.35, 1.1, 1.2, 1.05, 1.5, 4.933], rowH: 0.56, fontFace: "Arial", fontSize: 12, color: X.dk1, valign: "middle",
    margin: [0, 0.1, 0, 0.1], border: { type: "none" }, autoPage: false,
  });
  box(s, ML, 6.0, CW, 0.66, C.background2, "Exit-Kriterium");
  txt(s, [{ text: "Exit-Kriterium je Welle: ", options: { bold: true, color: C.text2 } }, { text: `${exitText} – gemessen mit derselben wöchentlichen Baseline wie heute.` }],
    { x: ML + 0.25, y: 6.0, w: CW - 0.5, h: 0.66, fontSize: 13, valign: "middle" });
}

// =====================================================================
// 8  Pipeline and quality gates
// =====================================================================
{
  const s = deck.newSlide("INHALT", {
    tracker: "Pipeline · Qualitäts-Gates",
    title: "Qualität wird in der Pipeline entschieden: Jedes Gate ist ein KPI aus dem Katalog – nicht eine Abnahme am Ende",
    quelle: "Quelle: KPI-Katalog (docs/migration/baseline-tracking.md) mit Sollwerten der Arbeitsmappe; Werkzeuge laut Katalog (SonarQube, Snyk, JaCoCo, GitHub Actions, Prometheus)",
    notes: "Die Pipeline ist das eigentliche Steuerungsinstrument: Jedes Gate ist ein KPI aus demselben Katalog, mit dem wir die Baseline messen. Ein Modul gilt als migriert, wenn es diese Gates dauerhaft besteht – nicht, wenn es im Container läuft.",
  });
  const stages = [
    ["Build", [gate("T04"), gate("Q01"), gate("Q03"), gate("Q02")]],
    ["Test", [gate("T01"), gate("T02"), gate("Q05"), [{ text: "Testcontainers für Datenbank-Tests" }]]],
    ["Security", [gate("S01"), gate("S02"), gate("S03"), gate("S04"), [{ text: "SBOM je Image" }]]],
    ["Paket", [[{ text: "OCI-Image je Modul" }], [{ text: "Basis-Image JRE 21" }], [{ text: "ohne root, mit Speicher-Limit" }], [{ text: "Health-Check im Image" }]]],
    ["Deploy", [gate("T03"), gate("T05"), [{ text: "Gateway-Routing mit Rückfall" }], [{ text: "Flyway-Migrationen" }]]],
    ["Betrieb", [gate("P01"), gate("R02"), gate("R01"), gate("R04")]],
  ];
  const n = stages.length, pw = (CW + (n - 1) * 0.12) / n;
  stages.forEach(([h, items], i) => {
    const x = ML + i * (pw - 0.12);
    s.addShape(i === 0 ? pres.shapes.PENTAGON : pres.shapes.CHEVRON, { x, y: 1.85, w: pw, h: 0.6, fill: { color: C.text2 }, line: { color: "FFFFFF", width: 1.5 }, objectName: h });
    txt(s, `${i + 1} · ${h}`, { x: x + (i === 0 ? 0.2 : 0.42), y: 1.85, w: pw - 0.7, h: 0.6, fontSize: 13, bold: true, color: "FFFFFF", valign: "middle" });
    const colX = ML + i * (CW / n) + 0.04, colW = CW / n - 0.14;
    box(s, colX, 2.6, colW, 2.55, C.background2, `${h} Gates`);
    const runs = items.flatMap((runsOfItem, j) => runsOfItem.map((r, k) => ({
      text: r.text, options: { ...(r.options || {}), fontSize: 10.5, color: (r.options && r.options.color) || HEX.ink2, breakLine: k === runsOfItem.length - 1 && j < items.length - 1, ...(k === 0 ? { bullet: { indent: 10 } } : {}) },
    })));
    txt(s, runs, { x: colX + 0.08, y: 2.7, w: colW - 0.14, h: 2.4, paraSpaceAfter: 5 });
  });
  card(s, ML, 5.35, 5.9, 1.3, "Definition of Done je migriertem Modul", `Alle Gates bestanden; ${exitText}.`, { size: 12 });
  card(s, ML + 6.13, 5.35, CW - 6.13, 1.3, "Im Demonstrator gelebt", "Unit-Tests je Produkt inkl. Langlauf-Tests über 20.000 Simulationstakte · Excel-Parität der Kennzahlen (pytest) · Isolationsprüfung der zehn App-Bündel · Health-Checks aller Container", { size: 12 });
}

// =====================================================================
// 9  Operations, observability and resources
// =====================================================================
{
  const auditor = containers.find((c) => c.service === "ki-auditor");
  const monitoring = inGroup("monitoring").filter((c) => c !== auditor);
  const sumMb = containers.reduce((a, c) => a + mb(c.memLimit), 0);
  const s = deck.newSlide("INHALT_DATEN", {
    tracker: "Betrieb · Observability",
    title: `Betrieb ist ab Tag 1 messbar: Health-Checks und Metriken je Prozess – der komplette Stack braucht rund ${MESSUNG.gesamt.replace("≈ ", "")} Arbeitsspeicher`,
    quelle: `Quelle: docker-compose.yml (Speicher-Limits je Container), network.json; Messwerte: docker stats am ${MESSUNG.datum} nach gut einem Tag Laufzeit, alle Profile`,
    notes: "Der Betrieb ist kein Nachgedanke: Jeder Container hat einen Health-Check, jeder Prozess liefert Metriken, und die Ressourcen sind gemessen statt geschätzt. Für Kubernetes heißt das: Requests nach den gemessenen Werten, Limits nach den Compose-Limits.",
  });
  [
    ["Health-Checks", "jeder Container mit Probe; Compose wartet auf „healthy“, Kubernetes übernimmt das als Readiness und Liveness"],
    ["Metriken je Prozess", "Spring Boot Actuator auf Port 8081, nur im Netz backend; Prometheus fragt alle 5 s, Grafana zeigt nur lesend"],
    ["Lastprofil", "ein Lastgenerator erzeugt laufend Anfragen – Antwortzeit P95 und Durchsatz sind ab Tag 1 messbar"],
    ["Simulation", "je Produkt ein Takt alle 10 s (8.640 am Tag), im Dauerbetrieb stationär und mit Langlauf-Tests abgesichert"],
  ].forEach(([h, t], i) => card(s, ML, 1.88 + i * 1.2, 5.7, 1.08, h, t, { size: 12 }));
  const H = { fill: { color: X.dk2 }, color: "FFFFFF", bold: true, fontSize: 11, valign: "middle" };
  const limitOf = (list) => [...new Set(list.map((c) => c.memLimit))].map((l) => `${mb(l)} MB`).join(" / ");
  const rows = [[
    { text: "Schicht", options: H }, { text: "Anzahl", options: { ...H, align: "right" } }, { text: "Limit je Container", options: { ...H, align: "right" } },
    { text: `gemessen ${MESSUNG.datum}`, options: { ...H, align: "right" } },
  ]];
  [
    ["Produkt-Container", inGroup("product"), MESSUNG.product],
    ["Datenbanken", inGroup("database"), MESSUNG.database],
    ["Monolith", inGroup("monolith"), MESSUNG.monolith],
    ["Gateway", inGroup("gateway"), MESSUNG.gateway],
    ["Prometheus, Grafana, Last", monitoring, `${MESSUNG.monitoring} gesamt`],
    ["KI-Auditor", [auditor], MESSUNG.auditor],
  ].forEach(([label, list, measured], i) => {
    const f = i % 2 ? {} : { fill: { color: HEX.tint2 } };
    rows.push([
      { text: label, options: { ...f, bold: true, color: X.dk2 } }, { text: String(list.length), options: { ...f, align: "right" } },
      { text: limitOf(list), options: { ...f, align: "right", color: HEX.ink2 } }, { text: measured, options: { ...f, align: "right", bold: true, color: X.dk2 } },
    ]);
  });
  rows.push([
    { text: "Summe", options: { bold: true, color: X.dk2 } },
    { text: String(containers.length), options: { align: "right", bold: true } },
    { text: `≈ ${nf(sumMb / 1024, 1)} GB`, options: { align: "right", bold: true, color: HEX.ink2 } },
    { text: MESSUNG.gesamt, options: { align: "right", bold: true, color: X.dk2 } },
  ]);
  const tx = 6.55, twd = W - ML - tx;
  s.addTable(rows, {
    x: tx, y: 1.88, w: twd, colW: [2.2, 0.85, 1.6, twd - 4.65], rowH: 0.46, fontFace: "Arial", fontSize: 11, color: X.dk1, valign: "middle",
    margin: [0, 0.08, 0, 0.08], border: { type: "none" }, autoPage: false,
  });
  box(s, tx, 5.75, twd, 0.9, C.background2, "Lesart");
  txt(s, [{ text: "Lesart: ", options: { bold: true, color: C.text2 } }, { text: "Ein Server mit 4 GB RAM und 2 vCPU trägt den kompletten Stack. Für Kubernetes: Requests nach den gemessenen Werten, Limits nach den Compose-Limits." }],
    { x: tx + 0.2, y: 5.75, w: twd - 0.4, h: 0.9, fontSize: 11.5, valign: "middle" });
}

// =====================================================================
// 10 Security and compliance as a backlog
// =====================================================================
deck.sec("Sicherheit und Technologie");
{
  const s = deck.newSlide("INHALT_DATEN", {
    tracker: "Security · Compliance",
    title: `Compliance wird technisches Backlog: ${openAudit.length} offene Audit-Feststellungen sind konkrete Tickets – Umsetzungsgrad ${pct(L.L01.wert)}, ${L.L03.wert} Pflichten überfällig`,
    quelle: `Quelle: compliance.json (Regulatorik-Radar, Stichtag ${dateDe(IST.stichtag)}): Kennzahlen L01, L03, L06 und Audit-Feststellungen; Netzsegmentierung laut docker-compose.yml`,
    notes: "Regulatorik wird für die Technik greifbar, sobald sie an Container gebunden ist: Jede offene Feststellung hat einen betroffenen Container, eine Frist und eine technische Maßnahme. Das ist Backlog, nicht Papier – und die Netzsegmentierung des Zielbilds beantwortet viele Fragen von DORA und NIS-2 bereits strukturell.",
  });
  const lw = 4.75;
  txt(s, "Security by Design im Stack", { x: ML, y: 1.85, w: lw, h: 0.3, fontSize: 13, bold: true, color: C.text2 });
  txt(s, bullets([
    ["Ein öffentlicher Port:", "nur das Gateway hängt im Netz edge."],
    ["Interne Netze:", `backend und ${pairNets.length} Paar-Netze ohne Internetzugang.`],
    ["KI nur mit Metadaten:", "der KI-Auditor hat keine Route zu den Datenbanken; ausgehend nur über llm-egress."],
    ["Container:", "ohne root, mit Speicher-Limit und Health-Check."],
    ["Datenbanken:", "Rollen ohne Administratorrechte; TLS für Cloud-Hosting erzwungen."],
  ], 12), { x: ML, y: 2.25, w: lw, h: 3.2, paraSpaceAfter: 6 });
  [[pct(L.L01.wert), "Umsetzungsgrad L01"], [String(L.L03.wert), "überfällige Pflichten L03"], [`${nf(L.L06.wert)} PT`, "Restaufwand L06"]].forEach(([v, label], i) => {
    const x = ML + i * 1.62;
    box(s, x, 5.55, 1.5, 1.1, C.background2, label);
    txt(s, [{ text: v, options: { fontFace: HEAD, fontSize: 22, color: C.text2, breakLine: true } }, { text: label, options: { fontSize: 10, color: HEX.ink2 } }], { x: x + 0.12, y: 5.6, w: 1.3, h: 1.0 });
  });
  const tx = 5.6, twd = W - ML - tx;
  txt(s, "Offene Audit-Feststellungen → technisches Backlog", { x: tx, y: 1.85, w: twd, h: 0.3, fontSize: 13, bold: true, color: C.text2 });
  const H = { fill: { color: X.dk2 }, color: "FFFFFF", bold: true, fontSize: 11, valign: "middle" };
  const rows = [[{ text: "ID", options: H }, { text: "Feststellung", options: H }, { text: "Frist", options: H }, { text: "Technische Maßnahme", options: H }]];
  openAudit.forEach((a, i) => {
    const f = i % 2 ? {} : { fill: { color: HEX.tint2 } };
    const titel = a.titel.replace(/^[^:]{2,60}:\s+/, "");
    rows.push([
      { text: a.feststellung_id, options: { ...f, bold: true, color: a.schweregrad === "schwer" ? X.accent5 : X.dk2 } },
      { text: [{ text: titel, options: { breakLine: true } }, { text: a.container_ziel, options: { fontSize: 9, color: HEX.muted } }], options: f },
      { text: dateDe(a.frist), options: { ...f, color: HEX.ink2 } },
      { text: a.massnahme, options: f },
    ]);
  });
  s.addTable(rows, {
    x: tx, y: 2.25, w: twd, colW: [0.55, 3.15, 1.05, twd - 4.75], rowH: 0.62, fontFace: "Arial", fontSize: 10.5, color: X.dk1, valign: "middle",
    margin: [0.03, 0.07, 0.03, 0.07], border: { type: "none" }, autoPage: false,
  });
}

// =====================================================================
// 11 Technology radar and Java path
// =====================================================================
{
  const RINGS = [["einsetzen", "Einsetzen", X.accent6], ["erproben", "Erproben", X.accent1], ["beobachten", "Beobachten", X.accent4], ["zurueckfahren", "Zurückfahren", X.accent5]];
  const s = deck.newSlide("INHALT", {
    tracker: "Technologie-Radar · Java-Pfad",
    title: `Java 21 bis ${monthLabel(JAVA_ROW.bis)}, Java 25 im Blick: ${ring("einsetzen").length} Technologien sind gesetzt, ${ring("erproben").length} in Erprobung, ${ring("zurueckfahren").length} laufen aus`,
    quelle: `Quelle: Technologie-Radar (frontend/src/data/radar.ts, ${BLIPS.length} Einträge); Supportdaten laut Oracle Java SE Support Roadmap; Roadmap ab M1 = Januar ${RM.start_jahr} (analysis/roadmap_model.py)`,
    notes: "Das Radar ist die Leitplanke für Technologieentscheidungen. Ein Punkt ist mir für die technische Leitung wichtig: Der Java-21-Umstieg ist laut Roadmap im August 2028 abgeschlossen – einen Monat bevor Oracles Premier Support für Java 21 endet. Extended Support trägt bis 2031, aber Java 25 sollte ab Welle 3 ernsthaft geprüft werden.",
  });
  const lw = 8.25, cw = (lw - 3 * 0.12) / 4;
  RINGS.forEach(([id, label, color], i) => {
    const x = ML + i * (cw + 0.12), list = ring(id);
    box(s, x, 1.85, cw, 0.5, color, label);
    txt(s, `${label} · ${list.length}`, { x: x + 0.12, y: 1.85, w: cw - 0.2, h: 0.5, fontSize: 13, bold: true, color: id === "beobachten" ? X.dk1 : "FFFFFF", valign: "middle" });
    box(s, x, 2.4, cw, 4.25, C.background2, `${label} Liste`);
    txt(s, list.map((b, j) => ({ text: b.name, options: { breakLine: j < list.length - 1 } })), { x: x + 0.1, y: 2.5, w: cw - 0.18, h: 4.1, fontSize: list.length > 10 ? 9.5 : 10.5, color: X.dk1, paraSpaceAfter: 3 });
  });
  const rx = ML + lw + 0.25, rw = W - ML - rx;
  box(s, rx, 1.85, rw, 4.8, C.text2, "Java-Pfad");
  txt(s, [
    { text: "Java-Pfad (ADR-0004)", options: { bold: true, fontSize: 14, color: "FFFFFF", breakLine: true } },
    { text: "Java 17 · Premier Support endete ", options: { bold: true, color: "FFFFFF" } }, { text: `${JAVA.j17[0]}, Extended bis ${JAVA.j17[1]}`, options: { color: HEX.onNavy, breakLine: true } },
    { text: "Java 21 · Premier bis ", options: { bold: true, color: "FFFFFF" } }, { text: `${JAVA.j21[0]}, Extended bis ${JAVA.j21[1]}`, options: { color: HEX.onNavy, breakLine: true } },
    { text: "Roadmap · ", options: { bold: true, color: "FFFFFF" } }, { text: `Java 21 auf allen Modulen bis M${JAVA_ROW.bis} (${monthLabel(JAVA_ROW.bis)}) – einen Monat vor Ende des Premier Supports`, options: { color: HEX.onNavy, breakLine: true } },
    { text: "Empfehlung · ", options: { bold: true, color: "86B6EF" } }, { text: `Java 25 LTS (Premier bis ${JAVA.j25[0]}) ab Welle 3 als Ziel prüfen; Virtual Threads für I/O-lastige Gateways erproben`, options: { color: "FFFFFF" } },
  ], { x: rx + 0.25, y: 1.98, w: rw - 0.45, h: 4.55, fontSize: 12, paraSpaceAfter: 9, valign: "top" });
}

// =====================================================================
// 12 Risks and countermeasures
// =====================================================================
deck.sec("Umsetzung");
{
  const s = deck.newSlide("INHALT", {
    tracker: "Risiken · Gegenmaßnahmen",
    title: "Die größten technischen Risiken liegen in Doppelbetrieb, Datenmigration und Integrationsschicht – jedes hat einen Frühindikator",
    quelle: "Quelle: Migrationspfad und ADRs (docs/architecture, docs/migration); Frühindikatoren aus dem KPI-Katalog und dem Regulatorik-Radar (L01, L03)",
    notes: "Ich benenne die Risiken bewusst technisch und mit Frühindikator – also mit einer Kennzahl, die kippt, bevor das Risiko eintritt. Damit wird Risikomanagement Teil der wöchentlichen Baseline statt eines Workshops pro Quartal.",
  });
  const H = { fill: { color: X.dk2 }, color: "FFFFFF", bold: true, fontSize: 12, valign: "middle" };
  const risks = [
    ["Doppelbetrieb Monolith und Container", "zwei Systemwelten, abweichendes Verhalten", "Contract-Tests gegen den Monolithen, Umschalten je Produkt am Gateway, klare Abschaltkriterien", "T02 Integrations-Coverage, R02 Fehlerrate"],
    ["Datenmigration aus Oracle/MS SQL", "gespeicherte Prozeduren, revisionssichere Bestände", "Schema- und Prozeduren-Inventar in P0, zuerst Lift & Shift (ADR-0003), Migration je Produkt", "Q02 Technical Debt, Anteil migrierter Tabellen"],
    ["Integrationsschicht Integration Hub als Engpass", "SAP und 45+ Auskunfteien hängen an ihr", "Integration Hub in Welle 2 mit HA-Betrieb, Konnektor-Monitoring mit P95-SLA, Event-Streaming beobachten", "P01 Antwortzeit P95, R01 Verfügbarkeit"],
    ["Know-how Container und Kubernetes", "langsame Teams, Betriebsrisiken", "Plattform-Team, Pair-Programming im Pilot, Blaupause aus Welle 1", "T03 Deploy-Frequenz, T04 Build-Dauer"],
    ["Java 21 knapp vor Supportende", `Premier Support endet ${JAVA.j21[0]}, Roadmap fertig ${monthLabel(JAVA_ROW.bis)}`, "modulweise im Wellentakt, Java 25 früh bewerten, Extended Support als Brücke", "Anteil Module auf Java 21"],
    ["Regulatorik (DORA, NIS-2, CRA)", "Nachweise hängen an Containern, Fristen laufen", "Audit-Feststellungen als Backlog, Nachweise automatisieren, Live-Abgleich am Stack", "L01 Umsetzungsgrad, L03 überfällige Pflichten"],
  ];
  const rows = [[{ text: "Risiko", options: H }, { text: "Wirkung", options: H }, { text: "Gegenmaßnahme", options: H }, { text: "Frühindikator", options: H }]];
  risks.forEach((r, i) => {
    const f = i % 2 ? {} : { fill: { color: HEX.tint2 } };
    rows.push([
      { text: r[0], options: { ...f, bold: true, color: X.dk2 } }, { text: r[1], options: { ...f, color: HEX.ink2 } },
      { text: r[2], options: f }, { text: r[3], options: { ...f, color: C.accent1, bold: true } },
    ]);
  });
  s.addTable(rows, {
    x: ML, y: 1.85, w: CW, colW: [2.6, 2.75, 4.35, 2.433], rowH: 0.68, fontFace: "Arial", fontSize: 11.5, color: X.dk1, valign: "middle",
    margin: [0.03, 0.1, 0.03, 0.1], border: { type: "none" }, autoPage: false,
  });
}

// =====================================================================
// 13 The first 90 days (technical)
// =====================================================================
{
  const s = deck.newSlide("INHALT", {
    tracker: "Die ersten 90 Tage",
    title: "Die ersten 90 Tage technisch: Inventar, Pilot-Plattform, erster Produktivgang – mit Vorher-/Nachher-Messung",
    quelle: "Quelle: Migrationspfad (Welle 1: Kundenportal GWT und Mahnwesen), Roadmap P0–P1; Baseline-Messung nach KPI-Katalog",
    notes: "Die 90 Tage sind auf ein Ergebnis ausgerichtet: eine produktive Pilot-Pipeline mit aktiven Gates und einer Vorher-/Nachher-Messung aus derselben Baseline. Das ist die Grundlage, auf der die zweite Welle technisch zugeschnitten wird.",
  });
  const phases = [
    ["Tage 1–30 · Inventar & Messung", ["Build- und Dependency-Inventar je Produkt (Java, Spring, Frameworks)", "Schema- und Prozeduren-Inventar der Datenbanken für ADR-0003", "Baseline an CI/CD, SonarQube, Snyk und APM anbinden"]],
    ["Tage 31–60 · Pilot-Plattform", ["Pipeline-Blaupause: Build, Tests, Scans, Image, Deploy", "Gateway-Routing mit Rückfall für die Pilot-Module", "Contract-Tests gegen den Monolithen"]],
    ["Tage 61–90 · Pilot produktiv", ["Kundenportal (GWT) und Mahnwesen im Container produktiv", "Vorher/Nachher: DORA-Kennzahlen aus derselben Baseline", "Welle 2 (Integration-Gateways) technisch zuschneiden"]],
  ];
  const pw = (CW + 2 * 0.15) / 3;
  phases.forEach(([h, items], i) => {
    const x = ML + i * (pw - 0.15);
    s.addShape(i === 0 ? pres.shapes.PENTAGON : pres.shapes.CHEVRON, { x, y: 1.85, w: pw, h: 0.62, fill: { color: C.text2 }, line: { color: "FFFFFF", width: 1.5 }, objectName: h });
    txt(s, h, { x: x + (i === 0 ? 0.25 : 0.45), y: 1.85, w: pw - 0.8, h: 0.62, fontSize: 14, bold: true, color: "FFFFFF", valign: "middle" });
    txt(s, items.map((t, j) => ({ text: t, options: { bullet: { indent: 14 }, breakLine: j < items.length - 1 } })),
      { x: x + 0.1, y: 2.7, w: pw - 0.45, h: 2.3, fontSize: 14, paraSpaceAfter: 7 });
  });
  const roles = [["Plattform-Team", "2–3 Personen: Pipeline, Gateway, Monitoring, Kubernetes"], ["Pilot-Team", "Kundenportal und Mahnwesen, Pair-Programming"], ["Architektenrunde", "ADRs, Review der Blaupause"], ["Betrieb / IT", "von Beginn an: Build, Deploy, Alarme"]];
  const rw2 = (CW - 3 * 0.15) / 4;
  txt(s, "Wer liefert", { x: ML, y: 5.05, w: 6, h: 0.3, fontSize: 13, bold: true, color: C.text2 });
  roles.forEach(([r, t], i) => card(s, ML + i * (rw2 + 0.15), 5.42, rw2, 1.22, r, t, { size: 11 }));
}

// =====================================================================
// 14 Decisions of the technical lead
// =====================================================================
{
  const s = deck.newSlide("DUNKEL", {
    tracker: "Entscheidungsbedarf",
    title: "Vier Entscheidungen der technischen Leitung machen den Pilot startklar – ergänzend zu den drei Entscheidungen der Geschäftsführung",
    quelle: "Ergänzt die Management-Präsentation, Folie 17: Dort entscheidet die Geschäftsführung über Baseline, Leitprinzipien und Pilot-Budget",
    notes: "Die Geschäftsführung entscheidet Baseline, Leitprinzipien und Pilot-Budget. Die technische Leitung entscheidet, wie gebaut wird: welche Gates gelten, welche Leitplanken die Architektur hat, wer die Plattform baut und in welcher Reihenfolge die offenen Fragen geklärt werden.",
  });
  const cards = [
    ["Qualitäts-Gates verbindlich", "Definition of Done je Modul aus dem KPI-Katalog; Exit-Kriterium je Welle in der Pipeline."],
    ["Zielarchitektur bestätigen", "ADR-0005 (Oberfläche und API je Produkt) und ADR-0006 (Datenbank je Service) als Leitplanken."],
    ["Plattform-Team benennen", "2–3 Personen für Pipeline, Gateway, Monitoring und Kubernetes – Blaupause für alle Teams."],
    ["Fahrplan für offene Fragen", "ADR-0003 (DB-Technologie) nach dem Inventar in P0 entscheiden; Java 25 bis Welle 3 bewerten."],
  ];
  const cw = (CW - 3 * 0.25) / 4;
  cards.forEach(([h, t], i) => {
    const x = ML + i * (cw + 0.25), y = 2.0;
    box(s, x, y, cw, 3.3, HEX.navy2, h);
    numbered(s, i + 1, x + 0.28, y + 0.28, 0.6, C.accent1);
    txt(s, h, { x: x + 0.28, y: y + 1.05, w: cw - 0.5, h: 0.7, fontSize: 15, bold: true, color: "FFFFFF" });
    txt(s, t, { x: x + 0.28, y: y + 1.8, w: cw - 0.5, h: 1.4, fontSize: 13, color: HEX.onNavy });
  });
  txt(s, [{ text: "Ergebnis nach 90 Tagen: ", options: { bold: true, color: "FFFFFF" } }, { text: "Pilot-Pipeline produktiv, Gates aktiv, messbarer Vorher-/Nachher-Effekt – Grundlage für Welle 2." }],
    { x: ML, y: 5.65, w: CW, h: 0.5, fontSize: 15, color: HEX.onNavy, valign: "middle" });
}

// =====================================================================
// 15 Appendix: demonstrator
// =====================================================================
deck.sec("Anhang");
{
  const s = deck.newSlide("INHALT", {
    tracker: "Anhang",
    title: "So ist der Demonstrator gebaut – reproduzierbar aus einem Repository",
    quelle: "Repository: https://github.com/nlahoua/strangler-risk-platform · analysis/ · backend/ · frontend/ · presentation/ · deploy/ · docs/",
    notes: "Für Rückfragen der technischen Leitung: Die gesamte Kette ist reproduzierbar – Daten, Auswertung, Präsentationen, Dashboard, zehn Produkt-Apps und der Docker-Stack entstehen aus einem Repository, abgesichert durch Tests auf jeder Ebene.",
  });
  const steps = [["Daten & Auswertung", "Python, fester Seed"], ["Arbeitsmappen", "Excel-Formeln, Ampeln"], ["Ergebnisdateien", "JSON als Single Source of Truth"]];
  const bw = 2.3, gap = 0.38;
  steps.forEach(([h, t], i) => {
    const x = ML + i * (bw + gap);
    box(s, x, 1.9, bw, 1.25, C.background2, h);
    txt(s, [{ text: h, options: { bold: true, color: C.text2, breakLine: true, fontSize: 12 } }, { text: t, options: { fontSize: 11, color: HEX.ink2 } }], { x: x + 0.13, y: 1.9, w: bw - 0.22, h: 1.25, valign: "middle" });
    arrow(s, x + bw + 0.05, 2.52, gap - 0.1, 0);
  });
  const ex = ML + 3 * (bw + gap), ew = W - ML - ex;
  [["Präsentationen", "pptxgenjs · Management und Technik"], ["Dashboard", "React, TypeScript, Vite"], ["10 Produkt-Apps", "je ein Bündel im Produkt-Container"]].forEach(([h, t], i) => {
    box(s, ex, 1.9 + i * 0.44, ew, 0.38, C.text2, h);
    txt(s, [{ text: `${h} `, options: { bold: true } }, { text: `· ${t}`, options: { color: HEX.onNavy } }], { x: ex + 0.12, y: 1.9 + i * 0.44, w: ew - 0.2, h: 0.38, fontSize: 11, color: "FFFFFF", valign: "middle" });
  });
  const cols = [
    ["Laufzeit", `${containers.length} Container: Gateway (Nginx), Monolith (Java 17) und ${inGroup("product").length} Produkt-Services (Java-21-Laufzeit, Spring Boot 3.5), ${inGroup("database").length} PostgreSQL-Datenbanken, Prometheus, Grafana, Lastgenerator und KI-Auditor.`],
    ["Tests", "pytest: Excel-Parität, Netzwerkkarte, Compose-Regeln · JUnit je Produkt inkl. Langlauf-Tests über 20.000 Takte · Isolationsprüfung der App-Bündel · Sichtprüfung des Dashboards."],
    ["Reproduzierbar", "Ein Befehl startet den Stack: docker compose --profile services --profile monitoring up -d. Die Datenkette läuft über scripts/build_all.ps1."],
  ];
  const cw = (CW - 2 * 0.3) / 3;
  cols.forEach(([h, t], i) => {
    const x = ML + i * (cw + 0.3);
    txt(s, h, { x, y: 3.7, w: cw, h: 0.36, fontSize: 15, bold: true, color: C.text2 });
    txt(s, t, { x, y: 4.15, w: cw, h: 2.5, fontSize: 13.5, color: X.dk1 });
  });
}

// ---------- Write ----------
(async () => {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  await pres.writeFile({ fileName: OUT });
  await postprocess(OUT, THEME);
  fs.writeFileSync(SLIDES_JSON, JSON.stringify(deck.manifest.map((m) => ({ ...m, bild: `slide-${String(m.nr).padStart(2, "0")}.png` })), null, 2));
  console.log(`geschrieben: ${path.relative(ROOT, OUT)} (${deck.manifest.length} Folien)`);
})().catch((e) => { console.error(e); process.exit(1); });
