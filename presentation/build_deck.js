// Generates the management presentation from analysis/output/baseline_results.json.
//   cd presentation && npm install && npm run build
// All numbers in titles and charts are computed from the analysis results.
const fs = require("fs");
const path = require("path");
const pptxgen = require("pptxgenjs");
const { postprocess } = require("./lib/postprocess");

const ROOT = path.resolve(__dirname, "..");
const D = JSON.parse(fs.readFileSync(path.join(ROOT, "analysis/output/baseline_results.json"), "utf8"));
const OUT_DIR = path.join(__dirname, "output");
const OUT = path.join(OUT_DIR, "RiskPlatform_Ist-Analyse_Migrationspfad.pptx");

// ---------- Design system (shared with the technical perspective: lib/design.js) ----------
const { THEME, X, HEX, STATUS, W, ML, CW, HEAD, BODY, CHART_FONT, nf, pct, pctLt1, times } = require("./lib/design");
const WAVE = {
  "Welle 1 · Pilot": "1C5CAB", "Welle 2 · Kritischer Kern": "3987E5",
  "Welle 3 · Breite Migration": "86B6EF", "Stabilisieren": HEX.stab,
};
const WAVE_INK = { "Welle 1 · Pilot": "FFFFFF", "Welle 2 · Kritischer Kern": "FFFFFF", "Welle 3 · Breite Migration": X.dk1, "Stabilisieren": X.dk1 };

const pres = new pptxgen();
pres.layout = "LAYOUT_WIDE";
pres.author = "Lahouague Nizar";
pres.company = "Diskussionsgrundlage";
pres.title = "Enterprise Risk Platform — Cloud-Native Strangler Transformation – Ist-Analyse und Migrationspfad";
pres.subject = "Ist-Analyse (Baseline) und Migrationspfad – Demonstrator mit synthetischen Daten";
pres.theme = { headFontFace: HEAD, bodyFontFace: BODY };
const C = pres.SchemeColor;

// ---------- Layouts ----------
const phTracker = (color) => ({ placeholder: { options: { name: "tracker", type: "body", x: ML, y: 0.32, w: 8.6, h: 0.3, fontFace: BODY, fontSize: 10, bold: true, color, charSpacing: 1, margin: 0, valign: "middle" }, text: "" } });
const phTitle = (color) => ({ placeholder: { options: { name: "title", type: "title", x: ML, y: 0.68, w: CW, h: 0.95, fontFace: HEAD, fontSize: 24, color, valign: "top", align: "left", margin: 0 }, text: "" } });
const phQuelle = (color) => ({ placeholder: { options: { name: "quelle", type: "body", x: ML, y: 6.86, w: 11.2, h: 0.4, fontFace: BODY, fontSize: 10, color, valign: "top", margin: 0 }, text: "" } });
const slideNo = (color) => ({ x: 12.23, y: 6.86, w: 0.5, h: 0.3, fontFace: BODY, fontSize: 10, color, align: "right" });
const STICKER = [
  { rect: { x: 9.83, y: 0.3, w: 2.9, h: 0.32, fill: { color: "FFFFFF" }, line: { color: HEX.muted, width: 0.75 } } },
  { text: { text: "ILLUSTRATIV · SYNTHETISCHE DATEN", options: { x: 9.83, y: 0.3, w: 2.9, h: 0.32, fontFace: BODY, fontSize: 10, bold: true, color: HEX.ink2, align: "center", valign: "middle", margin: 0 } } },
];

pres.defineSlideMaster({
  title: "TITEL", background: { color: X.dk2 },
  objects: [
    { placeholder: { options: { name: "kicker", type: "body", x: 0.8, y: 1.15, w: 7.2, h: 0.35, fontFace: BODY, fontSize: 11, bold: true, color: "86B6EF", charSpacing: 1, margin: 0 }, text: "" } },
    { placeholder: { options: { name: "title", type: "title", x: 0.8, y: 1.6, w: 7.0, h: 1.75, fontFace: HEAD, fontSize: 40, color: "FFFFFF", valign: "top", align: "left", margin: 0 }, text: "" } },
    { placeholder: { options: { name: "subtitle", type: "body", x: 0.8, y: 3.55, w: 6.8, h: 1.0, fontFace: BODY, fontSize: 18, color: HEX.onNavy, valign: "top", margin: 0 }, text: "" } },
    { placeholder: { options: { name: "meta", type: "body", x: 0.8, y: 5.55, w: 6.9, h: 1.1, fontFace: BODY, fontSize: 12, color: HEX.onNavyMuted, valign: "top", margin: 0 }, text: "" } },
  ],
});
pres.defineSlideMaster({ title: "INHALT", background: { color: "FFFFFF" }, objects: [phTracker(C.accent1), phTitle(C.text2), phQuelle(HEX.muted)], slideNumber: slideNo(HEX.muted) });
pres.defineSlideMaster({ title: "INHALT_DATEN", background: { color: "FFFFFF" }, objects: [phTracker(C.accent1), phTitle(C.text2), phQuelle(HEX.muted), ...STICKER], slideNumber: slideNo(HEX.muted) });
pres.defineSlideMaster({ title: "DUNKEL", background: { color: X.dk2 }, objects: [phTracker("86B6EF"), phTitle("FFFFFF"), phQuelle(HEX.onNavyMuted)], slideNumber: slideNo(HEX.onNavyMuted) });

// ---------- Building blocks ----------
let section = "";
const MANIFEST = [];
function newSlide(master, { tracker, title, quelle, notes }) {
  const s = pres.addSlide({ masterName: master, sectionTitle: section });
  MANIFEST.push({ nr: MANIFEST.length + 1, abschnitt: section, tracker: tracker || "", titel: title || "" });
  if (tracker) s.addText(tracker.toUpperCase(), { placeholder: "tracker" });
  if (title) s.addText(title, { placeholder: "title" });
  if (quelle) s.addText(quelle, { placeholder: "quelle" });
  if (notes) s.addNotes(notes);
  return s;
}
function sec(title) { section = title; pres.addSection({ title }); }
function txt(s, text, o) {
  s.addText(text, { fontFace: BODY, fontSize: 14, color: C.text1, margin: 0, valign: "top", isTextBox: true, ...o });
}
function box(s, x, y, w, h, fill, name) {
  s.addShape(pres.shapes.RECTANGLE, { x, y, w, h, fill: { color: fill }, line: { type: "none" }, objectName: name });
}
function square(s, x, y, size, fill) {
  s.addShape(pres.shapes.RECTANGLE, { x, y, w: size, h: size, fill: { color: fill }, line: { type: "none" } });
}
function chartBase(extra = {}) {
  return {
    catAxisLabelFontFace: CHART_FONT, valAxisLabelFontFace: CHART_FONT, dataLabelFontFace: CHART_FONT, legendFontFace: CHART_FONT,
    catAxisLabelColor: X.dk1, valAxisLabelColor: HEX.muted, catAxisLabelFontSize: 12, valAxisLabelFontSize: 10,
    dataLabelColor: X.dk1, dataLabelFontSize: 11, legendFontSize: 11, legendColor: X.dk1,
    catGridLine: { style: "none" }, valGridLine: { style: "none" }, catAxisLineShow: false, valAxisLineShow: false,
    ...extra,
  };
}

// ---------- Derived metrics ----------
const last = D.trend[D.trend.length - 1];
const pv = Object.fromEntries(D.plattform_vergleich.map((p) => [p.kpi, p]));
const catSorted = [...D.kategorien].sort((a, b) => b.anteile.ROT - a.anteile.ROT);
const worstCat = catSorted[0];
const clusterById = Object.fromEntries(D.cluster.map((c) => [c.cluster, c]));
const modById = Object.fromEntries(D.module.map((m) => [m.id, m]));
const deployX = pv.T03.container / pv.T03.legacy;
const buildX = pv.T04.legacy / pv.T04.container;
const trendRange = Math.max(...D.trend.map((t) => t.gesamt)) - Math.min(...D.trend.map((t) => t.gesamt));
const n720 = D.meta.module * D.meta.kpis;
const SHORT = { "Core Trade Credit": "Trade Credit", "Core POS Credit": "POS Credit", "Core Loan Origination": "Loan Origination", "Core Credit Underwriting": "Credit Underwriting", "Core Surety Bonds": "Surety Bonds", "Core Integration Hub": "Integration Hub", "Statement Analytics": "Statement Analytics", "Partner Screening": "Partner Screening", "Default Risk AI": "Default Risk AI", "Multi-Insurer Desk": "Multi-Insurer Desk" };
const pressureBand = (p) => (p > 0.66 ? "ROT" : p >= 0.33 ? "GELB" : "GRÜN");
const RM = D.roadmap;   // Roadmap and target path from analysis/roadmap_model.py
const B = D.budget;     // Effort and budget from analysis/budget_model.py
const BS = B.summen;
const span = (a, b, d = 0) => `${nf(a, d)}–${nf(b, d)}`;
const tsd = (a, b) => `${span(a / 1000, b / 1000)} T€`;
const mio = (a, b, d = 1) => `${span(a / 1e6, b / 1e6, d)} Mio. €`;
const ptKern = `${span(BS.kern.pt_min, BS.kern.pt_max)} PT`;
const pilotRahmen = `${BS.pilot.phasen[0]}–${BS.pilot.phasen[BS.pilot.phasen.length - 1]} ca. ${tsd(BS.pilot.min, BS.pilot.max)}`;

// =====================================================================
// 1  Title
// =====================================================================
sec("Einleitung");
{
  const s = pres.addSlide({ masterName: "TITEL", sectionTitle: section });
  MANIFEST.push({ nr: 1, abschnitt: section, tracker: "Titel", titel: "Enterprise Risk Platform – Ist-Analyse und Pfad zur containerisierten Zielarchitektur" });
  s.addText("DISKUSSIONSGRUNDLAGE · HEAD OF TECHNOLOGIE", { placeholder: "kicker" });
  s.addText("Enterprise Risk Platform", { placeholder: "title" });
  s.addText("Ist-Analyse der Produktlandschaft und Pfad zur containerisierten Zielarchitektur", { placeholder: "subtitle" });
  s.addText([
    { text: "Lahouague Nizar · Architektur-Referenzstudie, 2026", options: { breakLine: true, bold: true, color: HEX.onNavy } },
    { text: `Demonstrator auf Basis synthetischer Messdaten (KW ${D.meta.wochen[0]}–${D.meta.stichtag_kw}/2026) – Referenzarchitektur-Studie ohne reale Unternehmenskennzahlen` },
  ], { placeholder: "meta" });
  // Motif: 30 module tiles, colored by pressure to act
  const mods = [...D.module].sort((a, b) => a.id.localeCompare(b.id));
  const size = 0.6, gap = 0.13, cols = 6;
  const gx = W - 0.8 - (cols * size + (cols - 1) * gap), gy = 1.45;
  mods.forEach((m, i) => {
    const x = gx + (i % cols) * (size + gap), y = gy + Math.floor(i / cols) * (size + gap);
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w: size, h: size, rectRadius: 0.06, fill: { color: STATUS[pressureBand(m.handlungsdruck)] }, line: { type: "none" }, objectName: `Kachel ${m.id}` });
  });
  const ly = gy + 5 * (size + gap) + 0.12;
  txt(s, "30 Module · Handlungsdruck zum Stichtag", { x: gx, y: ly, w: 4.5, h: 0.28, fontSize: 11, color: HEX.onNavy, bold: true });
  [["ROT", "hoch"], ["GELB", "mittel"], ["GRÜN", "gering"]].forEach(([st, label], i) => {
    const x = gx + i * 1.25;
    square(s, x, ly + 0.4, 0.16, STATUS[st]);
    txt(s, label, { x: x + 0.24, y: ly + 0.35, w: 0.95, h: 0.26, fontSize: 11, color: HEX.onNavy, valign: "middle" });
  });
  s.addNotes("Ziel der Präsentation: zeigen, wie ich als Head of Technologie die technologische Weiterentwicklung messbar steuere – von der Ist-Analyse über die Priorisierung bis zur Entscheidungsvorlage für die Geschäftsführung. Wichtig vorab: Alle Messwerte sind synthetisch; sie demonstrieren Methodik und Steuerungslogik, nicht den tatsächlichen Zustand Ihrer Produkte.");
}

// =====================================================================
// 2  Executive Summary
// =====================================================================
{
  const s = newSlide("INHALT_DATEN", {
    tracker: "Executive Summary",
    title: `Der Hebel liegt im Bestand: ${pct(last.legacy)} der KPIs im Legacy-Betrieb sind rot – die containerisierten Produkte zeigen, dass es anders geht`,
    quelle: `Quelle: Ist-Analyse-Arbeitsmappe, Stichtag KW ${D.meta.stichtag_kw}/2026 (n = ${n720} Messungen); Aufwand: Grobschätzung docs/estimation`,
    notes: "Drei Botschaften: Erstens – die Ausgangslage ist heterogen, sieben Module laufen bereits containerisiert. Zweitens – der Rückstand liegt nicht im Laufbetrieb, sondern in der Änderungsfähigkeit: Test, Delivery, Code-Qualität. Drittens – wir müssen nicht theoretisch argumentieren, die eigenen SaaS-Produkte liefern den Beleg. Daraus folgt ein Wellenplan mit Pilot.",
  });
  const rows = [
    ["Ausgangslage", `${D.meta.produkte} Produkte mit ${D.meta.module} Modulen: ${D.meta.module_legacy} laufen auf On-Prem-Monolith, Middleware oder VM-Hosting, ${D.meta.module_container} bereits auf Kubernetes (Statement Analytics, Partner Screening, Default Risk AI). Zielbild: Java 21 LTS, Container-first, Strangler-Fig.`],
    ["Befund", `${pct(D.gesamt.anteile.ROT)} der ${n720} KPI-Messungen sind rot. Größte Lücke ist ${worstCat.kategorie} (${pct(worstCat.anteile.ROT)} rot). Der Rückstand konzentriert sich auf Core Integration Hub und den Core-Kern; die SaaS-Produkte haben ${pct(clusterById.SaaS.anteile.ROT)} rote KPIs.`],
    ["Empfehlung", `Migration in drei Wellen: Pilot mit begrenztem Risiko (Kundenportal GWT, Mahnwesen), dann der kritische Kern (Integration-Gateways, WKV, POS, Rating), dann die Breite. Aufwand Kern-Migration ${ptKern} über ${RM.monate} Monate.`],
  ];
  rows.forEach(([label, body], i) => {
    const y = 1.9 + i * 1.6;
    s.addShape(pres.shapes.OVAL, { x: ML, y: y + 0.02, w: 0.42, h: 0.42, fill: { color: C.text2 }, line: { type: "none" } });
    txt(s, String(i + 1), { x: ML, y: y + 0.02, w: 0.42, h: 0.42, fontFace: HEAD, fontSize: 16, color: "FFFFFF", align: "center", valign: "middle" });
    txt(s, label, { x: ML + 0.6, y: y + 0.05, w: 1.7, h: 0.4, fontSize: 15, bold: true, color: C.text2 });
    txt(s, body, { x: ML + 2.35, y: y + 0.05, w: 5.55, h: 1.4, fontSize: 14 });
  });
  box(s, 8.85, 1.9, 3.88, 4.7, C.background2, "Kennzahlen");
  const stats = [
    [pct(D.gesamt.anteile.ROT), `der KPI-Messungen zum Stichtag KW ${D.meta.stichtag_kw} sind rot`],
    [times(deployX), "höhere Deploy-Frequenz der containerisierten Produkte"],
    [pctLt1(D.benchmark.ziel_container_niveau.ROT), "Rot-Anteil, wenn der Bestand das heutige Container-Niveau erreicht"],
  ];
  stats.forEach(([big, label], i) => {
    const y = 2.1 + i * 1.5;
    txt(s, big, { x: 9.15, y, w: 3.3, h: 0.7, fontFace: HEAD, fontSize: 36, color: C.text2 });
    txt(s, label, { x: 9.15, y: y + 0.72, w: 3.3, h: 0.6, fontSize: 12, color: HEX.ink2 });
  });
}

// =====================================================================
// 3  Product landscape
// =====================================================================
sec("Ausgangslage und Methodik");
{
  const s = newSlide("INHALT", {
    tracker: "Ausgangslage",
    title: `Zehn Produkte, ${D.meta.module} Module: ${D.meta.module_legacy} Module laufen noch auf On-Prem-Monolith, Middleware oder VM-Hosting`,
    quelle: "Quelle: Produktkatalog (docs/products) auf Basis öffentlicher Produktinformationen; Modulschnitt und Betriebsmodell sind Annahmen der Simulation",
    notes: "Die Landschaft hat drei Welten: den Core-Kern als modularen Monolithen mit fünf Produkten – dazu Multi-Insurer Desk auf dem Core-Stack im mandantenfähigen Hosting –, die Integrationsschicht Core Integration Hub als Nadelöhr zu SAP und über 45 Auskunfteien, und die moderne SaaS- und KI-Welt. Die Migration ist deshalb kein Big Bang, sondern das Heranführen des Bestands an ein Niveau, das im Haus bereits existiert.",
  });
  const order = ["P01", "P02", "P03", "P04", "P05", "P06", "P10", "P07", "P08", "P09"];
  const chip = { "On-Prem · Monolith": "Monolith (On-Prem)", "On-Prem · Middleware": "Middleware (On-Prem)", "Hosting · VM, mandantenfähig": "VM-Hosting", "Container · Kubernetes": "Kubernetes" };
  const cw = (CW - 4 * 0.2) / 5, ch = 2.3;
  order.forEach((pid, i) => {
    const mods = D.module.filter((m) => m.produkt_id === pid).sort((a, b) => a.id.localeCompare(b.id));
    const x = ML + (i % 5) * (cw + 0.2), y = 1.9 + Math.floor(i / 5) * (ch + 0.22);
    box(s, x, y, cw, ch, C.background2, `Produkt ${pid}`);
    const two = mods[0].produkt.length > 20, dy = two ? 0.26 : 0;
    txt(s, mods[0].produkt, { x: x + 0.14, y: y + 0.12, w: cw - 0.28, h: 0.3 + dy, fontSize: 13, bold: true, color: C.text2 });
    square(s, x + 0.14, y + 0.53 + dy, 0.14, mods[0].legacy ? X.accent2 : X.accent1);
    txt(s, chip[mods[0].betrieb], { x: x + 0.36, y: y + 0.46 + dy, w: cw - 0.5, h: 0.28, fontSize: 10, color: HEX.ink2, valign: "middle" });
    txt(s, mods.map((m, j) => ({ text: m.name, options: { breakLine: j < mods.length - 1 } })), {
      x: x + 0.14, y: y + 0.86 + dy, w: cw - 0.24, h: ch - 0.95 - dy, fontSize: 11, paraSpaceAfter: 3,
    });
  });
}

// =====================================================================
// 4  Measurement concept
// =====================================================================
{
  const s = newSlide("INHALT", {
    tracker: "Messkonzept",
    title: "24 KPIs in fünf Dimensionen machen den Migrationsfortschritt objektiv und wöchentlich messbar",
    quelle: "Quelle: KPI-Katalog (docs/migration/baseline-tracking.md); Ampel je KPI über Grün-/Gelb-Schwelle und Richtung (höher bzw. niedriger ist besser)",
    notes: "Der Katalog deckt bewusst nicht nur Performance ab, sondern auch Security, Zuverlässigkeit, Code-Qualität und Lieferfähigkeit. Entscheidend ist der Rhythmus: wöchentlich, automatisiert aus den Werkzeugen, die ohnehin laufen. So entsteht eine Nullmessung, gegen die jede Migrationswelle bewertet wird.",
  });
  const short = { P01: "Antwortzeit P95", P02: "Durchsatz", P03: "CPU-Auslastung", P04: "Heap-Verbrauch", P05: "DB-Query-Zeit", S01: "Kritische CVEs", S02: "Veraltete Dependencies", S03: "SAST-Blocker", S04: "Secrets im Code", S05: "OWASP-Top-10-Abdeckung", R01: "Verfügbarkeit", R02: "Fehlerrate", R03: "MTBF", R04: "MTTR", Q01: "Zyklomat. Komplexität", Q02: "Technical Debt Ratio", Q03: "Code-Duplikation", Q04: "Maintainability-Rating", Q05: "Bugs (Blocker/Critical)", T01: "Unit-Test-Coverage", T02: "Integrations-Coverage", T03: "Deployment-Frequenz", T04: "Build-Dauer", T05: "Change Failure Rate" };
  const unit = (k) => ({ Anzahl: "", Wert: "", Score: "", "Deploys/Woche": "/Woche" }[k.einheit] ?? ` ${k.einheit}`);
  const target = (k) => {
    if (k.kpi === "Q04") return "Soll: Rating A";
    if (k.soll === 0) return "Soll: 0";
    // A share cannot exceed 100%: "Soll: 100 %" instead of "≥ 100 %" (OWASP Top 10 coverage)
    if (k.einheit === "%" && k.soll === 100) return "Soll: 100 %";
    return `Soll: ${k.besser === "Hoch" ? "≥" : "≤"} ${nf(k.soll, k.soll % 1 ? 1 : 0)}${unit(k)}`;
  };
  const cats = [["P", "Performance"], ["S", "Security"], ["Z", "Zuverlässigkeit"], ["Q", "Code-Qualität"], ["T", "Test & DevOps"]];
  const cw = (CW - 4 * 0.2) / 5;
  cats.forEach(([letter, cat], i) => {
    const x = ML + i * (cw + 0.2), y = 1.9;
    box(s, x, y, cw, 3.45, C.background2, `Dimension ${cat}`);
    s.addShape(pres.shapes.OVAL, { x: x + 0.15, y: y + 0.17, w: 0.42, h: 0.42, fill: { color: C.text2 }, line: { type: "none" } });
    txt(s, letter, { x: x + 0.15, y: y + 0.17, w: 0.42, h: 0.42, fontFace: HEAD, fontSize: 15, color: "FFFFFF", align: "center", valign: "middle" });
    txt(s, cat, { x: x + 0.67, y: y + 0.17, w: cw - 0.75, h: 0.42, fontSize: 13, bold: true, color: C.text2, valign: "middle" });
    const ks = D.kpi_katalog.filter((k) => k.kategorie === cat);
    const runs = [];
    ks.forEach((k, j) => {
      runs.push({ text: short[k.kpi], options: { breakLine: true, fontSize: 11, color: X.dk1 } });
      runs.push({ text: target(k), options: { breakLine: j < ks.length - 1, fontSize: 10, color: HEX.ink2, paraSpaceAfter: 5 } });
    });
    txt(s, runs, { x: x + 0.15, y: y + 0.78, w: cw - 0.25, h: 2.6 });
  });
  const steps = [["Erfassen", "automatisiert aus CI/CD, APM, SonarQube, Snyk"], ["Bewerten", "Ampel je KPI gegen Grün-/Gelb-Schwelle"], ["Verdichten", "Handlungsdruck-Index je Modul und Produkt"], ["Steuern", "Wellenplanung und Architektenrunde"]];
  const sw = (CW + 3 * 0.12) / 4;
  steps.forEach(([h, t], i) => {
    const x = ML + i * (sw - 0.12);
    s.addShape(i === 0 ? pres.shapes.PENTAGON : pres.shapes.CHEVRON, { x, y: 5.6, w: sw, h: 0.95, fill: { color: C.text2 }, line: { color: "FFFFFF", width: 1.5 }, objectName: `Schritt ${h}` });
    txt(s, [{ text: `${i + 1} · ${h}`, options: { bold: true, breakLine: true, fontSize: 13 } }, { text: t, options: { fontSize: 11 } }],
      { x: x + (i === 0 ? 0.25 : 0.62), y: 5.6, w: sw - 1.0, h: 0.95, color: "FFFFFF", valign: "middle" });
  });
}

// =====================================================================
// 5  Findings: categories
// =====================================================================
sec("Befunde");
const statusSeries = (rows, key) => ["ROT", "GELB", "GRÜN"].map((st) => ({
  name: { ROT: "Rot", GELB: "Gelb", "GRÜN": "Grün" }[st], labels: rows.map((r) => r[key]), values: rows.map((r) => (r.anteile[st] < 0.005 ? 0 : r.anteile[st])),
}));
const stackedOpts = (extra) => chartBase({
  barDir: "bar", barGrouping: "stacked", chartColors: [STATUS.ROT, STATUS.GELB, STATUS["GRÜN"]],
  showValue: true, dataLabelPosition: "ctr", dataLabelFormatCode: '[<0.08]"";0 %', dataLabelFontBold: true,
  valAxisHidden: true, valAxisMinVal: 0, valAxisMaxVal: 1, catAxisOrientation: "maxMin",
  showLegend: true, legendPos: "t", barGapWidthPct: 45, dataBorder: { pt: 1.5, color: "FFFFFF" }, ...extra,
});
{
  const s = newSlide("INHALT_DATEN", {
    tracker: "Befund · Dimensionen",
    title: `${pct(D.gesamt.anteile.ROT)} aller KPI-Messungen verfehlen die Gelb-Schwelle – ${worstCat.kategorie} ist mit ${pct(worstCat.anteile.ROT)} Rot die größte Lücke`,
    quelle: `Quelle: Ist-Analyse-Arbeitsmappe, Blatt Measurements_Log, Stichtag KW ${D.meta.stichtag_kw}/2026; n = ${n720} Messungen (${D.meta.module} Module × ${D.meta.kpis} KPIs)`,
    notes: "Lesart von oben nach unten: Gesamtbild, dann die Dimensionen nach Rot-Anteil sortiert. Auffällig ist der Kontrast: Zuverlässigkeit ist überwiegend gelb und grün – der Betrieb läuft stabil. Rot sind Test und DevOps sowie Code-Qualität, also alles, was die Geschwindigkeit von Änderungen bestimmt.",
  });
  const rows = [{ kategorie: "Gesamt", anteile: D.gesamt.anteile }, ...catSorted];
  s.addChart(pres.charts.BAR, statusSeries(rows, "kategorie"), stackedOpts({ x: ML, y: 1.8, w: 7.9, h: 4.85, catAxisLabelFontSize: 13 }));
  const top = D.kpi_rangliste.slice(0, 3);
  const qual = D.kategorien.find((k) => k.kategorie === "Code-Qualität");
  const rel = D.kategorien.find((k) => k.kategorie === "Zuverlässigkeit");
  const insights = [
    [`${worstCat.kategorie}: ${pct(worstCat.anteile.ROT)} rot`, `${top.map((k) => k.metrik).join(", ")} verfehlen in ${pct(top[2].rot_anteil)} bis ${pct(top[0].rot_anteil)} der Module die Gelb-Schwelle.`],
    [`Code-Qualität: ${pct(qual.anteile.ROT)} rot`, "Duplikation und Technical Debt als Folge langjähriger Weiterentwicklung im Monolithen."],
    [`Zuverlässigkeit: nur ${pct(rel.anteile.ROT)} rot`, "Der Laufbetrieb ist stabil – das Risiko liegt in der Änderungsfähigkeit, nicht im Betrieb."],
  ];
  insights.forEach(([h, t], i) => {
    const y = 1.95 + i * 1.55;
    txt(s, h, { x: 8.95, y, w: 3.78, h: 0.36, fontSize: 14, bold: true, color: C.text2 });
    txt(s, t, { x: 8.95, y: y + 0.4, w: 3.78, h: 1.0, fontSize: 12, color: HEX.ink2 });
  });
}

// =====================================================================
// 6  Findings: clusters
// =====================================================================
{
  const s = newSlide("INHALT_DATEN", {
    tracker: "Befund · Plattformen",
    title: `Der Rückstand konzentriert sich auf Core Integration Hub und den Core-Kern – die SaaS-Produkte liegen zu ${pct(clusterById.SaaS.anteile["GRÜN"])} im Zielkorridor`,
    quelle: `Quelle: Ist-Analyse-Arbeitsmappe, Stichtag KW ${D.meta.stichtag_kw}/2026; Cluster laut Products_Modules (Cluster, Betriebsmodell_IST)`,
    notes: "Die Integrationsschicht ist der dringendste Einzelbefund: Sie verbindet alle Core-Produkte mit SAP, Auskunfteien und Versicherern. Jede Modernisierung des Kerns hängt an ihr – deshalb gehören die Integration-Gateways in die zweite Welle, sobald der Pilot das Vorgehen belegt hat.",
  });
  const label = { Integration: "Core Integration Hub · Integration", "Core-Kern": "Core-Kern (5 Produkte)", Kooperation: "Multi-Insurer Desk · Kooperation", "KI-Plattform": "Default Risk AI · KI-Plattform", SaaS: "Statement Analytics · Partner Screening · SaaS" };
  const rows = D.cluster.map((c) => ({ ...c, name: `${label[c.cluster]} – ${c.module} Module` }));
  s.addChart(pres.charts.BAR, statusSeries(rows, "name"), stackedOpts({ x: ML, y: 1.8, w: 7.9, h: 4.85 }));
  const cards = [
    [X.accent2, `Legacy-Betrieb · ${D.meta.module_legacy} Module`, pct(last.legacy), "der KPIs rot", "Monolith, Middleware und VM-Hosting (Core-Kern, Integration Hub, Multi-Insurer Desk)"],
    [X.accent1, `Container-Betrieb · ${D.meta.module_container} Module`, pctLt1(last.container), "der KPIs rot", "Statement Analytics, Partner Screening und Default Risk AI auf Kubernetes"],
  ];
  cards.forEach(([col, head, big, unit, sub], i) => {
    const y = 1.85 + i * 2.42;
    box(s, 8.85, y, 3.88, 2.22, C.background2, head);
    square(s, 9.1, y + 0.3, 0.16, col);
    txt(s, head, { x: 9.36, y: y + 0.22, w: 3.3, h: 0.32, fontSize: 13, bold: true, color: C.text2, valign: "middle" });
    txt(s, [{ text: big, options: { fontFace: HEAD, fontSize: 36, color: C.text2 } }, { text: `  ${unit}`, options: { fontSize: 13, color: HEX.ink2 } }], { x: 9.1, y: y + 0.65, w: 3.5, h: 0.75, valign: "bottom" });
    txt(s, sub, { x: 9.1, y: y + 1.5, w: 3.45, h: 0.6, fontSize: 12, color: HEX.ink2 });
  });
}

// =====================================================================
// 7  Heatmap product × dimension
// =====================================================================
{
  const s = newSlide("INHALT_DATEN", {
    tracker: "Befund · Heatmap",
    title: "Die Heatmap verortet den Handlungsbedarf: Core Integration Hub und die Core-Kernprodukte sind in Test & DevOps und Code-Qualität flächig rot",
    quelle: `Quelle: Ist-Analyse-Arbeitsmappe, Stichtag KW ${D.meta.stichtag_kw}/2026. Zahl = Anteil roter KPIs; Farbe = Ø Ampelpunkte (Grün 0, Gelb 1, Rot 2): Grün ≤ 0,5 · Gelb ≤ 1,25 · Rot > 1,25`,
    notes: "Die Heatmap verdichtet 720 Messungen auf Produktebene. Die Zahl in der Zelle ist der Anteil roter KPIs, die Farbe die durchschnittliche Ampelbewertung. Die rechte Spalte, der Handlungsdruck-Index, ist die Grundlage für die Reihenfolge der Migrationswellen.",
  });
  const cats = ["Performance", "Security", "Zuverlässigkeit", "Code-Qualität", "Test & DevOps"];
  const prods = {};
  D.module.forEach((m) => {
    const p = (prods[m.produkt] ??= { name: m.produkt, cluster: m.cluster, n: 0, cats: {}, R: 0, Y: 0, G: 0 });
    p.n += 1; p.R += m.ROT; p.Y += m.GELB; p.G += m["GRÜN"];
    cats.forEach((c) => {
      const k = (p.cats[c] ??= { R: 0, Y: 0, G: 0 });
      const mk = m.kategorien[c];
      k.R += mk.ROT; k.Y += mk.GELB; k.G += mk["GRÜN"];
    });
  });
  const list = Object.values(prods).map((p) => ({ ...p, hd: (2 * p.R + p.Y) / (2 * (p.R + p.Y + p.G)) })).sort((a, b) => b.hd - a.hd);
  const fillFor = (k) => { const n = k.R + k.Y + k.G, sc = (2 * k.R + k.Y) / n; return sc > 1.25 ? HEX.redT : sc > 0.5 ? HEX.ambT : HEX.grnT; };
  const H = { fill: { color: X.dk2 }, color: "FFFFFF", bold: true, fontSize: 11, valign: "middle" };
  const rows = [[
    { text: "Produkt", options: H }, { text: "Cluster", options: H }, { text: "Module", options: { ...H, align: "center" } },
    ...cats.map((c) => ({ text: c.replace("Zuverlässigkeit", "Zuverlässig­keit"), options: { ...H, align: "center" } })), { text: "Handlungs­druck", options: { ...H, align: "center" } },
  ]];
  list.forEach((p) => rows.push([
    { text: p.name, options: { bold: true, color: X.dk2 } },
    { text: p.cluster, options: { color: HEX.ink2 } },
    { text: String(p.n), options: { align: "center", color: HEX.ink2 } },
    ...cats.map((c) => { const k = p.cats[c]; return { text: pct(k.R / (k.R + k.Y + k.G)), options: { align: "center", fill: { color: fillFor(k) } } }; }),
    { text: pct(p.hd), options: { align: "center", bold: true, color: X.dk2 } },
  ]));
  s.addTable(rows, {
    x: ML, y: 1.85, w: CW, colW: [2.45, 1.45, 0.85, 1.25, 1.25, 1.25, 1.25, 1.25, 1.13], rowH: 0.42,
    fontFace: BODY, fontSize: 12, color: X.dk1, valign: "middle", margin: [0, 0.08, 0, 0.08],
    border: { type: "solid", pt: 1.5, color: "FFFFFF" }, autoPage: false,
  });
}

// =====================================================================
// 8  Delivery capability legacy vs. container
// =====================================================================
{
  const s = newSlide("INHALT_DATEN", {
    tracker: "Befund · Lieferfähigkeit",
    title: `Containerisierte Produkte liefern ${times(deployX)} häufiger aus – bei ${times(buildX)} kürzeren Builds und deutlich weniger fehlgeschlagenen Änderungen`,
    quelle: `Quelle: Ist-Analyse-Arbeitsmappe, Stichtag KW ${D.meta.stichtag_kw}/2026; Median je Gruppe (Legacy: ${D.meta.module_legacy} Module, Container: ${D.meta.module_container} Module); Kennzahlen angelehnt an DORA`,
    notes: "Das ist der zentrale Beleg für Container-first: Dieselbe Organisation liefert in den containerisierten Produkten mehrfach häufiger aus, mit kürzeren Builds, weniger fehlgeschlagenen Änderungen und schnellerer Wiederherstellung. Der Container allein bewirkt das nicht – es ist das Paket aus Pipeline, Tests und Entkopplung, das wir in die Breite tragen.",
  });
  const cards = [
    ["T03", "Deployment-Frequenz", "Deploys pro Woche · Soll ≥ 2", "0.0", times(deployX), "häufiger"],
    ["T04", "Build-Dauer", "Minuten · Soll ≤ 10", "0", times(buildX), "schneller"],
    ["T05", "Change Failure Rate", "Prozent · Soll ≤ 5", "0", `−${pct((pv.T05.legacy - pv.T05.container) / pv.T05.legacy)}`, "fehlgeschlagene Änderungen"],
    ["R04", "MTTR", "Minuten · Soll ≤ 30", "0", `−${pct((pv.R04.legacy - pv.R04.container) / pv.R04.legacy)}`, "Zeit bis zur Wiederherstellung"],
  ];
  const cw = (CW - 3 * 0.25) / 4;
  cards.forEach(([kid, h, sub, fmt, big, bigLabel], i) => {
    const x = ML + i * (cw + 0.25), y = 1.85;
    s.addShape(pres.shapes.RECTANGLE, { x, y, w: cw, h: 3.95, fill: { color: "FFFFFF" }, line: { color: HEX.hair, width: 1 }, objectName: `Karte ${kid}` });
    txt(s, h, { x: x + 0.2, y: y + 0.18, w: cw - 0.4, h: 0.32, fontSize: 14, bold: true, color: C.text2 });
    txt(s, sub, { x: x + 0.2, y: y + 0.5, w: cw - 0.4, h: 0.28, fontSize: 11, color: HEX.ink2 });
    const p = pv[kid];
    s.addChart(pres.charts.BAR, [{ name: h, labels: ["Legacy", "Container"], values: [p.legacy, p.container] }], chartBase({
      x: x + 0.15, y: y + 0.85, w: cw - 0.3, h: 2.2, barDir: "col", chartColors: [X.accent2, X.accent1],
      showValue: true, dataLabelPosition: "outEnd", dataLabelFormatCode: fmt, dataLabelFontBold: true, dataLabelFontSize: 13,
      valAxisHidden: true, valAxisMinVal: 0, valAxisMaxVal: Math.max(p.legacy, p.container) * 1.3, barGapWidthPct: 60, showLegend: false,
    }));
    txt(s, big, { x: x + 0.2, y: y + 3.1, w: cw - 0.4, h: 0.45, fontFace: HEAD, fontSize: 24, color: C.text2 });
    txt(s, bigLabel, { x: x + 0.2, y: y + 3.53, w: cw - 0.4, h: 0.3, fontSize: 11, color: HEX.ink2 });
  });
  box(s, ML, 6.0, CW, 0.66, C.background2, "Implikation");
  txt(s, [{ text: "Implikation: ", options: { bold: true, color: C.text2 } }, { text: "Container-first (ADR-0002) ist kein Selbstzweck – die eigenen SaaS-Produkte belegen den Effekt auf Lieferfähigkeit und Stabilität." }],
    { x: ML + 0.25, y: 6.0, w: CW - 0.5, h: 0.66, fontSize: 13, valign: "middle" });
}

// =====================================================================
// 9  Trend / baseline stability
// =====================================================================
{
  const s = newSlide("INHALT_DATEN", {
    tracker: "Befund · Baseline-Stabilität",
    title: `Die Baseline ist über acht Wochen stabil (Spannweite ${nf(trendRange * 100, 1)} Prozentpunkte) – künftige Veränderungen lassen sich der Migration zurechnen`,
    quelle: `Quelle: Ist-Analyse-Arbeitsmappe, KW ${D.meta.wochen[0]}–${D.meta.stichtag_kw}/2026; Anteil roter KPIs je Woche (n = ${n720} Messungen pro Woche)`,
    notes: "Eine Baseline ist nur dann etwas wert, wenn sie stabil ist. Acht Wochen ohne Trend bedeuten: Wenn nach dem Pilot der Rot-Anteil sinkt, ist das ein Effekt der Migration und kein Rauschen. Genau das brauchen wir, um der Geschäftsführung Fortschritt belastbar zu berichten.",
  });
  const labels = D.trend.map((t) => `KW ${t.kw}`);
  s.addChart(pres.charts.LINE, [
    { name: "Legacy-Betrieb", labels, values: D.trend.map((t) => t.legacy) },
    { name: "Gesamt", labels, values: D.trend.map((t) => t.gesamt) },
    { name: "Container-Betrieb", labels, values: D.trend.map((t) => t.container) },
  ], chartBase({
    x: ML, y: 1.8, w: 8.1, h: 4.85, chartColors: [X.accent2, HEX.gray, X.accent1], lineSize: 2, lineDataSymbol: "circle", lineDataSymbolSize: 7,
    valAxisMinVal: 0, valAxisMaxVal: 0.6, valAxisMajorUnit: 0.1, valAxisLabelFormatCode: "0 %", valGridLine: { color: HEX.hair, size: 0.5 },
    showLegend: true, legendPos: "t", catAxisLabelFontSize: 11, valAxisLabelFontSize: 11, catAxisLineShow: true,
  }));
  const items = [
    ["Endstand KW " + D.meta.stichtag_kw, `Legacy ${pct(last.legacy)} · Gesamt ${pct(last.gesamt)} · Container ${pctLt1(last.container)} rote KPIs`],
    ["Messrhythmus", "Wöchentlich, montags 09:00 – automatisiert per API aus SonarQube, Snyk, GitHub Actions und Prometheus"],
    ["Nächster Schritt", "Zielkorridore je Welle festlegen; Abweichungen gehen als Thema in die Architektenrunde"],
  ];
  items.forEach(([h, t], i) => {
    const y = 1.95 + i * 1.5;
    txt(s, h, { x: 9.05, y, w: 3.68, h: 0.34, fontSize: 14, bold: true, color: C.text2 });
    txt(s, t, { x: 9.05, y: y + 0.38, w: 3.68, h: 1.0, fontSize: 12, color: HEX.ink2 });
  });
}

// =====================================================================
// 10 Prioritization
// =====================================================================
sec("Migrationspfad");
{
  const w2 = D.wellen["Welle 2 · Kritischer Kern"].length;
  const s = newSlide("INHALT_DATEN", {
    tracker: "Priorisierung",
    title: `${["Null", "Ein", "Zwei", "Drei", "Vier", "Fünf", "Sechs", "Sieben"][w2] ?? w2} hochkritische Module mit überdurchschnittlichem Handlungsdruck bilden den kritischen Kern der Migration`,
    quelle: `Quelle: Ist-Analyse-Arbeitsmappe, Blatt Dashboard (Handlungsdruck-Index), Stichtag KW ${D.meta.stichtag_kw}/2026; Top 12 der ${D.meta.module_legacy} Legacy-Module`,
    notes: "Die Rangfolge allein reicht nicht – sie wird mit der Geschäftskritikalität kombiniert. Den Pilot starten wir dort, wo der Handlungsdruck hoch, aber die Kritikalität mittel ist: Wir lernen mit begrenztem Risiko. Der kritische Kern folgt mit erprobtem Vorgehen.",
  });
  const top = D.module.filter((m) => m.legacy).slice(0, 12);
  s.addChart(pres.charts.BAR, [{ name: "Handlungsdruck", labels: top.map((m) => `${m.name} · ${SHORT[m.produkt]}`), values: top.map((m) => m.handlungsdruck) }], chartBase({
    x: ML, y: 1.8, w: 7.9, h: 4.85, barDir: "bar", chartColors: top.map((m) => WAVE[m.welle]), showValue: true, dataLabelPosition: "outEnd",
    dataLabelFormatCode: "0 %", dataLabelFontBold: true, valAxisHidden: true, valAxisMinVal: 0, valAxisMaxVal: 1.12, catAxisOrientation: "maxMin",
    showLegend: false, barGapWidthPct: 35, catAxisLabelFontSize: 11,
  }));
  box(s, 8.85, 1.85, 3.88, 1.2, C.background2, "Definition Index");
  txt(s, [
    { text: "Handlungsdruck-Index", options: { bold: true, color: C.text2, breakLine: true, fontSize: 13 } },
    { text: "(2 × Rot + 1 × Gelb) / (2 × 24 KPIs)", options: { breakLine: true, fontSize: 12 } },
    { text: "0 % = alle Ziele erreicht · 100 % = alle KPIs rot", options: { fontSize: 11, color: HEX.ink2 } },
  ], { x: 9.08, y: 1.85, w: 3.5, h: 1.2, valign: "middle" });
  const rules = [
    ["Welle 1 · Pilot", "Höchster Druck bei mittlerer oder niedriger Kritikalität – lernen mit begrenztem Risiko"],
    ["Welle 2 · Kritischer Kern", "Kritikalität hoch und Handlungsdruck über dem Median"],
    ["Welle 3 · Breite Migration", "Übrige Legacy-Module nach erprobter Blaupause"],
  ];
  rules.forEach(([w, t], i) => {
    const y = 3.35 + i * 1.05;
    square(s, 8.85, y + 0.05, 0.2, WAVE[w]);
    txt(s, w, { x: 9.18, y, w: 3.55, h: 0.3, fontSize: 13, bold: true, color: C.text2 });
    txt(s, t, { x: 9.18, y: y + 0.32, w: 3.55, h: 0.62, fontSize: 11, color: HEX.ink2 });
  });
}

// =====================================================================
// 11 Migration waves
// =====================================================================
{
  const s = newSlide("INHALT", {
    tracker: "Migrationspfad",
    title: "Ein Pilot mit begrenztem Risiko ebnet den Weg – der kritische Kern folgt erst mit erprobtem Vorgehen",
    quelle: "Exit-Kriterium je Welle: alle KPIs der migrierten Module mindestens Gelb, Test & DevOps vollständig Grün; Zeitangaben in Projektmonaten (M1 = Januar 2027)",
    notes: "Jede Welle hat ein klares Exit-Kriterium aus dem KPI-Katalog. Welle 1 erzeugt die Blaupause: Pipeline, Container-Image, Teststrategie, Strangler-Routing über den Integration Hub. Erst wenn das trägt, gehen wir an die Integration-Gateways und die hochkritischen Module.",
  });
  // Times and content per wave come from the analysis (analysis/roadmap_model.py) - one source for slide and dashboard.
  const waves = [
    ...RM.wellen.map((w) => [w.welle, `M${w.von} – M${w.bis}`, w.inhalt]),
    ["Stabilisieren", "laufend", "Java 21 LTS, Dependency-Hygiene, MLOps- und EU-AI-Act-Nachweise für Default Risk AI"],
  ];
  const cw = (CW - 3 * 0.2) / 4;
  waves.forEach(([w, time, how], i) => {
    const x = ML + i * (cw + 0.2), y = 1.85;
    box(s, x, y, cw, 0.78, WAVE[w], w);
    txt(s, [{ text: w, options: { bold: true, fontSize: 14, breakLine: true } }, { text: time, options: { fontSize: 12 } }], { x: x + 0.18, y, w: cw - 0.3, h: 0.78, color: WAVE_INK[w], valign: "middle" });
    box(s, x, y + 0.86, cw, 3.95, C.background2, `${w} Inhalt`);
    const ids = D.wellen[w];
    const mods = ids.map((id) => modById[id]);
    let lines;
    if (mods.length <= 6) {
      lines = mods.map((m) => `${m.name} · ${SHORT[m.produkt]}`);
    } else {
      const g = {};
      [...mods].sort((a, b) => a.id.localeCompare(b.id)).forEach((m) => { g[m.produkt] = (g[m.produkt] || 0) + 1; });
      lines = Object.entries(g).map(([p, n]) => `${p} (${n})`);
    }
    txt(s, `${mods.length} Module`, { x: x + 0.18, y: y + 1.0, w: cw - 0.3, h: 0.3, fontSize: 12, bold: true, color: C.text2 });
    txt(s, lines.map((l, j) => ({ text: l, options: { breakLine: j < lines.length - 1 } })), { x: x + 0.18, y: y + 1.32, w: cw - 0.3, h: 1.85, fontSize: 11, paraSpaceAfter: 2 });
    txt(s, "Vorgehen", { x: x + 0.18, y: y + 3.25, w: cw - 0.3, h: 0.28, fontSize: 12, bold: true, color: C.text2 });
    txt(s, how, { x: x + 0.18, y: y + 3.55, w: cw - 0.3, h: 1.2, fontSize: 11, color: HEX.ink2 });
  });
}

// =====================================================================
// 12 Roadmap
// =====================================================================
{
  const s = newSlide("INHALT", {
    tracker: "Roadmap",
    title: "In 24 Monaten vom Monolithen zur containerisierten Plattform – Java 21 LTS läuft als Querschnittsthema mit",
    quelle: "Quelle: Migrations-Roadmap P0–P5 (docs/migration), Java-Roadmap (ADR-0004); Start M1 = Januar 2027 angenommen; ◆ = Meilenstein",
    notes: "Die Phasen P0 bis P5 strukturieren die Technik, die Wellen strukturieren die Module. Beides überlappt bewusst: Orchestrierung und Observability werden aufgebaut, während die erste Welle läuft. Java 21 wird modulweise mitgezogen – kein eigenes Großprojekt.",
  });
  const tx = 3.6, tw = W - ML - tx, mw = tw / 24;
  const xm = (m) => tx + (m - 1) * mw; // start of month m
  for (let q = 0; q < 8; q++) {
    txt(s, `Q${(q % 4) + 1} ${2027 + Math.floor(q / 4)}`, { x: xm(q * 3 + 1), y: 1.8, w: 3 * mw, h: 0.28, fontSize: 10, color: HEX.ink2, align: "center" });
    if (q > 0) s.addShape(pres.shapes.LINE, { x: xm(q * 3 + 1), y: 2.1, w: 0, h: 4.55, line: { color: HEX.hair, width: 0.75 } });
  }
  const groups = [
    ["PHASEN", RM.phasen.map((z) => [z.label, z.von, z.bis, C.text2])],
    ["MIGRATIONSWELLEN", RM.wellen.map((z) => [z.label.replace(" Migration", ""), z.von, z.bis, WAVE[z.welle], z.meilenstein])],
    ["QUERSCHNITT", RM.querschnitt.map((z) => [z.label, z.von, z.bis, HEX.stab, z.meilenstein, true])],
  ];
  let y = 2.12;
  groups.forEach(([g, rows]) => {
    txt(s, g, { x: ML, y, w: 2.9, h: 0.24, fontSize: 10, bold: true, color: C.accent1, charSpacing: 1 });
    y += 0.27;
    rows.forEach(([label, a, b, col, ms, msLeft]) => {
      txt(s, label, { x: ML, y, w: 2.9, h: 0.36, fontSize: 12, valign: "middle" });
      s.addShape(pres.shapes.RECTANGLE, { x: xm(a), y: y + 0.07, w: (b - a + 1) * mw, h: 0.22, fill: { color: col }, line: { type: "none" }, objectName: label });
      if (ms) {
        const dx = xm(b + 1) - 0.11;
        s.addShape(pres.shapes.DIAMOND, { x: dx, y: y + 0.05, w: 0.24, h: 0.26, fill: { color: X.dk2 }, line: { color: "FFFFFF", width: 1 } });
        if (msLeft) txt(s, ms, { x: dx - 2.9, y, w: 2.75, h: 0.36, fontSize: 11, bold: true, color: X.dk1, valign: "middle", align: "right" });
        else txt(s, ms, { x: dx + 0.32, y, w: 2.6, h: 0.36, fontSize: 11, bold: true, color: C.text2, valign: "middle" });
      }
      y += 0.36;
    });
    y += 0.08;
  });
}

// =====================================================================
// 13 Target path (plan vs. measurement)
// =====================================================================
{
  const z = RM.zielpfad;
  const ms = z.meilensteine;
  const base = z.ist_baseline;
  const letzter = z.plan[z.plan.length - 1];
  const s = newSlide("INHALT_DATEN", {
    tracker: "Zielpfad",
    title: `Woran der Fortschritt gemessen wird: Der Rot-Anteil sinkt planmäßig von ${pct(base.rot[base.rot.length - 1])} auf ${pct(ms[0].rot_plan)} in Monat ${ms[0].monat} und ${letzter < 0.01 ? "unter 1 %" : pct(letzter)} bis Monat ${RM.monate}`,
    quelle: `Zielpfad = Plan aus Wellen und Exit-Kriterium. ${z.annahme} Die wöchentliche Baseline-Messung läuft als Ist-Linie dagegen.`,
    notes: "Eine Roadmap sagt, wann etwas passiert — nicht, was die Kennzahlen dann erreichen müssen. Der Zielpfad macht genau das messbar: Nach jeder Welle muss der Rot-Anteil auf einem bestimmten Niveau liegen. Die wöchentliche Messung läuft dagegen, und wir sehen in Monat neun, ob wir auf Kurs sind, statt es erst am Ende zu merken. Wichtig: Die Baseline schwankt um rund eineinhalb Prozentpunkte; erst eine Abweichung darüber hinaus ist ein Befund.",
  });

  // Left half: plan over the project months, with the measured baseline behind it
  const px0 = ML, pw = 7.5, py0 = 1.85, ph = 4.0;
  const maxY = Math.max(...z.plan, ...base.rot) * 1.1;
  const xAt = (m) => px0 + 0.55 + (m / RM.monate) * (pw - 0.75);
  const yAt = (v) => py0 + ph - (v / maxY) * ph;

  [0, 0.1, 0.2, 0.3, 0.4].filter((t) => t <= maxY).forEach((t) => {
    s.addShape(pres.shapes.LINE, { x: px0 + 0.55, y: yAt(t), w: pw - 0.75, h: 0, line: { color: HEX.hair, width: 0.75 } });
    txt(s, pct(t), { x: px0 - 0.05, y: yAt(t) - 0.12, w: 0.55, h: 0.24, fontSize: 10, color: HEX.muted, align: "right" });
  });
  // Plan line as a chain of short segments (pptxgenjs has no polyline)
  for (let m = 0; m < RM.monate; m++) {
    const x1 = xAt(m), y1 = yAt(z.plan[m]), x2 = xAt(m + 1), y2 = yAt(z.plan[m + 1]);
    s.addShape(pres.shapes.LINE, { x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1),
      line: { color: HEX.gray, width: 2, dashType: "dash" }, flipV: y2 > y1 });
  }
  ms.forEach((m) => {
    s.addShape(pres.shapes.LINE, { x: xAt(m.monat), y: py0, w: 0, h: ph, line: { color: X.accent4, width: 1.5 } });
    s.addShape(pres.shapes.OVAL, { x: xAt(m.monat) - 0.07, y: yAt(m.rot_plan) - 0.07, w: 0.14, h: 0.14, fill: { color: X.dk2 }, line: { type: "none" } });
    const ly = py0 + 0.05 + (ms.indexOf(m) % 2) * 0.62;
    txt(s, [{ text: m.label, options: { bold: true, breakLine: true } }, { text: `M${m.monat} · ${pctLt1(m.rot_plan)}` }],
      { x: xAt(m.monat) - 1.45, y: ly, w: 1.35, h: 0.56, fontSize: 9.5, color: X.dk1, align: "right" });
  });
  // Actual value of the baseline at the starting point
  s.addShape(pres.shapes.OVAL, { x: xAt(0) - 0.09, y: yAt(base.rot[base.rot.length - 1]) - 0.09, w: 0.18, h: 0.18, fill: { color: X.accent1 }, line: { color: "FFFFFF", width: 1 } });
  // Legend below the axis - a label at the point would cross the plan line
  s.addShape(pres.shapes.OVAL, { x: px0 + 0.55, y: py0 + ph + 0.46, w: 0.14, h: 0.14, fill: { color: X.accent1 }, line: { type: "none" } });
  txt(s, `Ist KW ${base.wochen[base.wochen.length - 1]} (gemessen): ${pct(base.rot[base.rot.length - 1])}`,
    { x: px0 + 0.78, y: py0 + ph + 0.36, w: 2.6, h: 0.32, fontSize: 10.5, color: X.dk1, valign: "middle" });
  s.addShape(pres.shapes.LINE, { x: px0 + 3.5, y: py0 + ph + 0.53, w: 0.3, h: 0, line: { color: HEX.gray, width: 2, dashType: "dash" } });
  txt(s, "Zielpfad (Plan)", { x: px0 + 3.92, y: py0 + ph + 0.36, w: 1.8, h: 0.32, fontSize: 10.5, color: X.dk1, valign: "middle" });
  [0, 6, 12, 18, 24].forEach((m) => txt(s, m === 0 ? "Start" : `M${m}`, { x: xAt(m) - 0.4, y: py0 + ph + 0.08, w: 0.8, h: 0.25, fontSize: 10, color: HEX.muted, align: "center" }));
  txt(s, "Anteil roter KPI-Messungen", { x: px0, y: py0 - 0.35, w: 4, h: 0.28, fontSize: 11, bold: true, color: C.text2 });

  // Right column: milestones and measurement rules
  const rx = 8.5, rw = W - ML - rx;
  txt(s, "Was nach jeder Welle gilt", { x: rx, y: 1.8, w: rw, h: 0.3, fontSize: 13, bold: true, color: C.text2 });
  ms.forEach((m, i) => {
    const y = 2.2 + i * 1.0;
    box(s, rx, y, rw, 0.88, C.background2, m.label);
    square(s, rx + 0.18, y + 0.33, 0.16, X.accent4);
    txt(s, [{ text: `Monat ${m.monat} · ${m.label}`, options: { bold: true, fontSize: 12, color: C.text2, breakLine: true } },
            { text: `Plan ${pctLt1(m.rot_plan)} · nur diese Wellen fertig ${pctLt1(m.rot_wellen_fertig)}`, options: { fontSize: 11, color: HEX.ink2 } }],
      { x: rx + 0.42, y: y + 0.1, w: rw - 0.6, h: 0.7 });
  });
  box(s, rx, 5.3, rw, 1.35, HEX.navy2, "Messregeln");
  txt(s, [{ text: "Messregeln: ", options: { bold: true, color: "FFFFFF" } },
          { text: `Die Baseline schwankt um ±${nf(2 * D.verlauf.rauschen.gesamt.sd * 100, 1)} Prozentpunkte. Ein Befund liegt erst außerhalb dieses Rauschbands; ein Ampelwechsel zählt erst, wenn er in der Folgewoche hält.`, options: { color: HEX.onNavy } }],
    { x: rx + 0.25, y: 5.3, w: rw - 0.5, h: 1.35, fontSize: 11.5, valign: "middle" });
}

// =====================================================================
// 14 Target picture / impact
// =====================================================================
{
  const b = D.benchmark;
  const s = newSlide("INHALT_DATEN", {
    tracker: "Zielbild",
    title: `Erreicht der Bestand das heutige Niveau der Container-Produkte, sinkt der Rot-Anteil von ${pct(b.ist.ROT)} auf ${pctLt1(b.ziel_container_niveau.ROT)}`,
    quelle: "Quelle: Ist-Analyse-Arbeitsmappe, KW 46/2026; Zielbild = Legacy-Module auf dem heutigen Median der containerisierten Produkte je KPI (interner Benchmark, kein Automatismus)",
    notes: "Statt externer Benchmarks nutzen wir einen internen: das Niveau, das unsere eigenen Container-Produkte heute schon erreichen. Das ist realistisch und für die Teams greifbar. Wichtig: Der Effekt entsteht durch Pipeline, Testautomatisierung und Entkopplung – der Container ist das Vehikel, nicht die Ursache.",
  });
  const rows = [{ name: "Ist · KW 46", anteile: b.ist }, { name: "Zielbild · Container-Niveau", anteile: b.ziel_container_niveau }];
  s.addChart(pres.charts.BAR, statusSeries(rows, "name"), stackedOpts({ x: ML, y: 1.8, w: 4.9, h: 4.85, barDir: "col", catAxisOrientation: "minMax", barGapWidthPct: 55, dataLabelFontSize: 12 }));
  const kpis = ["T03", "T04", "T05", "R04", "T01", "P01"];
  const fmt = (p, v) => `${nf(v, p.kpi === "T03" ? 1 : 0)}`;
  const H = { fill: { color: X.dk2 }, color: "FFFFFF", bold: true, fontSize: 12, valign: "middle" };
  const trows = [[{ text: "Wesentliche Hebel (Median)", options: H }, { text: "Legacy heute", options: { ...H, align: "right" } }, { text: "Container heute", options: { ...H, align: "right" } }, { text: "Soll", options: { ...H, align: "right" } }]];
  kpis.forEach((k) => {
    const p = pv[k];
    const unit = p.einheit === "Deploys/Woche" ? "/Wo." : p.einheit === "%" ? " %" : ` ${p.einheit}`;
    trows.push([
      { text: p.metrik, options: { color: X.dk2, bold: true } },
      { text: fmt(p, p.legacy) + unit, options: { align: "right" } },
      { text: fmt(p, p.container) + unit, options: { align: "right", bold: true, color: X.dk2 } },
      { text: `${p.besser === "Hoch" ? "≥" : "≤"} ${nf(p.soll)}${unit}`, options: { align: "right", color: HEX.ink2 } },
    ]);
  });
  s.addTable(trows, {
    x: 5.85, y: 1.85, w: 6.88, colW: [2.98, 1.3, 1.45, 1.15], rowH: 0.44, fontFace: BODY, fontSize: 12, color: X.dk1, valign: "middle",
    margin: [0, 0.1, 0, 0.1], border: { type: "solid", pt: 0.75, color: HEX.hair }, autoPage: false,
  });
  box(s, 5.85, 5.2, 6.88, 1.45, C.background2, "Lesart");
  txt(s, [{ text: "Lesart: ", options: { bold: true, color: C.text2 } }, { text: "Das heutige Median-Niveau der eigenen Container-Produkte dient als realistischer Zielwert. Der Effekt entsteht nicht durch den Container allein, sondern durch CI/CD, Testautomatisierung und entkoppelte Architektur." }],
    { x: 6.1, y: 5.2, w: 6.4, h: 1.45, fontSize: 12, valign: "middle" });
}

// =====================================================================
// 15 Effort & budget
// =====================================================================
{
  const s = newSlide("INHALT", {
    tracker: "Aufwand und Budget",
    title: `Die Kern-Migration erfordert ${span(BS.kern.pt_min, BS.kern.pt_max)} Personentage – mit Infrastruktur, Lizenzen und Enablement liegt das Gesamtbild bei ${mio(BS.gesamt.min, BS.gesamt.max)}`,
    quelle: `Quelle: Grobschätzung (docs/estimation, analysis/budget_model.py): ${B.verrechnungssatz_eur_h} €/h interner Verrechnungssatz, ${B.team} Personen Kernteam, ${B.pt_je_jahr} produktive PT/Jahr; Gesamtbild = Summe der Bandbreiten über ${B.laufzeit_jahre * 12} Monate, ohne Risikopuffer und Parallelbetrieb; indikativ`,
    notes: "Die Schätzung ist bewusst als Bandbreite angegeben. Der größte Block ist die Strangler-Fig-Phase mit 40 Prozent. Genauer wird sie mit einer echten Abhängigkeits- und Code-Analyse der Core-Plattform – das wäre ein Ergebnis der ersten 30 Tage.",
  });
  const phases = B.phasen.map((p) => [p.phase, p.pt_min, p.pt_max, tsd(p.eur_min, p.eur_max)]);
  txt(s, "Aufwand Kern-Migration je Phase (Personentage)", { x: ML, y: 1.8, w: 7.4, h: 0.3, fontSize: 13, bold: true, color: C.text2 });
  const sx = 3.15, sw = 3.2, scale = sw / 600;
  [0, 200, 400, 600].forEach((v) => {
    s.addShape(pres.shapes.LINE, { x: sx + v * scale, y: 2.25, w: 0, h: 3.8, line: { color: HEX.hair, width: 0.75 } });
    txt(s, nf(v), { x: sx + v * scale - 0.3, y: 6.08, w: 0.6, h: 0.25, fontSize: 10, color: HEX.muted, align: "center" });
  });
  phases.forEach(([label, lo, hi, eur], i) => {
    const y = 2.32 + i * 0.62;
    txt(s, label, { x: ML, y, w: 2.45, h: 0.42, fontSize: 12, valign: "middle" });
    s.addShape(pres.shapes.RECTANGLE, { x: sx, y: y + 0.08, w: lo * scale, h: 0.26, fill: { color: C.accent1 }, line: { type: "none" } });
    s.addShape(pres.shapes.RECTANGLE, { x: sx + lo * scale, y: y + 0.08, w: (hi - lo) * scale, h: 0.26, fill: { color: "86B6EF" }, line: { type: "none" } });
    txt(s, [{ text: `${nf(lo)}–${nf(hi)} PT`, options: { bold: true, color: X.dk1 } }, { text: `  ${eur}`, options: { color: HEX.ink2 } }], { x: sx + hi * scale + 0.12, y, w: 2.2, h: 0.42, fontSize: 11, valign: "middle" });
  });
  square(s, ML, 6.48, 0.14, X.accent1);
  txt(s, "Untergrenze", { x: ML + 0.22, y: 6.43, w: 1.2, h: 0.24, fontSize: 10, color: HEX.ink2 });
  square(s, ML + 1.45, 6.48, 0.14, "86B6EF");
  txt(s, "Bandbreite bis Obergrenze", { x: ML + 1.67, y: 6.43, w: 2.4, h: 0.24, fontSize: 10, color: HEX.ink2 });

  const x0 = 8.85, w0 = W - ML - x0;
  txt(s, "Zusätzliche Kostenblöcke", { x: x0, y: 1.8, w: w0, h: 0.3, fontSize: 13, bold: true, color: C.text2 });
  const blocks = B.kostenbloecke.map((k) => [k.kurz, `${tsd(k.min, k.max)}${k.pro_jahr ? " p. a." : ""}`]);
  s.addTable(blocks.map(([a, b2]) => [{ text: a }, { text: b2, options: { align: "right", bold: true, color: X.dk2 } }]), {
    x: x0, y: 2.25, w: w0, colW: [w0 - 1.55, 1.55], rowH: 0.5, fontFace: BODY, fontSize: 12, color: X.dk1, valign: "middle",
    margin: [0, 0.08, 0, 0.08], border: [{ type: "none" }, { type: "none" }, { type: "solid", pt: 0.75, color: HEX.hair }, { type: "none" }], autoPage: false,
  });
  box(s, x0, 4.6, w0, 2.0, C.background2, "Gesamtbild");
  txt(s, [
    { text: "Kern-Migration", options: { fontSize: 12, color: HEX.ink2, breakLine: true } },
    { text: `≈ ${mio(BS.kern.eur_min, BS.kern.eur_max)}`, options: { fontFace: HEAD, fontSize: 22, color: C.text2, breakLine: true } },
    { text: `Gesamtbild inkl. Infrastruktur, Lizenzen, Schulung, Compliance (${B.laufzeit_jahre * 12} Monate)`, options: { fontSize: 12, color: HEX.ink2, breakLine: true, paraSpaceBefore: 8 } },
    { text: `≈ ${mio(BS.gesamt.min, BS.gesamt.max)}`, options: { fontFace: HEAD, fontSize: 22, color: C.text2 } },
  ], { x: x0 + 0.25, y: 4.72, w: w0 - 0.5, h: 1.8, valign: "middle" });
}

// =====================================================================
// 16 Implementation / change
// =====================================================================
sec("Umsetzung");
{
  const s = newSlide("INHALT", {
    tracker: "Umsetzung",
    title: "Akzeptanz entsteht durch Beteiligung: Architektenrunde, Piloten und messbare Ergebnisse im 90-Tage-Rhythmus",
    quelle: "Quelle: Change-Prozess (docs/process); Prinzipien: früh einbeziehen statt verordnen, Nutzen in Zahlen belegen, Piloten statt Grundsatzdebatten",
    notes: "Technologie-Migration scheitert selten an Technik, sondern an Akzeptanz. Deshalb trenne ich in der Architektenrunde Diskussion und Entscheidung, arbeite mit Entscheidungsvorlagen und Protokoll – und lasse Zahlen sprechen: Build- und Deploy-Zeit vorher und nachher, aus derselben Baseline.",
  });
  const phases = [
    ["Tage 1–30 · Verstehen", ["Architektur, Produkt-Roadmap und Kundenversprechen aufnehmen", "Architektenrunde etablieren: Themenliste, Entscheidungsvorlage, Protokoll", "Baseline-Messung automatisieren"]],
    ["Tage 31–60 · Erster Beitrag", ["Pilot-Welle entscheidungsreif aufbereiten", "Container-Pipeline als Blaupause im Pilotteam", "Build- und Deploy-Zeit vorher/nachher belegen"]],
    ["Tage 61–90 · Struktur", ["Expertenrunden produktiv aufsetzen", "Roadmap mit der Geschäftsführung abstimmen", "Wellen 2 und 3 mit Budget und Kapazität hinterlegen"]],
  ];
  const pw = (CW + 2 * 0.15) / 3;
  phases.forEach(([h, items], i) => {
    const x = ML + i * (pw - 0.15);
    s.addShape(i === 0 ? pres.shapes.PENTAGON : pres.shapes.CHEVRON, { x, y: 1.85, w: pw, h: 0.62, fill: { color: C.text2 }, line: { color: "FFFFFF", width: 1.5 }, objectName: h });
    txt(s, h, { x: x + (i === 0 ? 0.25 : 0.45), y: 1.85, w: pw - 0.8, h: 0.62, fontSize: 14, bold: true, color: "FFFFFF", valign: "middle" });
    txt(s, items.map((t, j) => ({ text: t, options: { bullet: { indent: 14 }, breakLine: j < items.length - 1 } })),
      { x: x + 0.1, y: 2.7, w: pw - 0.45, h: 1.9, fontSize: 14, paraSpaceAfter: 6 });
  });
  txt(s, "Wer wie eingebunden wird", { x: ML, y: 4.85, w: 6, h: 0.3, fontSize: 13, bold: true, color: C.text2 });
  const sh = [["Geschäftsführung", "Entscheidungsvorlagen, Roadmap"], ["Leitung Software­entwicklung", "Gemeinsame Priorisierung, Kapazität"], ["Architektenrunde", "ADRs, Review-Runden"], ["Entwicklungsteams", "Piloten, Schulung, Pair-Programming"], ["Betrieb / IT", "Container-Plattform von Beginn an"], ["Fachbereiche & Kunden", "Demo-Termine, Release-Notes"]];
  const tw2 = (CW - 5 * 0.15) / 6;
  sh.forEach(([r, t], i) => {
    const x = ML + i * (tw2 + 0.15);
    box(s, x, 5.25, tw2, 1.3, C.background2, r);
    txt(s, [{ text: r, options: { bold: true, color: C.text2, breakLine: true, fontSize: 12 } }, { text: t, options: { fontSize: 11, color: HEX.ink2 } }], { x: x + 0.14, y: 5.37, w: tw2 - 0.26, h: 1.1 });
  });
}

// =====================================================================
// 17 Decisions required
// =====================================================================
{
  const s = newSlide("DUNKEL", {
    tracker: "Entscheidungsbedarf",
    title: "Drei Entscheidungen der Geschäftsführung ermöglichen den Start im ersten Quartal 2027",
    quelle: "Budgetrahmen Pilot = Phasen P0 und P1 laut Grobschätzung (docs/estimation)",
    notes: `Ich schließe mit konkreten Entscheidungen statt mit einer Zusammenfassung. Keine davon bindet das Gesamtbudget: Die Baseline und die Leitprinzipien kosten wenig, der Pilot ist auf rund ${nf(BS.pilot.min / 1000)} bis ${nf(BS.pilot.max / 1000)} Tausend Euro begrenzt und liefert nach 90 Tagen belastbare Zahlen für die nächste Entscheidung.`,
  });
  const cards = [
    ["Baseline verbindlich machen", "KPI-Katalog mit 24 KPIs für alle 30 Module bestätigen, Messung wöchentlich automatisieren, Verantwortliche je Produkt benennen."],
    ["Leitprinzipien beschließen", "Container-first (ADR-0002), Strangler-Fig (ADR-0001) und Java 21 LTS (ADR-0004) als verbindliche Leitplanken der Architektenrunde."],
    ["Pilot-Welle freigeben", `Kundenportal (GWT) und Mahnwesen als Pilot; Budgetrahmen ${pilotRahmen}; Ergebnisbericht nach 90 Tagen.`],
  ];
  const cw = (CW - 2 * 0.3) / 3;
  cards.forEach(([h, t], i) => {
    const x = ML + i * (cw + 0.3), y = 2.0;
    box(s, x, y, cw, 3.2, HEX.navy2, h);
    s.addShape(pres.shapes.OVAL, { x: x + 0.3, y: y + 0.3, w: 0.6, h: 0.6, fill: { color: C.accent1 }, line: { type: "none" } });
    txt(s, String(i + 1), { x: x + 0.3, y: y + 0.3, w: 0.6, h: 0.6, fontFace: HEAD, fontSize: 22, color: "FFFFFF", align: "center", valign: "middle" });
    txt(s, h, { x: x + 0.3, y: y + 1.1, w: cw - 0.6, h: 0.45, fontSize: 16, bold: true, color: "FFFFFF" });
    txt(s, t, { x: x + 0.3, y: y + 1.62, w: cw - 0.6, h: 1.5, fontSize: 14, color: HEX.onNavy });
  });
  txt(s, [{ text: "Ergebnis nach 90 Tagen: ", options: { bold: true, color: "FFFFFF" } }, { text: "Pilot-Pipeline produktiv, messbarer Vorher-/Nachher-Effekt, abgestimmte Roadmap für Welle 2." }],
    { x: ML, y: 5.6, w: CW, h: 0.5, fontSize: 15, color: HEX.onNavy, valign: "middle" });
}

// =====================================================================
// 18 Appendix: KPI catalog
// =====================================================================
sec("Anhang");
{
  const s = newSlide("INHALT", {
    tracker: "Anhang",
    title: "KPI-Katalog mit Sollwerten und Ampelschwellen",
    quelle: "Quelle: Ist-Analyse-Arbeitsmappe, Blatt KPI_Definitions; Ampel: Grün ab Grün-Schwelle (= Soll), Gelb ab Gelb-Schwelle, sonst Rot",
    notes: "Referenz für Rückfragen: alle 24 KPIs mit Richtung, Sollwert, Gelb-Schwelle und Messwerkzeug.",
  });
  const H = { fill: { color: X.dk2 }, color: "FFFFFF", bold: true, valign: "middle" };
  const rows = [["KPI", "Dimension", "Metrik", "Einheit", "Richtung", "Soll", "Gelb ab", "Messmethode"].map((h, i) => ({ text: h, options: { ...H, align: i >= 5 && i <= 6 ? "right" : "left" } }))];
  D.kpi_katalog.forEach((k, i) => {
    const f = i % 2 ? {} : { fill: { color: "F5F7FA" } };
    const d = (v) => nf(v, v % 1 ? 1 : 0);
    rows.push([
      { text: k.kpi, options: { ...f, bold: true, color: X.dk2 } }, { text: k.kategorie, options: f }, { text: k.metrik, options: f },
      { text: k.einheit, options: f }, { text: k.besser === "Hoch" ? "↑ höher besser" : "↓ niedriger besser", options: { ...f, color: HEX.ink2 } },
      { text: d(k.soll), options: { ...f, align: "right" } }, { text: d(k.gelb), options: { ...f, align: "right" } }, { text: k.tool, options: { ...f, color: HEX.ink2 } },
    ]);
  });
  s.addTable(rows, {
    x: ML, y: 1.62, w: CW, colW: [0.62, 1.75, 3.05, 1.35, 1.6, 0.8, 0.9, 2.053], rowH: 0.205, fontFace: BODY, fontSize: 10, color: X.dk1,
    valign: "middle", margin: [0, 0.06, 0, 0.06], border: { type: "none" }, autoPage: false,
  });
}

// =====================================================================
// 19 Appendix: data basis
// =====================================================================
{
  const s = newSlide("INHALT", {
    tracker: "Anhang",
    title: "Datenbasis, Annahmen und Reproduzierbarkeit",
    quelle: "Repository: https://github.com/nlahoua/strangler-risk-platform · analysis/ (Daten & Auswertung) · presentation/ (diese Präsentation) · frontend/ (Web-Dashboard)",
    notes: "Die gesamte Kette ist reproduzierbar: Ein Skript erzeugt die Arbeitsmappe, Excel rechnet die Ampeln, ein zweites Skript wertet aus, und Präsentation wie Web-Dashboard lesen dieselbe Ergebnisdatei. Mit echten Messwerten aus den Werkzeugen bleibt die Pipeline unverändert.",
  });
  const steps = [["build_workbook.py", "Datengenerator, Seed 2026"], ["Arbeitsmappe .xlsx", "Excel-Formeln, Ampel-Logik, Dashboard"], ["analyze_baseline.py", "Auswertung, Wellenlogik"], ["baseline_results.json", "Single Source of Truth"]];
  const bw = 2.2, gap = 0.36;
  steps.forEach(([h, t], i) => {
    const x = ML + i * (bw + gap);
    box(s, x, 1.9, bw, 1.3, C.background2, h);
    txt(s, [{ text: h, options: { bold: true, color: C.text2, breakLine: true, fontSize: 12 } }, { text: t, options: { fontSize: 11, color: HEX.ink2 } }], { x: x + 0.13, y: 1.9, w: bw - 0.22, h: 1.3, valign: "middle" });
    s.addShape(pres.shapes.LINE, { x: x + bw + 0.05, y: 2.55, w: gap - 0.1, h: 0, line: { color: HEX.gray, width: 1.5, endArrowType: "triangle" } });
  });
  const ex = ML + 4 * (bw + gap);
  [["Präsentation", "pptxgenjs"], ["Web-Dashboard", "React · Docker"]].forEach(([h, t], i) => {
    box(s, ex, 1.9 + i * 0.7, W - ML - ex, 0.6, C.text2, h);
    txt(s, [{ text: h, options: { bold: true, breakLine: true } }, { text: t, options: { color: HEX.onNavy } }], { x: ex + 0.12, y: 1.9 + i * 0.7, w: W - ML - ex - 0.2, h: 0.6, fontSize: 11, color: "FFFFFF", valign: "middle" });
  });
  const cols = [
    ["Datenbasis", `${nf(D.meta.messpunkte)} synthetische Messpunkte (${D.meta.module} Module × ${D.meta.kpis} KPIs × ${D.meta.wochen.length} Wochen), reproduzierbar über einen festen Seed. Messwerte aus einem Reifegrad je Modul und Dimension abgeleitet und gegen die Ampelschwellen kalibriert.`],
    ["Annahmen", "Produktportfolio aus öffentlichen Informationen; Modulschnitt, Kritikalität, Teamzuordnung und Betriebsmodell sind plausible Annahmen. Kostensätze: 110 €/h intern, 210 produktive PT pro Jahr."],
    ["Grenzen", "Keine echten Unternehmensdaten – die Befunde illustrieren Methodik und Steuerungslogik. Mit realen Messwerten (API-Anbindung an CI/CD, SonarQube, Snyk, APM) bleibt die Pipeline unverändert nutzbar."],
  ];
  const cw = (CW - 2 * 0.3) / 3;
  cols.forEach(([h, t], i) => {
    const x = ML + i * (cw + 0.3);
    txt(s, h, { x, y: 3.7, w: cw, h: 0.36, fontSize: 15, bold: true, color: C.text2 });
    txt(s, t, { x, y: 4.15, w: cw, h: 2.5, fontSize: 14, color: X.dk1 });
  });
}

// ---------- Write ----------
(async () => {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  await pres.writeFile({ fileName: OUT });
  await postprocess(OUT, THEME);
  fs.writeFileSync(path.join(OUT_DIR, "slides.json"), JSON.stringify(MANIFEST.map((m) => ({ ...m, bild: `slide-${String(m.nr).padStart(2, "0")}.png` })), null, 2));
  console.log(`geschrieben: ${path.relative(ROOT, OUT)}`);
})().catch((e) => { console.error(e); process.exit(1); });
