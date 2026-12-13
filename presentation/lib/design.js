// Shared design system of the presentations (management presentation and technical perspective):
// colors, fonts, grid, format helpers and a deck with the four slide masters.
//   const { createDeck, X, HEX } = require("./lib/design");
//   const deck = createDeck({ title, subject });  deck.newSlide("INHALT", { tracker, title, quelle, notes });
const pptxgen = require("pptxgenjs");

// ---------- Colors (identical to the web dashboard: frontend/src/styles.css) ----------
const THEME = {
  name: "Risk Platform Transformation",
  colors: {
    dk1: "1A1A1A", lt1: "FFFFFF", dk2: "0B1F3A", lt2: "EEF2F7",
    accent1: "2A78D6", accent2: "EB6834", accent3: "1BAF7A",
    accent4: "FAB219", accent5: "D03B3B", accent6: "0CA30C",
    hlink: "2A78D6", folHlink: "6250D6",
  },
};
const X = THEME.colors;
const HEX = {
  ink2: "4A4945", muted: "6B6A65", hair: "E1E0D9", gray: "898781", stab: "B8B7B0",
  redT: "F4CCCC", ambT: "FCE8B2", grnT: "D9EAD3", navy2: "13294B", onNavy: "D6DEE8", onNavyMuted: "AEB9C7",
  blueLight: "86B6EF", tint2: "F5F7FA",
};
const STATUS = { ROT: X.accent5, GELB: X.accent4, "GRÜN": X.accent6 };

// ---------- Grid and fonts ----------
const W = 13.333, ML = 0.6, CW = W - 2 * ML;
const HEAD = "Georgia", BODY = "Arial", CHART_FONT = "+mn-lt";

// ---------- Format helpers ----------
const nf = (v, d = 0) => Number(v).toLocaleString("de-DE", { minimumFractionDigits: d, maximumFractionDigits: d });
const pct = (v, d = 0) => `${nf(v * 100, d)} %`;
const pctLt1 = (v) => (v < 0.01 ? "< 1 %" : pct(v));
const times = (v) => `${nf(v, 1).replace(/,0$/, "")}×`;

/** New deck with the masters TITEL, INHALT, INHALT_DATEN (notice "synthetische Daten") and DUNKEL. */
function createDeck({ title, subject, author = "Lahouague Nizar" }) {
  const pres = new pptxgen();
  pres.layout = "LAYOUT_WIDE";
  pres.author = author;
  pres.company = "Diskussionsgrundlage";
  pres.title = title;
  pres.subject = subject;
  pres.theme = { headFontFace: HEAD, bodyFontFace: BODY };
  const C = pres.SchemeColor;

  const phTracker = (color) => ({ placeholder: { options: { name: "tracker", type: "body", x: ML, y: 0.32, w: 8.6, h: 0.3, fontFace: BODY, fontSize: 10, bold: true, color, charSpacing: 1, margin: 0, valign: "middle" }, text: "" } });
  const phTitle = (color) => ({ placeholder: { options: { name: "title", type: "title", x: ML, y: 0.68, w: CW, h: 0.95, fontFace: HEAD, fontSize: 24, color, valign: "top", align: "left", margin: 0 }, text: "" } });
  const phQuelle = (color) => ({ placeholder: { options: { name: "quelle", type: "body", x: ML, y: 6.86, w: 11.2, h: 0.4, fontFace: BODY, fontSize: 10, color, valign: "top", margin: 0 }, text: "" } });
  const slideNo = (color) => ({ x: 12.23, y: 6.86, w: 0.5, h: 0.3, fontFace: BODY, fontSize: 10, color, align: "right" });
  const sticker = [
    { rect: { x: 9.83, y: 0.3, w: 2.9, h: 0.32, fill: { color: "FFFFFF" }, line: { color: HEX.muted, width: 0.75 } } },
    { text: { text: "ILLUSTRATIV · SYNTHETISCHE DATEN", options: { x: 9.83, y: 0.3, w: 2.9, h: 0.32, fontFace: BODY, fontSize: 10, bold: true, color: HEX.ink2, align: "center", valign: "middle", margin: 0 } } },
  ];
  pres.defineSlideMaster({
    title: "TITEL", background: { color: X.dk2 },
    objects: [
      { placeholder: { options: { name: "kicker", type: "body", x: 0.8, y: 1.15, w: 7.2, h: 0.35, fontFace: BODY, fontSize: 11, bold: true, color: HEX.blueLight, charSpacing: 1, margin: 0 }, text: "" } },
      { placeholder: { options: { name: "title", type: "title", x: 0.8, y: 1.6, w: 7.0, h: 1.75, fontFace: HEAD, fontSize: 40, color: "FFFFFF", valign: "top", align: "left", margin: 0 }, text: "" } },
      { placeholder: { options: { name: "subtitle", type: "body", x: 0.8, y: 3.55, w: 6.8, h: 1.0, fontFace: BODY, fontSize: 18, color: HEX.onNavy, valign: "top", margin: 0 }, text: "" } },
      { placeholder: { options: { name: "meta", type: "body", x: 0.8, y: 5.55, w: 6.9, h: 1.1, fontFace: BODY, fontSize: 12, color: HEX.onNavyMuted, valign: "top", margin: 0 }, text: "" } },
    ],
  });
  pres.defineSlideMaster({ title: "INHALT", background: { color: "FFFFFF" }, objects: [phTracker(C.accent1), phTitle(C.text2), phQuelle(HEX.muted)], slideNumber: slideNo(HEX.muted) });
  pres.defineSlideMaster({ title: "INHALT_DATEN", background: { color: "FFFFFF" }, objects: [phTracker(C.accent1), phTitle(C.text2), phQuelle(HEX.muted), ...sticker], slideNumber: slideNo(HEX.muted) });
  pres.defineSlideMaster({ title: "DUNKEL", background: { color: X.dk2 }, objects: [phTracker(HEX.blueLight), phTitle("FFFFFF"), phQuelle(HEX.onNavyMuted)], slideNumber: slideNo(HEX.onNavyMuted) });

  const manifest = [];
  let section = "";
  const deck = {
    pres, C, manifest,
    /** Section in the slide sorter and in the manifest. */
    sec(title) { section = title; pres.addSection({ title }); },
    /** Slide on a master; kicker, title, source and notes go into the placeholders. */
    newSlide(master, { tracker, title: t, quelle, notes }) {
      const s = pres.addSlide({ masterName: master, sectionTitle: section });
      manifest.push({ nr: manifest.length + 1, abschnitt: section, tracker: tracker || "", titel: t || "" });
      if (tracker) s.addText(tracker.toUpperCase(), { placeholder: "tracker" });
      if (t) s.addText(t, { placeholder: "title" });
      if (quelle) s.addText(quelle, { placeholder: "quelle" });
      if (notes) s.addNotes(notes);
      return s;
    },
    /** Title slide; manifestTitle is the title for the web dashboard and the slide sorter. */
    titleSlide({ kicker, title: t, subtitle, meta, manifestTitle }) {
      const s = pres.addSlide({ masterName: "TITEL", sectionTitle: section });
      manifest.push({ nr: manifest.length + 1, abschnitt: section, tracker: "Titel", titel: manifestTitle || t });
      s.addText(kicker, { placeholder: "kicker" });
      s.addText(t, { placeholder: "title" });
      s.addText(subtitle, { placeholder: "subtitle" });
      s.addText(meta, { placeholder: "meta" });
      return s;
    },
    txt(s, text, o) {
      s.addText(text, { fontFace: BODY, fontSize: 14, color: C.text1, margin: 0, valign: "top", isTextBox: true, ...o });
    },
    box(s, x, y, w, h, fill, name) {
      s.addShape(pres.shapes.RECTANGLE, { x, y, w, h, fill: { color: fill }, line: { type: "none" }, objectName: name });
    },
    square(s, x, y, size, fill) {
      s.addShape(pres.shapes.RECTANGLE, { x, y, w: size, h: size, fill: { color: fill }, line: { type: "none" } });
    },
    arrow(s, x, y, w, h, color = HEX.gray, dash) {
      s.addShape(pres.shapes.LINE, { x, y, w, h, line: { color, width: 1.5, endArrowType: "triangle", ...(dash ? { dashType: "dash" } : {}) } });
    },
    chartBase(extra = {}) {
      return {
        catAxisLabelFontFace: CHART_FONT, valAxisLabelFontFace: CHART_FONT, dataLabelFontFace: CHART_FONT, legendFontFace: CHART_FONT,
        catAxisLabelColor: X.dk1, valAxisLabelColor: HEX.muted, catAxisLabelFontSize: 12, valAxisLabelFontSize: 10,
        dataLabelColor: X.dk1, dataLabelFontSize: 11, legendFontSize: 11, legendColor: X.dk1,
        catGridLine: { style: "none" }, valGridLine: { style: "none" }, catAxisLineShow: false, valAxisLineShow: false,
        ...extra,
      };
    },
  };
  return deck;
}

module.exports = { THEME, X, HEX, STATUS, W, ML, CW, HEAD, BODY, CHART_FONT, nf, pct, pctLt1, times, createDeck };
