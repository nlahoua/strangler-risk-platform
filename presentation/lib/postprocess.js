// Post-processing of the PPTX file written by pptxgenjs:
//  1. write the theme color scheme + theme name (pptxgenjs only sets the fonts),
//  2. fix <c:crossesAt val="autoZero"/> (otherwise PowerPoint offers a repair),
//  3. remove folder entries from the ZIP.
const fs = require("fs");
const JSZip = require(require.resolve("jszip", { paths: [require.resolve("pptxgenjs")] }));

const SLOTS = ["dk1", "lt1", "dk2", "lt2", "accent1", "accent2", "accent3", "accent4", "accent5", "accent6", "hlink", "folHlink"];

function esc(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

async function postprocess(file, theme) {
  const zip = await JSZip.loadAsync(fs.readFileSync(file));
  const part = "ppt/theme/theme1.xml";
  for (const k of SLOTS) {
    if (!/^[0-9A-F]{6}$/i.test(theme.colors[k])) throw new Error(`theme.colors.${k} ungültig: ${theme.colors[k]}`);
  }
  const scheme = `<a:clrScheme name="${esc(theme.name)}">` +
    SLOTS.map((k) => `<a:${k}><a:srgbClr val="${theme.colors[k].toUpperCase()}"/></a:${k}>`).join("") + "</a:clrScheme>";
  const xml = (await zip.file(part).async("string"))
    .replace(/<a:clrScheme\b[\s\S]*?<\/a:clrScheme>/, () => scheme)
    .replace(/(<a:(?:theme|fontScheme)\b[^>]*?\bname=")[^"]*"/g, (_, head) => `${head}${esc(theme.name)}"`);
  zip.file(part, xml);

  for (const name of Object.keys(zip.files)) {
    if (!name.endsWith(".xml")) continue;
    const x = await zip.file(name).async("string");
    const bad = x.match(/<a:srgbClr val="((?![0-9A-Fa-f]{6}")[^"]*)"/);
    if (bad) throw new Error(`${name}: ungültige Farbe "${bad[1]}" (Schemafarbe in einer Hex-Option?)`);
    if (x.includes('<c:crossesAt val="autoZero"/>')) {
      zip.file(name, x.replaceAll('<c:crossesAt val="autoZero"/>', '<c:crosses val="autoZero"/>'));
    }
  }
  for (const name of Object.keys(zip.files)) if (zip.files[name].dir) delete zip.files[name];
  fs.writeFileSync(file, await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }));
}

module.exports = { postprocess };
