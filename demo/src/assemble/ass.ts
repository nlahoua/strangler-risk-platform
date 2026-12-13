import fs from 'node:fs';
import path from 'node:path';
import type { SubtitleCue } from './srt.js';

export interface ChapterBandCue {
  sceneId: string;
  title: string;
  startSec: number;
  endSec: number;
}

export interface AssRenderOptions {
  width: number;
  height: number;
  bandHeight: number;
  fontName: string;
  fontSize?: number;
}

export function formatAssTimestamp(seconds: number): string {
  const totalCs = Math.max(0, Math.round(seconds * 100));
  const hours = Math.floor(totalCs / 360_000);
  const minutes = Math.floor((totalCs % 360_000) / 6000);
  const secs = Math.floor((totalCs % 6000) / 100);
  const cs = totalCs % 100;
  return `${hours}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

function escapeAssText(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/\{/g, '\\{').replace(/\}/g, '\\}');
}

function buildAssHeader(opts: AssRenderOptions): string {
  const fontSize = opts.fontSize ?? 40;
  return [
    '[Script Info]',
    'ScriptType: v4.00+',
    `PlayResX: ${opts.width}`,
    `PlayResY: ${opts.height}`,
    'ScaledBorderAndShadow: yes',
    'WrapStyle: 2',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    `Style: BandText,${opts.fontName},${fontSize},&H00FFFFFF,&H00FFFFFF,&H000B1F3A,&H00000000,0,0,0,0,100,100,0,0,1,0,0,5,60,60,0,1`,
    `Style: ChapterTitle,${opts.fontName},34,&H00DCE6F2,&H00DCE6F2,&H000B1F3A,&H00000000,-1,0,0,0,100,100,0,0,1,0,0,5,60,60,0,1`,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ].join('\n');
}

export function buildAssContent(cues: SubtitleCue[], opts: AssRenderOptions): string {
  const bandCenterX = Math.round(opts.width / 2);
  const bandCenterY = Math.round(opts.height - opts.bandHeight / 2);
  const lines = [buildAssHeader(opts)];

  for (const cue of cues) {
    const start = formatAssTimestamp(cue.startSec);
    const end = formatAssTimestamp(cue.endSec);
    const body = cue.lines.map(escapeAssText).join('\\N');
    lines.push(`Dialogue: 0,${start},${end},BandText,,0,0,0,,{\\pos(${bandCenterX},${bandCenterY})}${body}`);
  }

  return `${lines.join('\n')}\n`;
}

export function buildChapterAssContent(chapters: ChapterBandCue[], opts: AssRenderOptions): string {
  const bandCenterX = Math.round(opts.width / 2);
  const bandCenterY = Math.round(opts.height - opts.bandHeight / 2);
  const lines = [buildAssHeader(opts)];

  for (const ch of chapters) {
    const start = formatAssTimestamp(ch.startSec);
    const end = formatAssTimestamp(ch.endSec);
    lines.push(
      `Dialogue: 0,${start},${end},ChapterTitle,,0,0,0,,{\\pos(${bandCenterX},${bandCenterY})}${escapeAssText(ch.title)}`,
    );
  }

  return `${lines.join('\n')}\n`;
}

export function writeAssFile(filePath: string, content: string): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
}
