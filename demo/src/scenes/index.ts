import type { BeatImplementation } from '../record/types.js';
import { g1Beats } from './g1.js';
import { g2Beats } from './g2.js';
import { g3Beats } from './g3.js';
import { g4Beats } from './g4.js';
import { t1Beats } from './t1.js';
import { t2Beats } from './t2.js';
import { t3Beats } from './t3.js';
import { t4Beats } from './t4.js';
import { t5Beats } from './t5.js';
import { t6Beats } from './t6.js';

export const ALL_BEAT_IMPLEMENTATIONS: BeatImplementation[] = [
  ...g1Beats,
  ...g2Beats,
  ...g3Beats,
  ...g4Beats,
  ...t1Beats,
  ...t2Beats,
  ...t3Beats,
  ...t4Beats,
  ...t5Beats,
  ...t6Beats,
];

export function getImplementedBeatIds(): string[] {
  return ALL_BEAT_IMPLEMENTATIONS.map((b) => b.beatId);
}

export function getBeatImplementation(beatId: string): BeatImplementation {
  const impl = ALL_BEAT_IMPLEMENTATIONS.find((b) => b.beatId === beatId);
  if (!impl) {
    throw new Error(`No beat implementation registered for "${beatId}"`);
  }
  return impl;
}
