import fs from 'node:fs';
import path from 'node:path';
import type { AudioPlacement } from './timeline.js';

export interface SubtitleCue {
  index: number;
  beatId: string;
  startSec: number;
  endSec: number;
  lines: string[];
  text: string;
}

const MAX_CHARS_PER_LINE = 60;
const MAX_LINES_PER_CUE = 2;
const MAX_CHARS_PER_CUE = MAX_CHARS_PER_LINE * MAX_LINES_PER_CUE;

export function formatSrtTimestamp(seconds: number): string {
  const clampedMs = Math.max(0, Math.round(seconds * 1000));
  const hours = Math.floor(clampedMs / 3_600_000);
  const minutes = Math.floor((clampedMs % 3_600_000) / 60_000);
  const secs = Math.floor((clampedMs % 60_000) / 1000);
  const ms = clampedMs % 1000;

  return (
    `${String(hours).padStart(2, '0')}:` +
    `${String(minutes).padStart(2, '0')}:` +
    `${String(secs).padStart(2, '0')},` +
    `${String(ms).padStart(3, '0')}`
  );
}

/**
 * Wrap a cue text cleanly into at most 2 balanced lines of <= 60 characters each.
 */
export function wrapSubtitleLines(text: string, maxLineChars = MAX_CHARS_PER_LINE): string[] {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];
  if (cleaned.length <= maxLineChars) {
    return [cleaned];
  }

  const words = cleaned.split(' ');
  // Find split index yielding balanced line lengths within limit
  let bestSplit = -1;
  let bestDiff = Number.POSITIVE_INFINITY;
  for (let i = 1; i < words.length; i++) {
    // A dash belongs to the end of the first line, never to the start of the second
    if (/^[–—]$/.test(words[i])) continue;
    const l1 = words.slice(0, i).join(' ');
    const l2 = words.slice(i).join(' ');
    if (l1.length <= maxLineChars && l2.length <= maxLineChars) {
      const diff = Math.abs(l1.length - l2.length);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestSplit = i;
      }
    }
  }
  if (bestSplit > 0) {
    return [words.slice(0, bestSplit).join(' '), words.slice(bestSplit).join(' ')];
  }

  // Greedy two-line wrap fallback
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    const candidate = current ? `${current} ${w}` : w;
    if (candidate.length <= maxLineChars || lines.length >= MAX_LINES_PER_CUE - 1) {
      current = candidate;
    } else {
      lines.push(current);
      current = w;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, MAX_LINES_PER_CUE);
}

function splitByWordsIntoChunks(text: string, minChunks: number): string[] {
  const words = text.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  if (words.length < minChunks * 2) return [text.trim()];
  const result: string[] = [];
  const perChunk = Math.ceil(words.length / minChunks);
  for (let i = 0; i < words.length; i += perChunk) {
    result.push(words.slice(i, i + perChunk).join(' '));
  }
  return result;
}

const MAX_CUE_SEC = 6.0;
const MIN_CUE_SEC = 1.2;

/** Clause boundaries from strongest to weakest; the punctuation always stays with the left part. */
const CLAUSE_BOUNDARIES = [/(?<=[.!?])\s+/, /(?<=\s[–—])\s+/, /(?<=[,;:])\s+/];

function fitsLines(text: string): boolean {
  const lines = wrapSubtitleLines(text);
  return lines.length <= MAX_LINES_PER_CUE && lines.every((l) => l.length <= MAX_CHARS_PER_LINE);
}

/**
 * Split one spoken beat into cues: whole beat if it fits (2 lines, <= 6 s), otherwise at sentence ends,
 * then at dashes, then at commas/colons, and only as a last resort between words. Each piece is timed by
 * its own share of the characters (not by the whole beat), and fragments shorter than 1.2 s are joined
 * with a neighbour when the result still fits.
 */
export function splitSentenceClauses(text: string, totalDurSec: number): string[] {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];
  const secPerChar = totalDurSec / Math.max(1, cleaned.length);
  const durOf = (s: string): number => s.length * secPerChar;
  const fits = (s: string): boolean => fitsLines(s) && durOf(s) <= MAX_CUE_SEC;

  const refine = (part: string, level: number): string[] => {
    if (fits(part)) return [part];
    if (level >= CLAUSE_BOUNDARIES.length) {
      const pieces = Math.max(
        2,
        Math.ceil(durOf(part) / MAX_CUE_SEC),
        Math.ceil(part.length / MAX_CHARS_PER_CUE),
      );
      return splitByWordsIntoChunks(part, pieces);
    }
    const clauses = part
      .split(CLAUSE_BOUNDARIES[level])
      .map((s) => s.trim())
      .filter(Boolean);
    if (clauses.length <= 1) return refine(part, level + 1);

    // Greedily join neighbouring clauses while the joined chunk still fits one cue
    const joined: string[] = [];
    let acc = '';
    for (const clause of clauses) {
      const candidate = acc ? `${acc} ${clause}` : clause;
      if (acc && !fits(candidate)) {
        joined.push(acc);
        acc = clause;
      } else {
        acc = candidate;
      }
    }
    if (acc) joined.push(acc);
    return joined.flatMap((chunk) => refine(chunk, level + 1));
  };

  const chunks = refine(cleaned, 0);

  // Join fragments that would flash by too quickly, preferring the previous cue
  for (let i = 0; i < chunks.length && chunks.length > 1; ) {
    if (durOf(chunks[i]) >= MIN_CUE_SEC) {
      i += 1;
      continue;
    }
    const withPrev = i > 0 ? `${chunks[i - 1]} ${chunks[i]}` : null;
    const withNext = i < chunks.length - 1 ? `${chunks[i]} ${chunks[i + 1]}` : null;
    if (withPrev && fits(withPrev)) {
      chunks.splice(i - 1, 2, withPrev);
      i = Math.max(0, i - 1);
    } else if (withNext && fits(withNext)) {
      chunks.splice(i, 2, withNext);
    } else {
      i += 1;
    }
  }
  return chunks;
}

/**
 * Split placements into readable 1–2 line subtitle cues (<= 60 chars/line, 1.2–6.0 s).
 */
export function buildSubtitleCues(placements: AudioPlacement[]): SubtitleCue[] {
  const cues: SubtitleCue[] = [];
  let index = 1;

  for (const p of placements) {
    const totalDur = Math.max(0.4, p.endSec - p.startSec);
    const pieces =
      totalDur < 2.6 ? [p.originalText.trim()] : splitSentenceClauses(p.originalText, totalDur);

    // Ensure every split piece stays at least 1.2 s when splitting
    let usablePieces = pieces;
    if (usablePieces.length > 1 && totalDur / usablePieces.length < 1.2) {
      usablePieces = [p.originalText.trim()];
    }

    const totalChars = usablePieces.reduce((sum, t) => sum + Math.max(1, t.length), 0);
    let cursor = p.startSec;

    for (let i = 0; i < usablePieces.length; i++) {
      const piece = usablePieces[i];
      const frac = Math.max(1, piece.length) / totalChars;
      const rawDur = i === usablePieces.length - 1 ? p.endSec - cursor : totalDur * frac;
      const cueEnd = Math.min(p.endSec, cursor + Math.min(6.0, Math.max(1.2, rawDur)));
      const finalEnd = i === usablePieces.length - 1 ? p.endSec : cueEnd;
      const lines = wrapSubtitleLines(piece);
      cues.push({
        index: index++,
        beatId: p.beatId,
        startSec: cursor,
        endSec: Math.max(cursor + 0.4, finalEnd),
        lines,
        text: lines.join('\n'),
      });
      cursor = Math.max(cursor + 0.4, finalEnd);
    }
  }

  return cues;
}

/**
 * Generate standard SRT subtitles using the split cues in original DREHBUCH.md spelling.
 */
export function buildSrtContent(placements: AudioPlacement[]): string {
  const cues = buildSubtitleCues(placements);
  const blocks: string[] = [];
  for (const cue of cues) {
    const start = formatSrtTimestamp(cue.startSec);
    const end = formatSrtTimestamp(cue.endSec);
    blocks.push(`${cue.index}\n${start} --> ${end}\n${cue.lines.join('\n')}`);
  }
  return blocks.length > 0 ? `${blocks.join('\n\n')}\n` : '';
}

export function writeSrtFile(filePath: string, placements: AudioPlacement[]): string {
  const content = buildSrtContent(placements);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
  return content;
}
