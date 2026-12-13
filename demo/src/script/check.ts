import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { PRODUCT_SLUGS } from '../data/products.js';
import { fetchPlatformInfo, fetchServiceInfo } from '../live/compose.js';
import { type BeatSpec, type ParsedScript, type VideoSpec, getAllBeats } from './parse.js';

export const FORBIDDEN_SPEECH_WORDS = [
  'sofort',
  'physisch',
  'physikalisch',
  'produktiv',
  '100 %',
  'nach EU AI Act',
] as const;

const BaselineSchema = z.object({
  gesamt: z.object({
    anteile: z.object({
      ROT: z.number(),
    }),
  }),
  trend: z
    .array(
      z.object({
        legacy: z.number(),
        container: z.number(),
      }),
    )
    .min(1),
  plattform_vergleich: z.array(
    z.object({
      kpi: z.string(),
      legacy: z.number(),
      container: z.number(),
    }),
  ),
  roadmap: z.object({
    monate: z.number(),
    wellen: z.array(
      z.object({
        id: z.string(),
        bis: z.number(),
      }),
    ),
    zielpfad: z.object({
      plan: z.array(z.number()).min(2),
    }),
  }),
  budget: z.object({
    summen: z.object({
      gesamt: z.object({
        min: z.number(),
        max: z.number(),
      }),
      pilot: z.object({
        min: z.number(),
        max: z.number(),
      }),
    }),
  }),
});

/**
 * Decision texts of the dashboard (frontend/src/data/roadmap.ts): the section title and the
 * three decision card titles, read as source text so the narration is checked against the UI.
 */
export function readRoadmapDecisions(repoRoot: string): { titel: string; entscheidungen: string[] } {
  const filePath = path.join(repoRoot, 'frontend', 'src', 'data', 'roadmap.ts');
  const source = fs.readFileSync(filePath, 'utf8');
  const titel = source.match(/export const ENTSCHEIDUNG_TITEL\s*=\s*'([^']+)'/)?.[1];
  const fnStart = source.indexOf('export function entscheidungen');
  if (!titel || fnStart < 0) {
    throw new Error(`Could not read ENTSCHEIDUNG_TITEL / entscheidungen() from ${filePath}`);
  }
  const fnBody = source.slice(fnStart, source.indexOf('\n}', fnStart));
  const entscheidungen = [...fnBody.matchAll(/titel:\s*'([^']+)'/g)].map((m) => m[1]);
  return { titel, entscheidungen };
}

const ComplianceSchema = z.object({
  regelwerke: z.array(
    z.object({
      nr: z.number(),
      kurzname: z.string(),
    }),
  ),
  szenarien: z
    .array(
      z.object({
        id: z.string(),
        kpis: z.object({
          L01: z.object({ wert: z.number().nullable() }),
          L03: z.object({ wert: z.number().nullable() }),
        }),
      }),
    )
    .min(2),
});

const NetworkSchema = z.object({
  containers: z.array(
    z.object({
      service: z.string(),
      group: z.string(),
      ports: z.array(z.unknown()).optional(),
    }),
  ),
  networks: z.array(
    z.object({
      name: z.string(),
      kind: z.string().optional(),
      overlay: z.boolean(),
      members: z.array(z.string()).optional(),
    }),
  ),
});

const SlidesManifestSchema = z.array(
  z.object({
    nr: z.number(),
    titel: z.string(),
  }),
);

// Formatting helpers mirrored from frontend/src/format.ts
const nfCache = new Map<string, Intl.NumberFormat>();
function nf(min: number, max: number): Intl.NumberFormat {
  const key = `${min}-${max}`;
  let formatter = nfCache.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat('de-DE', {
      minimumFractionDigits: min,
      maximumFractionDigits: max,
    });
    nfCache.set(key, formatter);
  }
  return formatter;
}
const okNum = (v: number): boolean => typeof v === 'number' && Number.isFinite(v);
const DASH = '–';
const minus = (s: string): string =>
  /^-0(,0+)?$/.test(s) ? s.slice(1) : s.replace(/^-/, '−');

export const formatInt = (v: number): string => (okNum(v) ? minus(nf(0, 0).format(v)) : DASH);
export const formatPct = (v: number): string =>
  okNum(v) ? `${minus(nf(0, 0).format(v * 100))}\u00a0%` : DASH;
export const formatPctLt1 = (v: number): string =>
  okNum(v) && v > 0 && v < 0.01 ? '<\u00a01\u00a0%' : formatPct(v);

export function normalizeNbsp(value: string): string {
  return value.replace(/\u00a0/g, ' ').trim();
}

const ONES = ['', 'eins', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun'];
const TEENS = [
  'zehn',
  'elf',
  'zwölf',
  'dreizehn',
  'vierzehn',
  'fünfzehn',
  'sechzehn',
  'siebzehn',
  'achtzehn',
  'neunzehn',
];
const TENS = [
  '',
  'zehn',
  'zwanzig',
  'dreißig',
  'vierzig',
  'fünfzig',
  'sechzig',
  'siebzig',
  'achtzig',
  'neunzig',
];

function numberToGermanWords(n: number): string {
  if (!Number.isInteger(n) || n < 0 || n > 9999) {
    return String(n);
  }
  if (n === 0) return 'null';
  if (n >= 1100 && n <= 2099 && n % 1000 !== 0 && n > 1900) {
    const thousands = Math.floor(n / 1000);
    const rest = n % 1000;
    return `${thousands === 1 ? 'ein' : ONES[thousands]}tausend${numberToGermanWords(rest)}`;
  }
  let out = '';
  const thousands = Math.floor(n / 1000);
  if (thousands > 0) {
    out += `${thousands === 1 ? 'ein' : ONES[thousands]}tausend`;
    n %= 1000;
  }
  const hundreds = Math.floor(n / 100);
  if (hundreds > 0) {
    out += `${hundreds === 1 ? 'ein' : ONES[hundreds]}hundert`;
    n %= 100;
  }
  if (n === 0) return out;
  if (n < 10) return out + ONES[n];
  if (n < 20) return out + TEENS[n - 10];
  const unit = n % 10;
  const ten = Math.floor(n / 10);
  return out + (unit > 0 ? `${unit === 1 ? 'ein' : ONES[unit]}und${TENS[ten]}` : TENS[ten]);
}

/**
 * Approximate German syllable count for a spoken sentence (expanding numbers first).
 */
export function countGermanSyllables(text: string): number {
  const expanded = text
    .replace(/\b(\d{1,3}(?:\.\d{3})+)\b/g, (_, raw: string) =>
      numberToGermanWords(Number(raw.replace(/\./g, ''))),
    )
    .replace(/\b(\d+)\b/g, (_, raw: string) => numberToGermanWords(Number(raw)));

  const words = expanded
    .toLowerCase()
    .replace(/[^a-zäöüß\s-]/g, ' ')
    .split(/[\s-]+/)
    .filter(Boolean);

  let total = 0;
  for (const word of words) {
    const normalized = word
      .replace(/eu|äu|ei|ai|au|ie|ee|oo|aa/g, 'a')
      .replace(/y/g, 'i');
    const groups = normalized.match(/[aeiouäöü]+/g);
    total += groups ? groups.length : 1;
  }
  return total;
}

export interface VideoEstimate {
  videoId: 'G' | 'T';
  slug: 'gf' | 'technik';
  syllables: number;
  spokenBeats: number;
  silentBeatsDurationSec: number;
  pausesDurationSec: number;
  estimatedSecAt5Syl: number;
  estimatedSecAt45Syl: number;
}

export interface NumberCheckResult {
  beatRefs: string[];
  spokenPhrase: string;
  expected: string;
  actual: string;
  passed: boolean;
  details: string;
}

export interface CheckReport {
  beatMappingOk: boolean;
  pronunciationOk: boolean;
  wordListOk: boolean;
  numberChecks: NumberCheckResult[];
  estimates: VideoEstimate[];
}

export interface CheckOptions {
  repoRoot: string;
  pronunciationPath: string;
  implementedBeatIds: string[];
  baseUrl?: string;
  checkLive?: boolean;
  defaultPauseSec?: number;
}

function readJson<T>(filePath: string, schema: z.ZodType<T>): T {
  const raw = fs.readFileSync(filePath, 'utf8');
  return schema.parse(JSON.parse(raw));
}

function findBeatMap(script: ParsedScript): Map<string, BeatSpec> {
  const map = new Map<string, BeatSpec>();
  for (const beat of getAllBeats(script)) {
    map.set(beat.id, beat);
  }
  return map;
}

export function assertNoForbiddenSpeechWords(beats: BeatSpec[]): void {
  for (const beat of beats) {
    if (!beat.speech) {
      continue;
    }
    for (const forbidden of FORBIDDEN_SPEECH_WORDS) {
      if (/\s/.test(forbidden)) {
        const escaped = forbidden.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        if (new RegExp(escaped, 'iu').test(beat.speech)) {
          throw new Error(
            `Beat ${beat.id} contains forbidden phrase "${forbidden}" in speech: "${beat.speech}"`,
          );
        }
      } else {
        const escaped = forbidden.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        if (new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'iu').test(beat.speech)) {
          throw new Error(
            `Beat ${beat.id} contains forbidden word "${forbidden}" in speech: "${beat.speech}"`,
          );
        }
      }
    }
  }
}

function assertPhraseInBeats(
  beatMap: Map<string, BeatSpec>,
  beatRefs: string[],
  phrase: string,
): void {
  for (const ref of beatRefs) {
    const beat = beatMap.get(ref);
    if (!beat) {
      throw new Error(`Zahlen-Abgleich references unknown beat "${ref}"`);
    }
    if (!beat.speech) {
      throw new Error(`Zahlen-Abgleich expects spoken text on silent beat "${ref}"`);
    }
  }
  if (phrase === 'DORA, AI Act') {
    const speech = beatMap.get(beatRefs[0])?.speech ?? '';
    if (!speech.includes('DORA') || !speech.includes('AI Act')) {
      throw new Error(`Beat "${beatRefs[0]}" speech missing "DORA" or "AI Act"`);
    }
    return;
  }
  if (phrase === 'drei Entscheidungen, ersten Quartal 2027') {
    const speech = beatMap.get(beatRefs[0])?.speech ?? '';
    if (!speech.includes('drei Entscheidungen') || !speech.includes('ersten Quartal 2027')) {
      throw new Error(
        `Beat "${beatRefs[0]}" speech missing "drei Entscheidungen" or "ersten Quartal 2027"`,
      );
    }
    return;
  }
  if (phrase === '26 Container, 13 Netze, nur das Gateway') {
    const speech = beatMap.get(beatRefs[0])?.speech ?? '';
    if (
      !speech.includes('26 Container') ||
      !speech.includes('13 Netze') ||
      !speech.includes('nur das Gateway')
    ) {
      throw new Error(
        `Beat "${beatRefs[0]}" speech missing "26 Container", "13 Netze", or "nur das Gateway"`,
      );
    }
    return;
  }
  for (const ref of beatRefs) {
    const speech = beatMap.get(ref)?.speech ?? '';
    if (!speech.includes(phrase)) {
      throw new Error(`Beat "${ref}" speech "${speech}" does not contain expected phrase "${phrase}"`);
    }
  }
}

async function fetchLiveServiceJava21Count(baseUrl: string): Promise<{ count: number; java21Count: number }> {
  let count = 0;
  let java21Count = 0;
  for (const slug of PRODUCT_SLUGS) {
    const info = await fetchServiceInfo(baseUrl, slug);
    if (info.deployment === 'SERVICE') {
      count += 1;
    }
    if (info.javaVersion === '21') {
      java21Count += 1;
    }
  }
  return { count, java21Count };
}

export function estimateVideoDuration(video: VideoSpec, defaultPauseSec = 0.25): VideoEstimate {
  let syllables = 0;
  let spokenBeats = 0;
  let silentBeatsDurationSec = 0;

  for (const scene of video.scenes) {
    for (const beat of scene.beats) {
      if (beat.speech) {
        syllables += countGermanSyllables(beat.speech);
        spokenBeats += 1;
        if (beat.id === 'T6.1') {
          silentBeatsDurationSec += 1.5;
        }
      } else {
        const match = beat.visualAndAction.match(/(\d+(?:[.,]\d+)?)\s*s\b/);
        if (match) {
          silentBeatsDurationSec += Number(match[1].replace(',', '.'));
        } else if (beat.id === 'T3.2') {
          silentBeatsDurationSec += 2.5;
        } else if (beat.id === 'T4.2') {
          silentBeatsDurationSec += 2.0;
        }
      }
    }
  }

  const pausesDurationSec = spokenBeats * defaultPauseSec;
  return {
    videoId: video.id,
    slug: video.slug,
    syllables,
    spokenBeats,
    silentBeatsDurationSec,
    pausesDurationSec,
    estimatedSecAt5Syl: Number(
      (syllables / 5.0 + pausesDurationSec + silentBeatsDurationSec).toFixed(2),
    ),
    estimatedSecAt45Syl: Number(
      (syllables / 4.5 + pausesDurationSec + silentBeatsDurationSec).toFixed(2),
    ),
  };
}

/**
 * Verify beat-to-code mapping, forbidden words, pronunciation lexicon completeness,
 * and all Zahlen-Abgleich rules.
 */
export async function checkScript(
  script: ParsedScript,
  options: CheckOptions,
): Promise<CheckReport> {
  const allBeats = getAllBeats(script);
  const beatMap = findBeatMap(script);
  const scriptIds = [...beatMap.keys()].sort();
  const codeIds = [...new Set(options.implementedBeatIds)].sort();

  const missingInCode = scriptIds.filter((id) => !codeIds.includes(id));
  const extraInCode = codeIds.filter((id) => !scriptIds.includes(id));
  if (missingInCode.length > 0 || extraInCode.length > 0) {
    const parts: string[] = [];
    if (missingInCode.length > 0) {
      parts.push(`Missing scene implementations for beat(s): ${missingInCode.join(', ')}`);
    }
    if (extraInCode.length > 0) {
      parts.push(`Implemented beat(s) missing from DREHBUCH.md: ${extraInCode.join(', ')}`);
    }
    throw new Error(`Beat ↔ Code mismatch: ${parts.join(' | ')}`);
  }

  assertNoForbiddenSpeechWords(allBeats);

  const lexiconRaw = fs.readFileSync(options.pronunciationPath, 'utf8');
  const lexicon = z.record(z.string(), z.string()).parse(JSON.parse(lexiconRaw));
  for (const row of script.pronunciationTable) {
    if (!(row.written in lexicon)) {
      throw new Error(
        `Pronunciation entry "${row.written}" from DREHBUCH.md is missing in ${options.pronunciationPath}`,
      );
    }
  }

  const dataDir = path.join(options.repoRoot, 'frontend', 'public', 'data');
  const baseline = readJson(path.join(dataDir, 'baseline_results.json'), BaselineSchema);
  const compliance = readJson(path.join(dataDir, 'compliance.json'), ComplianceSchema);
  const network = readJson(path.join(dataDir, 'network.json'), NetworkSchema);
  const slides = readJson(
    path.join(options.repoRoot, 'frontend', 'public', 'slides', 'manifest.json'),
    SlidesManifestSchema,
  );
  const ciWorkflow = fs.readFileSync(
    path.join(options.repoRoot, '.github', 'workflows', 'ci.yml'),
    'utf8',
  );

  const numberChecks: NumberCheckResult[] = [];
  const lastTrend = baseline.trend[baseline.trend.length - 1];
  const plan = baseline.roadmap.zielpfad.plan;
  const platformKpi = (kpi: string) => {
    const row = baseline.plattform_vergleich.find((p) => p.kpi === kpi);
    if (!row) throw new Error(`baseline_results.json plattform_vergleich has no KPI "${kpi}"`);
    return row;
  };
  let decisions: { titel: string; entscheidungen: string[] } | null = null;
  const roadmapDecisions = () => (decisions ??= readRoadmapDecisions(options.repoRoot));

  for (const rule of script.numberChecks) {
    assertPhraseInBeats(beatMap, rule.beatRefs, rule.spokenPhrase);
    let actual = '';
    let passed = false;
    let details = '';
    const platformValue = rule.calculation.match(/^plattform_vergleich\[(\w+)\]\.(legacy|container)$/);
    const waveEnd = rule.calculation.match(/^roadmap\.wellen\[(\d+)\]\.bis$/);
    const decisionTitle = rule.calculation.match(/^entscheidungen\[(\d+)\]\.titel$/);

    if (rule.calculation === 'ratio(plattform_vergleich[T03])') {
      const t03 = platformKpi('T03');
      actual = nf(1, 1).format(t03.container / t03.legacy);
      passed = actual === rule.expected;
      details = `baseline_results.json plattform_vergleich T03 legacy=${t03.legacy}, container=${t03.container}`;
    } else if (platformValue) {
      const row = platformKpi(platformValue[1]);
      const value = platformValue[2] === 'legacy' ? row.legacy : row.container;
      actual = nf(0, 1).format(value);
      passed = actual === rule.expected;
      details = `baseline_results.json plattform_vergleich ${platformValue[1]}.${platformValue[2]}=${value}`;
    } else if (waveEnd) {
      const wave = baseline.roadmap.wellen[Number(waveEnd[1])];
      if (!wave) throw new Error(`baseline_results.json roadmap.wellen[${waveEnd[1]}] is missing`);
      actual = String(wave.bis);
      passed = actual === rule.expected;
      details = `baseline_results.json roadmap.wellen[${waveEnd[1]}] ${wave.id} bis=${wave.bis}`;
    } else if (rule.calculation === 'pct(roadmap.zielpfad.plan[0])') {
      actual = normalizeNbsp(formatPct(plan[0]));
      passed = actual === rule.expected;
      details = `baseline_results.json roadmap.zielpfad.plan[0]=${plan[0]}`;
    } else if (rule.calculation === 'pctLt1(roadmap.zielpfad.plan[letzte])') {
      const last = plan[plan.length - 1];
      actual = normalizeNbsp(formatPctLt1(last));
      passed = actual === rule.expected;
      details = `baseline_results.json roadmap.zielpfad.plan[-1]=${last}`;
    } else if (rule.calculation === 'ENTSCHEIDUNG_TITEL') {
      actual = roadmapDecisions().titel;
      passed = actual.includes('Drei Entscheidungen') && actual.includes('ersten Quartal 2027');
      details = 'frontend/src/data/roadmap.ts ENTSCHEIDUNG_TITEL';
    } else if (decisionTitle) {
      const index = Number(decisionTitle[1]);
      actual = roadmapDecisions().entscheidungen[index] ?? 'fehlend';
      passed = actual === rule.expected;
      details = `frontend/src/data/roadmap.ts entscheidungen()[${index}].titel`;
    } else if (rule.calculation === 'tsd(budget.summen.pilot)') {
      const pilot = baseline.budget.summen.pilot;
      actual = `${formatInt(pilot.min / 1000)}–${formatInt(pilot.max / 1000)} T€`;
      passed = actual === rule.expected;
      details = `baseline_results.json budget.summen.pilot=${pilot.min}..${pilot.max}`;
    } else if (rule.calculation === 'pct(gesamt.anteile.ROT)') {
      actual = normalizeNbsp(formatPct(baseline.gesamt.anteile.ROT));
      passed = actual === rule.expected;
      details = `baseline_results.json gesamt.anteile.ROT=${baseline.gesamt.anteile.ROT}`;
    } else if (rule.calculation === 'pct(trend[letzte].legacy)') {
      actual = normalizeNbsp(formatPct(lastTrend.legacy));
      passed = actual === rule.expected;
      details = `baseline_results.json trend[-1].legacy=${lastTrend.legacy}`;
    } else if (rule.calculation === 'pctLt1(trend[letzte].container)') {
      actual = normalizeNbsp(formatPctLt1(lastTrend.container));
      passed = actual === rule.expected;
      details = `baseline_results.json trend[-1].container=${lastTrend.container}`;
    } else if (rule.calculation === 'roadmap.wellen.length') {
      actual = String(baseline.roadmap.wellen.length);
      passed = actual === rule.expected;
      details = `baseline_results.json roadmap.wellen.length=${actual}`;
    } else if (rule.calculation === 'roadmap.monate') {
      actual = String(baseline.roadmap.monate);
      passed = actual === rule.expected;
      details = `baseline_results.json roadmap.monate=${actual}`;
    } else if (rule.calculation === 'mio(budget.summen.gesamt)') {
      const minMio = nf(1, 1).format(baseline.budget.summen.gesamt.min / 1_000_000);
      const maxMio = nf(1, 1).format(baseline.budget.summen.gesamt.max / 1_000_000);
      actual = `${minMio}–${maxMio} Mio. €`;
      passed = actual === rule.expected;
      details = `baseline_results.json budget.summen.gesamt=${baseline.budget.summen.gesamt.min}..${baseline.budget.summen.gesamt.max}`;
    } else if (rule.calculation === 'Anzahl deployment = SERVICE und javaVersion = 21') {
      if (options.checkLive) {
        if (!options.baseUrl) {
          throw new Error('baseUrl is required when checkLive is true');
        }
        const live = await fetchLiveServiceJava21Count(options.baseUrl);
        actual = live.count === 10 && live.java21Count === 10 ? '10 · Java 21' : `${live.count} · Java21=${live.java21Count}`;
        passed = actual === rule.expected;
        details = `live ${options.baseUrl}/api/*/service-info`;
      } else {
        actual = 'skipped (offline check)';
        passed = true;
        details = 'live check skipped in offline mode';
      }
    } else if (rule.calculation === 'javaVersion') {
      if (options.checkLive) {
        if (!options.baseUrl) {
          throw new Error('baseUrl is required when checkLive is true');
        }
        const platform = await fetchPlatformInfo(options.baseUrl);
        actual = String(platform.javaVersion ?? 'missing');
        passed = actual === rule.expected;
        details = `live ${options.baseUrl}/api/platform/info`;
      } else {
        actual = 'skipped (offline check)';
        passed = true;
        details = 'live check skipped in offline mode';
      }
    } else if (rule.calculation === 'enthält docker compose stop partner-compliance und MONOLITH') {
      const hasStop = ciWorkflow.includes('docker compose stop partner-compliance');
      const hasMonolith = ciWorkflow.includes('MONOLITH');
      actual = hasStop && hasMonolith ? 'vorhanden' : 'fehlend';
      passed = actual === rule.expected;
      details = `.github/workflows/ci.yml failover check`;
    } else if (
      rule.calculation === 'containers.length, networks ohne overlay, veröffentlichte Ports'
    ) {
      const containers = network.containers.length;
      const nonOverlayNetworks = network.networks.filter((n) => !n.overlay).length;
      const publishedPorts = network.containers.reduce(
        (sum, c) => sum + (c.ports?.length ?? 0),
        0,
      );
      actual = `${containers} · ${nonOverlayNetworks} · ${publishedPorts}`;
      passed = actual === rule.expected;
      details = `network.json containers=${containers}, networks(!overlay)=${nonOverlayNetworks}, ports=${publishedPorts}`;
    } else if (
      rule.calculation === '10 Paar-Netze mit je 2 Mitgliedern, ki-auditor in 0'
    ) {
      const pairNets = network.networks.filter(
        (n) => !n.overlay && (n.kind === 'pair' || n.name.startsWith('db-')),
      );
      const validSizes = pairNets.every((n) => (n.members?.length ?? 0) === 2);
      const kiInPairs = pairNets.filter((n) => (n.members ?? []).includes('ki-auditor')).length;
      actual = `${pairNets.length} · ${validSizes ? 2 : 'ungleich'} · ${kiInPairs}`;
      passed = actual === rule.expected;
      details = `network.json pairNets=${pairNets.length}, validSizes=${validSizes}, kiAuditor=${kiInPairs}`;
    } else if (rule.calculation === 'regelwerke.length') {
      actual = String(compliance.regelwerke.length);
      passed = actual === rule.expected;
      details = `compliance.json regelwerke.length=${actual}`;
    } else if (rule.calculation === 'kurzname enthält „DORA“ bzw. „EU AI Act“') {
      const hasDora = compliance.regelwerke.some((r) => r.kurzname.includes('DORA'));
      const hasAiAct = compliance.regelwerke.some((r) => r.kurzname.includes('EU AI Act'));
      actual = hasDora && hasAiAct ? 'vorhanden' : 'fehlend';
      passed = actual === rule.expected;
      details = `compliance.json regelwerke kurzname`;
    } else if (rule.calculation === 'pct(szenarien[0].kpis.L01.wert)') {
      const v = compliance.szenarien[0].kpis.L01.wert;
      if (v === null) throw new Error('compliance.json szenarien[0].kpis.L01.wert is null');
      actual = normalizeNbsp(formatPct(v));
      passed = actual === rule.expected;
      details = `compliance.json szenarien[0].kpis.L01.wert=${v}`;
    } else if (rule.calculation === 'szenarien[0].kpis.L03.wert') {
      const v = compliance.szenarien[0].kpis.L03.wert;
      if (v === null) throw new Error('compliance.json szenarien[0].kpis.L03.wert is null');
      actual = String(v);
      passed = actual === rule.expected;
      details = `compliance.json szenarien[0].kpis.L03.wert=${v}`;
    } else if (rule.calculation === 'szenarien[+6m].kpis.L03.wert') {
      const s6 = compliance.szenarien.find((s) => s.id === '+6m') ?? compliance.szenarien[1];
      const v = s6.kpis.L03.wert;
      if (v === null) throw new Error('compliance.json szenarien[+6m].kpis.L03.wert is null');
      actual = String(v);
      passed = actual === rule.expected;
      details = `compliance.json szenarien[+6m].kpis.L03.wert=${v}`;
    } else if (rule.calculation === 'titel der Folie 17') {
      const slide17 = slides.find((s) => s.nr === 17);
      if (!slide17) throw new Error('Slide 17 not found in manifest.json');
      const ok =
        slide17.titel.includes('Drei Entscheidungen') &&
        slide17.titel.includes('ersten Quartal 2027');
      actual = slide17.titel;
      passed = ok;
      details = `slides/manifest.json nr=17`;
    } else {
      throw new Error(`Unsupported Zahlen-Abgleich calculation rule: "${rule.calculation}"`);
    }

    if (!passed) {
      throw new Error(
        `Zahlen-Abgleich failed for [${rule.beatRefs.join(', ')}] (${rule.spokenPhrase}): expected "${rule.expected}", got "${actual}" (${details})`,
      );
    }

    numberChecks.push({
      beatRefs: rule.beatRefs,
      spokenPhrase: rule.spokenPhrase,
      expected: rule.expected,
      actual,
      passed,
      details,
    });
  }

  const estimates = script.videos.map((v) =>
    estimateVideoDuration(v, options.defaultPauseSec ?? 0.25),
  );

  return {
    beatMappingOk: true,
    pronunciationOk: true,
    wordListOk: true,
    numberChecks,
    estimates,
  };
}
