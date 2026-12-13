import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEMO_CONFIG, type DemoConfig, normalizeBaseUrl } from '../../config.js';
import { buildAssContent, buildChapterAssContent } from '../assemble/ass.js';
import { enforceDurationBudget } from '../assemble/budget.js';
import { parseFreezedetectStderr } from '../assemble/ffmpeg.js';
import { buildSrtContent, buildSubtitleCues, formatSrtTimestamp, wrapSubtitleLines } from '../assemble/srt.js';
import { buildVideoTimeline, formatTimelapseBadge } from '../assemble/timeline.js';
import { evaluateLayoutGeometry } from '../record/layout-check.js';
import { parseJpegDimensions } from '../record/screencast.js';
import type { RecordedScene } from '../record/types.js';
import {
  assertNoForbiddenSpeechWords,
  checkScript,
  countGermanSyllables,
  formatInt,
  formatPct,
  formatPctLt1,
} from '../script/check.js';
import { getAllBeats, parseScript, parseScriptFile } from '../script/parse.js';
import { getImplementedBeatIds } from '../scenes/index.js';
import { applyPronunciation, loadPronunciationLexicon } from '../tts/pronunciation.js';
import type { SynthesizedBeatAudio } from '../tts/types.js';

function makeAudio(
  beatId: string,
  sceneId: string,
  durationSec: number,
  text = 'Beispieltext.',
): SynthesizedBeatAudio {
  return {
    beatId,
    videoId: 'T',
    sceneId,
    originalText: text,
    spokenText: text,
    provider: 'piper',
    voice: 'de_DE-thorsten-high',
    cacheKey: `key-${beatId}`,
    cacheHit: true,
    cacheWavPath: `/tmp/${beatId}.wav`,
    outWavPath: `/tmp/out-${beatId}.wav`,
    durationSec,
  };
}

describe('parse.ts', () => {
  it('parses DREHBUCH.md into Video T and Video G with all scenes and beats', () => {
    const script = parseScriptFile(DEMO_CONFIG.scriptPath);
    expect(script.videos).toHaveLength(2);
    expect(script.videos[0].id).toBe('T');
    expect(script.videos[0].scenes).toHaveLength(6);
    expect(script.videos[1].id).toBe('G');
    expect(script.videos[1].scenes).toHaveLength(4);

    const beats = getAllBeats(script);
    expect(beats.map((b) => b.id)).toEqual([
      'T1.1',
      'T2.1',
      'T2.2',
      'T3.1',
      'T3.2',
      'T3.3',
      'T3.4',
      'T4.1',
      'T4.2',
      'T4.3',
      'T5.1',
      'T6.1',
      'G1.1',
      'G1.2',
      'G2.1',
      'G2.2',
      'G3.1',
      'G4.1',
      'G4.2',
      'G4.3',
      'G4.4',
      'G4.5',
      'G4.6',
    ]);
    expect(script.numberChecks).toHaveLength(21);
    expect(script.pronunciationTable.length).toBeGreaterThanOrEqual(12);
  });

  it('rejects duplicate beat IDs', () => {
    const raw = fs.readFileSync(DEMO_CONFIG.scriptPath, 'utf8');
    const mutated = raw.replace('| G4.6 |', '| G4.5 |');
    expect(() => parseScript(mutated)).toThrow(/Duplicate beat ID/i);
  });
});

describe('check.ts, forbidden word list & pronunciation', () => {
  it('matches all implemented beats, forbidden words and offline Zahlen-Abgleich rules', async () => {
    const script = parseScriptFile(DEMO_CONFIG.scriptPath);
    const report = await checkScript(script, {
      repoRoot: DEMO_CONFIG.repoRoot,
      pronunciationPath: DEMO_CONFIG.pronunciationPath,
      implementedBeatIds: getImplementedBeatIds(),
      checkLive: false,
      defaultPauseSec: DEMO_CONFIG.defaultPauseSec,
    });

    expect(report.beatMappingOk).toBe(true);
    expect(report.pronunciationOk).toBe(true);
    expect(report.wordListOk).toBe(true);
    expect(report.numberChecks).toHaveLength(21);
    expect(report.estimates).toHaveLength(2);
  });

  it('rejects forbidden words and phrases in speech text', () => {
    expect(() =>
      assertNoForbiddenSpeechWords([
        {
          id: 'T3.3',
          sceneId: 'T3',
          videoId: 'T',
          visualAndAction: 'Test',
          duringAction: null,
          waitCondition: '–',
          speech: 'Das Gateway schaltet sofort um.',
        },
      ]),
    ).toThrow(/forbidden word "sofort"/i);

    expect(() =>
      assertNoForbiddenSpeechWords([
        {
          id: 'T4.3',
          sceneId: 'T4',
          videoId: 'T',
          visualAndAction: 'Test',
          duringAction: null,
          waitCondition: '–',
          speech: 'Kein Zugang nach EU AI Act.',
        },
      ]),
    ).toThrow(/forbidden phrase "nach EU AI Act"/i);
  });

  it('fails clearly when a beat implementation is missing', async () => {
    const script = parseScriptFile(DEMO_CONFIG.scriptPath);
    const partial = getImplementedBeatIds().filter((id) => id !== 'T3.3');
    await expect(
      checkScript(script, {
        repoRoot: DEMO_CONFIG.repoRoot,
        pronunciationPath: DEMO_CONFIG.pronunciationPath,
        implementedBeatIds: partial,
        checkLive: false,
      }),
    ).rejects.toThrow(/Missing scene implementations.*T3\.3/);
  });

  it('matches frontend/src/format.ts formatting rules and normalizes localhost to 127.0.0.1', () => {
    expect(formatPct(0.3528)).toBe('35\u00a0%');
    expect(formatPctLt1(0.006)).toBe('<\u00a01\u00a0%');
    expect(formatInt(1560)).toBe('1.560');
    expect(countGermanSyllables('26 Container in 13 Netzen.')).toBeGreaterThanOrEqual(10);
    expect(normalizeBaseUrl('http://localhost:5173/')).toBe('http://127.0.0.1:5173');
  });

  it('applies Java -> Dschawa and prosody punctuation replacements without mutating original text', () => {
    const lexicon = loadPronunciationLexicon(
      path.join(DEMO_CONFIG.demoRoot, 'aussprache.json'),
    );
    const original = 'Hier auf Java 17 – gesteuert über das Gateway nach CI.';
    const spoken = applyPronunciation(original, lexicon);
    expect(spoken).toContain('Dschawa 17');
    expect(spoken).toContain('Gäjtwej');
    expect(spoken).toContain('Zeh I');
    expect(spoken).not.toContain('–');
    expect(original).toContain('Java 17');
  });
});

describe('srt.ts, ass.ts & timeline.ts', () => {
  it('wraps and splits subtitles into max 2 lines of <= 60 chars and builds ASS band dialogues', () => {
    const longText =
      'Das Gateway leitet Partner Screening ohne Neustart an den Monolithen weiter – derselbe Code, hier auf Java 17.';
    const cues = buildSubtitleCues([
      {
        beatId: 'T3.3',
        sceneId: 'T3',
        wavPath: '/tmp/t33.wav',
        startSec: 0,
        endSec: 7.4,
        rawDurationSec: 7.4,
        tempoFactor: 1.0,
        originalText: longText,
        spokenText: longText,
      },
    ]);
    // Split at the dash (kept), no fragments like "derselbe Code," shorter than 1.2 s
    expect(cues.map((c) => c.lines.join(' '))).toEqual([
      'Das Gateway leitet Partner Screening ohne Neustart an den Monolithen weiter –',
      'derselbe Code, hier auf Java 17.',
    ]);
    for (const cue of cues) {
      expect(cue.lines.length).toBeLessThanOrEqual(2);
      for (const line of cue.lines) {
        expect(line.length).toBeLessThanOrEqual(60);
      }
      expect(cue.endSec - cue.startSec).toBeLessThanOrEqual(6.05);
      expect(cue.endSec - cue.startSec).toBeGreaterThanOrEqual(1.2);
    }

    const srt = buildSrtContent([
      {
        beatId: 'T2.1',
        sceneId: 'T2',
        wavPath: '/tmp/t21.wav',
        startSec: 0,
        endSec: 4.5,
        rawDurationSec: 4.5,
        tempoFactor: 1.0,
        originalText: 'Monolith und zehn Container entstehen aus demselben Code.',
        spokenText: 'Monolith und zehn Kontäjner entstehen aus demselben Code.',
      },
    ]);
    expect(formatSrtTimestamp(0)).toBe('00:00:00,000');
    expect(srt).toContain('Monolith und zehn Container');
    expect(srt).not.toContain('Kontäjner');

    const ass = buildAssContent(cues, {
      width: 1920,
      height: 1080,
      bandHeight: 120,
      fontName: 'Inter',
      fontSize: 40,
    });
    expect(ass).toContain('Style: BandText,Inter,40');
    expect(ass).toContain('{\\pos(960,1020)}');

    const chapterAss = buildChapterAssContent(
      [{ sceneId: 'T1', title: 'T1 · Einstieg im laufenden Betrieb', startSec: 0, endSec: 5 }],
      { width: 1920, height: 1080, bandHeight: 120, fontName: 'Inter' },
    );
    expect(chapterAss).toContain('T1 · Einstieg im laufenden Betrieb');

    expect(wrapSubtitleLines('Kurze Zeile für das Band.').length).toBe(1);
    // A dash stays at the end of the first line, never starts the second
    expect(wrapSubtitleLines('Drittens: den Pilot freigeben – mit 210 bis 320 Tausend Euro.')).toEqual([
      'Drittens: den Pilot freigeben –',
      'mit 210 bis 320 Tausend Euro.',
    ]);
  });

  it('recalculates speech timestamps accurately after timelapse compression', () => {
    const scenes: RecordedScene[] = [
      {
        sceneId: 'T3',
        sceneTitle: 'T3 · Strangler-Fig-Umschaltung live',
        videoId: 'T',
        rawVideoPath: '/tmp/t3.mp4',
        durationSec: 15.25,
        nativeWidth: 1920,
        nativeHeight: 960,
        continuousWithPrevious: true,
        timelapseSpans: [
          {
            id: 'T3.2-wait',
            label: 'Gateway-Umschaltung',
            startSec: 2.0,
            endSec: 8.0,
            rawDurationSec: 6.0,
          },
        ],
        beats: [
          {
            beatId: 'T3.2',
            sceneId: 'T3',
            startSec: 0,
            waitStartSec: 2.0,
            waitEndSec: 8.0,
            speechStartSec: 8.5,
            speechEndSec: 8.5,
            audioDurationSec: 0,
            pauseAfterSec: 0,
          },
          {
            beatId: 'T3.3',
            sceneId: 'T3',
            startSec: 8.5,
            waitStartSec: null,
            waitEndSec: null,
            speechStartSec: 8.5,
            speechEndSec: 15.0,
            audioDurationSec: 6.5,
            pauseAfterSec: 0.25,
          },
        ],
      },
    ];

    const audioMap = new Map([['T3.3', makeAudio('T3.3', 'T3', 6.5)]]);
    const timeline = buildVideoTimeline(
      'T',
      'technik',
      scenes,
      audioMap,
      { pauseSec: 0.25, maxTimelapseTargetSec: 1.5, speechTempoFactor: 1.0 },
      DEMO_CONFIG,
    );

    expect(timeline.totalCompressedTimeSec).toBeCloseTo(4.5, 2);
    expect(timeline.audioPlacements[0].startSec).toBeCloseTo(4.0, 2);
    expect(timeline.totalDurationSec).toBeCloseTo(10.75, 2);
    expect(formatTimelapseBadge(6.0 / 1.5, 6.0)).toBe('Zeitraffer ×4 · 6 s');
  });
});

describe('layout-check.ts, screencast.ts & freezedetect parser', () => {
  it('detects overlay collisions, clipped headings, tooltip overlaps, and horizontal overflow', () => {
    const clean = evaluateLayoutGeometry({
      viewportWidth: 1280,
      viewportHeight: 640,
      scrollWidth: 1280,
      headingRect: { x: 270, y: 65, width: 600, height: 32 },
      topbarBottomPx: 44,
      spotlightRect: { x: 280, y: 180, width: 500, height: 200 },
      overlays: [{ name: 'demo-ticker-card', rect: { x: 990, y: 52, width: 270, height: 150 } }],
      tooltips: [],
    });
    expect(clean.ok).toBe(true);

    const collided = evaluateLayoutGeometry({
      viewportWidth: 1280,
      viewportHeight: 640,
      scrollWidth: 1320,
      headingRect: { x: 270, y: 20, width: 600, height: 32 },
      topbarBottomPx: 44,
      spotlightRect: { x: 280, y: 180, width: 500, height: 200 },
      overlays: [
        { name: 'demo-code-card', rect: { x: 300, y: 250, width: 400, height: 80 } },
        { name: 'demo-cmd-card', rect: { x: 320, y: 270, width: 400, height: 80 } },
      ],
      tooltips: [{ x: 350, y: 200, width: 120, height: 40 }],
    });
    expect(collided.ok).toBe(false);
    expect(collided.warnings.length).toBeGreaterThanOrEqual(5);
  });

  it('parses SOF0 dimensions from raw JPEG headers and excludes endcard holds in freezedetect', () => {
    const fakeJpeg = Buffer.from([
      0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x03, 0xc0, 0x07, 0x80, 0x03,
    ]);
    expect(parseJpegDimensions(fakeJpeg)).toEqual({ width: 1920, height: 960 });

    const stderr = [
      '[freezedetect @ 0x1] lavfi.freezedetect.freeze_start: 12.10',
      '[freezedetect @ 0x1] lavfi.freezedetect.freeze_end: 13.60',
      '[freezedetect @ 0x1] lavfi.freezedetect.freeze_start: 51.00',
      '[freezedetect @ 0x1] lavfi.freezedetect.freeze_end: 58.20',
    ].join('\n');
    const parsed = parseFreezedetectStderr(stderr, 50.5);
    expect(parsed.maxContentFreezeSec).toBeCloseTo(1.5, 2);
  });
});

describe('budget.ts (hard per-video duration limits)', () => {
  const baseConfig: DemoConfig = {
    ...DEMO_CONFIG,
    maxDurationSec: 40.0,
    maxDurationByVideo: { T: 40.0, G: 40.0 },
  };

  function buildScenario(speechDurations: number[], rawWaitSec = 6.0): {
    scenes: RecordedScene[];
    audioMap: Map<string, SynthesizedBeatAudio>;
  } {
    const audioMap = new Map<string, SynthesizedBeatAudio>();
    const scenes: RecordedScene[] = [];

    const b1Dur = speechDurations[0];
    const b2Dur = speechDurations[1];
    const b3Dur = speechDurations[2];
    const b4Dur = speechDurations[3];

    audioMap.set('T1.1', makeAudio('T1.1', 'T1', b1Dur));
    audioMap.set('T3.3', makeAudio('T3.3', 'T3', b2Dur));
    audioMap.set('T4.1', makeAudio('T4.1', 'T4', b3Dur));
    audioMap.set('T4.3', makeAudio('T4.3', 'T4', b4Dur));

    scenes.push({
      sceneId: 'T1',
      sceneTitle: 'T1',
      videoId: 'T',
      rawVideoPath: '/tmp/t1.mp4',
      durationSec: b1Dur + 0.25,
      nativeWidth: 1920,
      nativeHeight: 960,
      continuousWithPrevious: false,
      timelapseSpans: [],
      beats: [
        {
          beatId: 'T1.1',
          sceneId: 'T1',
          startSec: 0,
          waitStartSec: null,
          waitEndSec: null,
          speechStartSec: 0,
          speechEndSec: b1Dur,
          audioDurationSec: b1Dur,
          pauseAfterSec: 0.25,
        },
      ],
    });

    scenes.push({
      sceneId: 'T3',
      sceneTitle: 'T3',
      videoId: 'T',
      rawVideoPath: '/tmp/t3.mp4',
      durationSec: 1.0 + rawWaitSec + b2Dur + 0.25,
      nativeWidth: 1920,
      nativeHeight: 960,
      continuousWithPrevious: true,
      timelapseSpans: [
        {
          id: 'T3.2-wait',
          label: 'Wait',
          startSec: 1.0,
          endSec: 1.0 + rawWaitSec,
          rawDurationSec: rawWaitSec,
        },
      ],
      beats: [
        {
          beatId: 'T3.2',
          sceneId: 'T3',
          startSec: 0,
          waitStartSec: 1.0,
          waitEndSec: 1.0 + rawWaitSec,
          speechStartSec: 1.0 + rawWaitSec,
          speechEndSec: 1.0 + rawWaitSec,
          audioDurationSec: 0,
          pauseAfterSec: 0,
        },
        {
          beatId: 'T3.3',
          sceneId: 'T3',
          startSec: 1.0 + rawWaitSec,
          waitStartSec: null,
          waitEndSec: null,
          speechStartSec: 1.0 + rawWaitSec,
          speechEndSec: 1.0 + rawWaitSec + b2Dur,
          audioDurationSec: b2Dur,
          pauseAfterSec: 0.25,
        },
      ],
    });

    scenes.push({
      sceneId: 'T4',
      sceneTitle: 'T4',
      videoId: 'T',
      rawVideoPath: '/tmp/t4.mp4',
      durationSec: b3Dur + 0.25 + b4Dur + 0.25,
      nativeWidth: 1920,
      nativeHeight: 960,
      continuousWithPrevious: false,
      timelapseSpans: [],
      beats: [
        {
          beatId: 'T4.1',
          sceneId: 'T4',
          startSec: 0,
          waitStartSec: null,
          waitEndSec: null,
          speechStartSec: 0,
          speechEndSec: b3Dur,
          audioDurationSec: b3Dur,
          pauseAfterSec: 0.25,
        },
        {
          beatId: 'T4.3',
          sceneId: 'T4',
          startSec: b3Dur + 0.25,
          waitStartSec: null,
          waitEndSec: null,
          speechStartSec: b3Dur + 0.25,
          speechEndSec: b3Dur + 0.25 + b4Dur,
          audioDurationSec: b4Dur,
          pauseAfterSec: 0.25,
        },
      ],
    });

    return { scenes, audioMap };
  }

  it('applies Step 1 pause shortening only when total is slightly over limit', () => {
    const { scenes, audioMap } = buildScenario([9.0, 10.0, 8.7, 9.0]);
    const res = enforceDurationBudget('T', 'technik', scenes, audioMap, baseConfig);
    expect(res.timeline.totalDurationSec).toBeLessThanOrEqual(40.0);
    expect(res.params.pauseSec).toBeLessThan(0.25);
    expect(res.params.pauseSec).toBeGreaterThanOrEqual(0.15);
    expect(res.params.maxTimelapseTargetSec).toBe(1.5);
    expect(res.params.speechTempoFactor).toBe(1.0);
  });

  it('applies Step 2 timelapse compression after Step 1', () => {
    const { scenes, audioMap } = buildScenario([9.0, 10.2, 9.0, 9.0]);
    const res = enforceDurationBudget('T', 'technik', scenes, audioMap, baseConfig);
    expect(res.timeline.totalDurationSec).toBeLessThanOrEqual(40.0);
    expect(res.params.pauseSec).toBe(0.15);
    expect(res.params.maxTimelapseTargetSec).toBeLessThan(1.5);
    expect(res.params.maxTimelapseTargetSec).toBeGreaterThanOrEqual(1.0);
    expect(res.params.speechTempoFactor).toBe(1.0);
  });

  it('applies Step 3 speech tempo increase up to +8% after Steps 1 and 2', () => {
    const { scenes, audioMap } = buildScenario([10.0, 10.0, 9.5, 9.5]);
    const res = enforceDurationBudget('T', 'technik', scenes, audioMap, baseConfig);
    expect(res.timeline.totalDurationSec).toBeLessThanOrEqual(40.0);
    expect(res.params.pauseSec).toBe(0.15);
    expect(res.params.maxTimelapseTargetSec).toBe(1.0);
    expect(res.params.speechTempoFactor).toBeGreaterThan(1.0);
    expect(res.params.speechTempoFactor).toBeLessThanOrEqual(1.08);
  });

  it('aborts and names the 3 longest beats when even +8% tempo cannot fit within limit', () => {
    const { scenes, audioMap } = buildScenario([12.5, 13.0, 8.0, 11.5]);
    expect(() => enforceDurationBudget('T', 'technik', scenes, audioMap, baseConfig)).toThrow(
      /Three longest beats: T3\.3.*T1\.1.*T4\.3/,
    );
  });
});
