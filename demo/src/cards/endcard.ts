import fs from 'node:fs';
import path from 'node:path';
import { type DemoConfig, isPlaceholderAuthorValue } from '../../config.js';

/**
 * "Ergebnis nach 90 Tagen" exactly as the dashboard shows it below the three decisions
 * (frontend/src/data/roadmap.ts), so the end card never drifts from the UI.
 */
export function readResultAfter90Days(repoRoot: string): string {
  const filePath = path.join(repoRoot, 'frontend', 'src', 'data', 'roadmap.ts');
  const match = fs.readFileSync(filePath, 'utf8').match(/export const ERGEBNIS_90_TAGE\s*=\s*'([^']+)'/);
  if (!match) {
    throw new Error(`Could not read ERGEBNIS_90_TAGE from ${filePath}`);
  }
  return match[1];
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderEndCardHtml(videoId: 'G' | 'T', config: DemoConfig): string {
  const showCommands = videoId === 'T';
  const audience = videoId === 'G' ? 'für die Geschäftsführung' : 'für die technische Leitung';
  // Name alone, or "Name · Kontakt" when a contact is configured; nothing while the name is unset
  const authorParts = [config.author.name, config.author.contact].filter(
    (value) => !isPlaceholderAuthorValue(value),
  );
  const contactLine = isPlaceholderAuthorValue(config.author.name)
    ? ''
    : authorParts.map(escapeHtml).join(' · ');
  const resultAfter90Days = videoId === 'G' ? readResultAfter90Days(config.repoRoot) : '';

  return `<!DOCTYPE html>
<html lang="de">
<head>
  <meta charset="utf-8" />
  <title>Enterprise Risk Platform — Cloud-Native Strangler Transformation</title>
  <style>
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      width: 100%;
      height: 100%;
      overflow: hidden;
      background:
        radial-gradient(820px 380px at 85% 12%, rgba(42, 120, 214, 0.34), transparent 62%),
        radial-gradient(rgba(255, 255, 255, 0.05) 1px, transparent 1.2px) 0 0 / 20px 20px,
        linear-gradient(135deg, #0b1f3a 0%, #0f2747 55%, #12305a 100%);
      color: #ffffff;
      font-family: Arial, "Helvetica Neue", Helvetica, sans-serif;
    }
    .wrap {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      align-items: center;
      text-align: center;
      width: 100%;
      height: 100%;
      padding: 48px 72px 28px;
    }
    .spacer { flex: 1 1 auto; display: flex; flex-direction: column; align-items: center; justify-content: center; width: 100%; max-width: 980px; }
    .kicker {
      font-size: 13px;
      font-weight: 700;
      letter-spacing: 0.16em;
      text-transform: uppercase;
      color: #86b6ef;
      margin: 0 0 12px;
    }
    h1 {
      font-family: Georgia, "Times New Roman", serif;
      font-weight: 400;
      font-size: 44px;
      line-height: 1.15;
      margin: 0 0 16px;
      color: #ffffff;
    }
    .accent {
      width: 96px;
      height: 4px;
      background: #2a78d6;
      border-radius: 2px;
      margin: 0 auto 20px;
    }
    .meta {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 10px;
      width: 100%;
    }
    .repo {
      display: inline-block;
      padding: 8px 16px;
      background: rgba(255, 255, 255, 0.08);
      border: 1px solid rgba(134, 182, 239, 0.35);
      border-radius: 8px;
      font-family: Consolas, "SFMono-Regular", Menlo, monospace;
      font-size: 16px;
      color: #86b6ef;
    }
    .cmds {
      margin-top: 6px;
      display: flex;
      flex-direction: column;
      gap: 6px;
      width: 100%;
      max-width: 820px;
      padding: 12px 18px;
      background: rgba(7, 17, 34, 0.68);
      border: 1px solid rgba(134, 182, 239, 0.25);
      border-radius: 8px;
      text-align: left;
      font-family: Consolas, "SFMono-Regular", Menlo, monospace;
      font-size: 13px;
      line-height: 1.45;
      color: #dce6f2;
    }
    .cmds .lbl { color: #86b6ef; font-weight: 700; }
    .result {
      margin-top: 6px;
      max-width: 820px;
      padding: 14px 20px;
      background: rgba(7, 17, 34, 0.68);
      border: 1px solid rgba(134, 182, 239, 0.25);
      border-left: 4px solid #2a78d6;
      border-radius: 8px;
      text-align: left;
      font-size: 17px;
      line-height: 1.45;
      color: #e6edf5;
    }
    .result .lbl { color: #86b6ef; font-weight: 700; }
    .docs { font-size: 14px; color: #c9d4e3; }
    .contact {
      margin-top: 4px;
      font-size: 19px;
      font-weight: 700;
      color: #ffffff;
    }
    footer {
      width: 100%;
      border-top: 1px solid rgba(255, 255, 255, 0.14);
      padding-top: 12px;
      font-size: 12px;
      line-height: 1.4;
      color: #c9d4e3;
      text-align: center;
    }
  </style>
</head>
<body>
  <main class="wrap" data-endcard="${videoId}">
    <div class="spacer">
      <p class="kicker">Lauffähiger Demonstrator · ${audience}</p>
      <h1 id="endcard-title">Enterprise Risk Platform — Cloud-Native Strangler Transformation</h1>
      <div class="accent"></div>
      <div class="meta">
        ${
          showCommands
            ? `<div id="endcard-cmds" class="cmds">
                 <div><span class="lbl">Selbst starten:</span> docker compose --profile services --profile monitoring up -d --build --wait</div>
                 <div><span class="lbl">Video erzeugen:</span> cd demo &amp;&amp; npm run demo</div>
               </div>`
            : ''
        }
        ${
          resultAfter90Days
            ? `<div id="endcard-result" class="result"><span class="lbl">Ergebnis nach 90 Tagen:</span> ${escapeHtml(resultAfter90Days)}</div>
               <div class="docs">Management-Präsentation (PowerPoint, PDF) und Excel-Arbeitsmappe im Dashboard</div>`
            : ''
        }
        ${contactLine ? `<div class="contact">${contactLine}</div>` : ''}
      </div>
    </div>
    <footer>${escapeHtml(config.footerDisclaimer)}</footer>
  </main>
</body>
</html>`;
}
