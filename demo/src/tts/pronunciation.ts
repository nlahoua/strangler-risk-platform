import fs from 'node:fs';

export type PronunciationLexicon = Record<string, string>;

export function loadPronunciationLexicon(filePath: string): PronunciationLexicon {
  const raw = fs.readFileSync(filePath, 'utf8');
  const parsed = JSON.parse(raw) as unknown;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`Invalid pronunciation lexicon in ${filePath}`);
  }
  const lexicon: PronunciationLexicon = {};
  for (const [k, v] of Object.entries(parsed)) {
    if (typeof v !== 'string') {
      throw new Error(`Pronunciation entry "${k}" must map to a string`);
    }
    lexicon[k] = v;
  }
  return lexicon;
}

/**
 * Apply pronunciation replacements (longer keys first) and prosody punctuation normalization
 * for TTS synthesis only. Subtitles always keep the original Drehbuch text.
 */
export function applyPronunciation(text: string, lexicon: PronunciationLexicon): string {
  const keys = Object.keys(lexicon).sort((a, b) => b.length - a.length);
  let out = text;
  for (const key of keys) {
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(?<![\\p{L}\\p{N}_])${escaped}(?![\\p{L}\\p{N}_])`, 'gu');
    out = out.replace(regex, lexicon[key]);
  }
  // Replace unmapped en/em-dashes and colon clause resets with natural comma pauses
  out = out.replace(/\s*[–—]\s*/g, ', ');
  out = out.replace(/:\s+/g, ', ');
  return out.replace(/\s{2,}/g, ' ').trim();
}
