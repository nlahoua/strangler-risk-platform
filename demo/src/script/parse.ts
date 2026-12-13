import fs from 'node:fs';
import { z } from 'zod';

export const BeatSpecSchema = z.object({
  id: z.string().regex(/^[GT]\d+\.\d+$/),
  sceneId: z.string().regex(/^[GT]\d+$/),
  videoId: z.enum(['G', 'T']),
  visualAndAction: z.string().min(1),
  duringAction: z.string().nullable(),
  waitCondition: z.string().min(1),
  speech: z.string().min(1).nullable(),
});

export const SceneSpecSchema = z.object({
  id: z.string().regex(/^[GT]\d+$/),
  title: z.string().min(1),
  page: z.string().min(1),
  targetDurationSec: z.number().positive(),
  beats: z.array(BeatSpecSchema).min(1),
});

export const VideoSpecSchema = z.object({
  id: z.enum(['G', 'T']),
  slug: z.enum(['gf', 'technik']),
  title: z.string().min(1),
  audience: z.string().min(1),
  outputFilename: z.string().min(1),
  scenes: z.array(SceneSpecSchema).min(1),
});

export const NumberCheckSpecSchema = z.object({
  beatRefs: z.array(z.string().regex(/^[GT]\d+\.\d+$/)).min(1),
  spokenPhrase: z.string().min(1),
  source: z.string().min(1),
  calculation: z.string().min(1),
  expected: z.string().min(1),
});

export const PronunciationRowSchema = z.object({
  written: z.string().min(1),
  spoken: z.string().min(1),
  note: z.string(),
});

export const ParsedScriptSchema = z.object({
  videos: z.array(VideoSpecSchema).length(2),
  numberChecks: z.array(NumberCheckSpecSchema).min(1),
  pronunciationTable: z.array(PronunciationRowSchema).min(1),
});

export type BeatSpec = z.infer<typeof BeatSpecSchema>;
export type SceneSpec = z.infer<typeof SceneSpecSchema>;
export type VideoSpec = z.infer<typeof VideoSpecSchema>;
export type NumberCheckSpec = z.infer<typeof NumberCheckSpecSchema>;
export type PronunciationRow = z.infer<typeof PronunciationRowSchema>;
export type ParsedScript = z.infer<typeof ParsedScriptSchema>;

function splitTableCells(line: string): string[] {
  const trimmed = line.trim();
  if (!trimmed.startsWith('|') || !trimmed.endsWith('|')) {
    return [];
  }
  return trimmed
    .slice(1, -1)
    .split('|')
    .map((c) => c.trim());
}

function isSeparatorRow(cells: string[]): boolean {
  return cells.length > 0 && cells.every((c) => /^:?-+:?$/.test(c));
}

function stripBackticks(value: string): string {
  return value.replace(/`/g, '').trim();
}

function parseGermanDuration(raw: string): number {
  const match = raw.match(/(\d+(?:[.,]\d+)?)\s*s\b/);
  if (!match) {
    throw new Error(`Could not parse scene duration from "${raw}"`);
  }
  return Number(match[1].replace(',', '.'));
}

function extractDuringAction(visualAndAction: string): string | null {
  const idx = visualAndAction.indexOf('Während des Satzes:');
  if (idx < 0) {
    return null;
  }
  return visualAndAction.slice(idx + 'Während des Satzes:'.length).trim() || null;
}

function parseOutputFiles(lines: string[]): Record<'G' | 'T', string> {
  const result: Partial<Record<'G' | 'T', string>> = {};
  let headerCols: string[] | null = null;

  for (const line of lines) {
    const cells = splitTableCells(line);
    if (cells.length >= 3 && headerCols === null && cells.some((c) => /Video\s+[GT]/i.test(c))) {
      headerCols = cells;
      continue;
    }
    if (cells.length >= 3 && cells[0].includes('Datei')) {
      for (let i = 1; i < cells.length; i++) {
        const val = stripBackticks(cells[i]).split('/').pop() ?? '';
        const hdr = headerCols?.[i] ?? '';
        if (/\bVideo\s+T\b/i.test(hdr) || val.includes('technik')) {
          result.T = val || 'risk-platform-demo-technik.mp4';
        } else if (/\bVideo\s+G\b/i.test(hdr) || val.includes('gf')) {
          result.G = val || 'risk-platform-demo-gf.mp4';
        }
      }
      break;
    }
  }
  return {
    G: result.G ?? 'risk-platform-demo-gf.mp4',
    T: result.T ?? 'risk-platform-demo-technik.mp4',
  };
}

/**
 * Parse demo/DREHBUCH.md into a validated Video -> Scene -> Beat model plus verification tables.
 */
export function parseScript(markdown: string): ParsedScript {
  const lines = markdown.split(/\r?\n/);
  const outputFiles = parseOutputFiles(lines);

  const videos: VideoSpec[] = [];
  const numberChecks: NumberCheckSpec[] = [];
  const pronunciationTable: PronunciationRow[] = [];

  const seenSceneIds = new Set<string>();
  const seenBeatIds = new Set<string>();

  let currentSection: 'none' | 'video' | 'numbers' | 'pronunciation' | 'other' = 'none';
  let currentVideo: VideoSpec | null = null;
  let currentScene: SceneSpec | null = null;
  let inBeatsTable = false;
  let inTableHeader = false;
  const speechByBeat = new Map<string, string>();

  const flushScene = (): void => {
    if (!currentScene || !currentVideo) {
      return;
    }
    for (const beat of currentScene.beats) {
      const speech = speechByBeat.get(beat.id) ?? null;
      if (speech !== null) {
        beat.speech = speech;
      }
    }
    currentVideo.scenes.push(currentScene);
    currentScene = null;
    inBeatsTable = false;
  };

  const flushVideo = (): void => {
    flushScene();
    if (currentVideo) {
      videos.push(currentVideo);
      currentVideo = null;
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();

    // Top-level ## headings
    const h2Video = line.match(/^##\s+Video\s+([GT])\s+·\s+(.+)$/);
    if (h2Video) {
      flushVideo();
      const id = h2Video[1] as 'G' | 'T';
      const audience = h2Video[2].trim();
      currentSection = 'video';
      currentVideo = {
        id,
        slug: id === 'G' ? 'gf' : 'technik',
        title: `Video ${id} · ${audience}`,
        audience,
        outputFilename: outputFiles[id],
        scenes: [],
      };
      continue;
    }

    if (line.startsWith('## ')) {
      flushVideo();
      inTableHeader = false;
      if (line === '## Zahlen-Abgleich') {
        currentSection = 'numbers';
      } else if (line === '## Aussprache') {
        currentSection = 'pronunciation';
      } else {
        currentSection = 'other';
      }
      continue;
    }

    if (currentSection === 'video' && currentVideo) {
      const h3Scene = line.match(/^###\s+([GT]\d+)\s+·\s+(.+)$/);
      if (h3Scene) {
        flushScene();
        const sceneId = h3Scene[1];
        if (seenSceneIds.has(sceneId)) {
          throw new Error(`Duplicate scene ID "${sceneId}" in DREHBUCH.md`);
        }
        seenSceneIds.add(sceneId);
        currentScene = {
          id: sceneId,
          title: h3Scene[2].trim(),
          page: '',
          targetDurationSec: 0,
          beats: [],
        };
        continue;
      }

      if (currentScene) {
        const metaPage = line.match(/^-\s+\*\*Seite:\*\*\s+(.+)$/);
        if (metaPage) {
          currentScene.page = metaPage[1].trim();
          continue;
        }
        const metaDuration = line.match(/^-\s+\*\*Dauer:\*\*\s+(.+)$/);
        if (metaDuration) {
          currentScene.targetDurationSec = parseGermanDuration(metaDuration[1]);
          continue;
        }

        if (line.startsWith('|')) {
          const cells = splitTableCells(line);
          if (cells[0] === 'Beat' && cells[1] === 'Bild und Aktion') {
            inBeatsTable = true;
            continue;
          }
          if (inBeatsTable && isSeparatorRow(cells)) {
            continue;
          }
          if (inBeatsTable && cells.length >= 3) {
            const beatId = cells[0];
            if (!/^[GT]\d+\.\d+$/.test(beatId)) {
              throw new Error(`Invalid beat ID "${beatId}" in scene ${currentScene.id}`);
            }
            if (!beatId.startsWith(`${currentScene.id}.`)) {
              throw new Error(`Beat "${beatId}" does not belong to scene "${currentScene.id}"`);
            }
            if (seenBeatIds.has(beatId)) {
              throw new Error(`Duplicate beat ID "${beatId}" in DREHBUCH.md`);
            }
            seenBeatIds.add(beatId);
            const visualAndAction = cells[1];
            const waitCondition = cells[2];
            currentScene.beats.push({
              id: beatId,
              sceneId: currentScene.id,
              videoId: currentVideo.id,
              visualAndAction,
              duringAction: extractDuringAction(visualAndAction),
              waitCondition,
              speech: null,
            });
            continue;
          }
        } else if (inBeatsTable && line === '') {
          inBeatsTable = false;
        }

        const speechMatch = line.match(/^>\s+\*\*([GT]\d+\.\d+)\*\*\s+(.+)$/);
        if (speechMatch) {
          const beatId = speechMatch[1];
          const text = speechMatch[2].trim();
          if (speechByBeat.has(beatId)) {
            throw new Error(`Duplicate speech line for beat "${beatId}" in DREHBUCH.md`);
          }
          const matchingBeat = currentScene.beats.find((b) => b.id === beatId);
          if (!matchingBeat) {
            throw new Error(
              `Speech line for "${beatId}" has no matching beat row in scene "${currentScene.id}"`,
            );
          }
          speechByBeat.set(beatId, text);
          continue;
        }
      }
    } else if (currentSection === 'numbers') {
      if (line.startsWith('|')) {
        const cells = splitTableCells(line);
        if (cells[0] === 'Beat' && cells[1] === 'Im Sprechertext') {
          inTableHeader = true;
          continue;
        }
        if (inTableHeader && isSeparatorRow(cells)) {
          continue;
        }
        if (inTableHeader && cells.length >= 5) {
          const beatRefs = cells[0]
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
          numberChecks.push({
            beatRefs,
            spokenPhrase: cells[1],
            source: stripBackticks(cells[2]),
            calculation: stripBackticks(cells[3]),
            expected: cells[4],
          });
        }
      } else if (line !== '' && inTableHeader) {
        inTableHeader = false;
      }
    } else if (currentSection === 'pronunciation') {
      if (line.startsWith('|')) {
        const cells = splitTableCells(line);
        if (cells[0] === 'Geschrieben' && cells[1] === 'Gesprochen') {
          inTableHeader = true;
          continue;
        }
        if (inTableHeader && isSeparatorRow(cells)) {
          continue;
        }
        if (inTableHeader && cells.length >= 2) {
          pronunciationTable.push({
            written: cells[0],
            spoken: cells[1],
            note: cells[2] ?? '',
          });
        }
      } else if (line !== '' && inTableHeader) {
        inTableHeader = false;
      }
    }
  }

  flushVideo();

  // Verify that every speech line found in the document belongs to a declared beat
  for (const beatId of speechByBeat.keys()) {
    if (!seenBeatIds.has(beatId)) {
      throw new Error(`Speech line references unknown beat "${beatId}"`);
    }
  }

  return ParsedScriptSchema.parse({
    videos,
    numberChecks,
    pronunciationTable,
  });
}

export function parseScriptFile(filePath: string): ParsedScript {
  const markdown = fs.readFileSync(filePath, 'utf8');
  return parseScript(markdown);
}

export function getAllBeats(script: ParsedScript): BeatSpec[] {
  return script.videos.flatMap((v) => v.scenes.flatMap((s) => s.beats));
}
