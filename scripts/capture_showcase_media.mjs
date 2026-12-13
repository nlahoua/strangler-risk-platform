#!/usr/bin/env node
/**
 * Captures live showcase screenshots from the running 26-container risk-platform stack
 * into docs/media/ for README & portfolio documentation.
 *
 * Usage:
 *   node scripts/capture_showcase_media.mjs [http://127.0.0.1:5173]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '../demo/node_modules/playwright/index.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'docs', 'media');
const BASE_URL = (process.argv[2] || 'http://127.0.0.1:5173').replace(/\/$/, '');

const CHROME_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
];

function resolveExecutable() {
  const pwDefault = chromium.executablePath();
  if (pwDefault && fs.existsSync(pwDefault)) return undefined;
  return CHROME_CANDIDATES.find((p) => fs.existsSync(p));
}

async function waitHealthyApp(page) {
  await page.waitForFunction(() => {
    const txt = document.body?.innerText || '';
    return !txt.includes('Lade Seite') && !txt.includes('Backend nicht erreichbar');
  }, { timeout: 25000 });
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const executablePath = resolveExecutable();
  const browser = await chromium.launch({
    headless: true,
    ...(executablePath ? { executablePath } : {}),
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });

  try {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 2,
      locale: 'de-DE',
      timezoneId: 'Europe/Berlin',
      colorScheme: 'light',
    });
    const page = await context.newPage();

    const shots = [
      {
        file: '01_executive_cockpit.png',
        url: `${BASE_URL}/`,
        wait: async () => {
          await page.waitForSelector('.ov-live-state.is-up', { timeout: 25000 });
          await waitHealthyApp(page);
          await page.waitForTimeout(1200);
        },
      },
      {
        file: '02_strangler_operations.png',
        url: `${BASE_URL}/betrieb`,
        wait: async () => {
          await waitHealthyApp(page);
          await page.waitForFunction(() => (document.body.innerText.match(/Java 21/g) || []).length >= 10, { timeout: 25000 });
          await page.waitForTimeout(800);
        },
      },
      {
        file: '03_network_airlock.png',
        url: `${BASE_URL}/netzwerk`,
        wait: async () => {
          await waitHealthyApp(page);
          await page.waitForSelector('svg', { timeout: 20000 });
          await page.waitForTimeout(1200);
        },
      },
      {
        file: '04_regulatory_radar.png',
        url: `${BASE_URL}/regulatorik-radar`,
        wait: async () => {
          await waitHealthyApp(page);
          await page.waitForSelector('svg', { timeout: 20000 });
          await page.waitForTimeout(1200);
        },
      },
      {
        file: '05_default_risk_ai_cockpit.png',
        url: `${BASE_URL}/default-scoring`,
        wait: async () => {
          await waitHealthyApp(page);
          await page.waitForSelector('h1', { timeout: 20000 });
          await page.waitForTimeout(1400);
        },
      },
      {
        file: '06_grafana_observability.png',
        url: `${BASE_URL}/grafana/d/plattform-betrieb?kiosk&from=now-15m&to=now`,
        wait: async () => {
          await page.waitForLoadState('networkidle', { timeout: 30000 }).catch(() => {});
          await page.waitForTimeout(4500);
        },
      },
    ];

    for (const s of shots) {
      console.log(`Capturing ${s.file} from ${s.url} ...`);
      await page.goto(s.url, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await s.wait();
      const target = path.join(OUT_DIR, s.file);
      await page.screenshot({ path: target, type: 'png' });
      console.log(`Saved ${target}`);
    }
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
