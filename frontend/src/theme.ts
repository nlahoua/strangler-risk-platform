/**
 * Color roles for charts - mirror the CSS tokens in styles.css (same design system as the presentation).
 * Rules (specification section 2):
 * - Status colors only for status (traffic light, approval/review/rejection, limit kept/exceeded) and always with text.
 * - Entity colors are the same everywhere: legacy orange, container blue, total/portfolio/peer gray.
 * - Further categories in the fixed order SERIES[0..4]; never cyclic, from six categories on form "Übrige" (other).
 *   Do not use teal (SERIES[3]) together with status green.
 * - Magnitude (one metric, more/less) with BLUE_RAMP (light → dark), no rainbow scales.
 * - Text never in a series color: values, labels and legends use INK / INK_2 / MUTED.
 */

/** Base colors of the UI (text, lines, surfaces). */
export const INK = '#1a1a1a'
export const INK_2 = '#4a4945'
export const MUTED = '#6b6a65'
export const HAIR = '#e1e0d9'
export const NAVY = '#0b1f3a'
export const TINT = '#eef2f7'
export const PAGE = '#ffffff'

/** Status colors (traffic light) - only for states, always together with a text label. */
export const STATUS = { good: '#0ca30c', warn: '#fab219', crit: '#d03b3b' } as const

/** Light status tones for backgrounds (badges, heatmap cells). */
export const STATUS_TINT = { good: '#d9ead3', warn: '#fce8b2', crit: '#f4cccc' } as const

/** Tone of a status value, shared by Badge, BarList and Meter. */
export type Tone = 'ok' | 'warn' | 'bad' | 'neutral' | 'info'

/** Fill color per tone (neutral = gray, info = blue). */
export const TONE_COLOR: Record<Tone, string> = {
  ok: STATUS.good, warn: STATUS.warn, bad: STATUS.crit, neutral: '#898781', info: '#2a78d6',
}

/** Fixed entity colors - the same in every chart. */
export const ENTITY = { legacy: '#eb6834', container: '#2a78d6', total: '#898781' } as const

/** Categorical series in a fixed order: blue, orange, violet, teal, gray. */
export const SERIES = ['#2a78d6', '#eb6834', '#6250d6', '#1baf7a', '#898781'] as const

/**
 * Blue ramp light → dark for magnitudes (5 steps; validated with the palette checker as an ordinal ramp on the card
 * surface TINT: lightest step ≥ 2:1 contrast, even lightness steps).
 */
export const BLUE_RAMP = ['#6da7ec', '#3987e5', '#256abf', '#184f95', '#0d366b'] as const

/** Step of the blue ramp for a share 0..1 (0 = light, 1 = dark). */
export const blueStep = (t: number): string =>
  BLUE_RAMP[Math.max(0, Math.min(BLUE_RAMP.length - 1, Math.round(t * (BLUE_RAMP.length - 1))))]

/** Colors of the migration waves (as in the presentation): wave 1, wave 2, wave 3, stabilize. */
export const WAVE_COLORS = ['#1c5cab', '#3987e5', '#86b6ef', '#b8b7b0'] as const

/** Pressure-to-act bands as on the title slide (build_deck.js, pressureBand): > 66% high, ≥ 33% medium, otherwise low. */
export type PressureBand = 'hoch' | 'mittel' | 'gering'
export const pressureBand = (p: number): PressureBand => (p > 0.66 ? 'hoch' : p >= 0.33 ? 'mittel' : 'gering')
export const PRESSURE_COLOR: Record<PressureBand, string> = { hoch: STATUS.crit, mittel: STATUS.warn, gering: STATUS.good }
export const PRESSURE_TONE: Record<PressureBand, Tone> = { hoch: 'bad', mittel: 'warn', gering: 'ok' }

/** Text color (white or near-black) for labels inside a colored surface - chosen by contrast. */
export function onFill(hex: string): string {
  const lum = relLuminance(hex)
  const vsWhite = 1.05 / (lum + 0.05)
  const vsInk = (lum + 0.05) / (relLuminance(INK) + 0.05)
  return vsWhite >= vsInk ? '#ffffff' : INK
}

function relLuminance(hex: string): number {
  const h = hex.replace('#', '')
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(h.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
