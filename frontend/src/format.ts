/**
 * German number formats for the whole UI: thousands dot, decimal comma, space before "%" and "€",
 * a true minus sign, a non-breaking space before units, an en dash for ranges. All functions are pure and return "–" for NaN/Infinity.
 */
const cache = new Map<string, Intl.NumberFormat>()
function nf(min: number, max: number): Intl.NumberFormat {
  const key = `${min}-${max}`
  let f = cache.get(key)
  if (!f) {
    f = new Intl.NumberFormat('de-DE', { minimumFractionDigits: min, maximumFractionDigits: max })
    cache.set(key, f)
  }
  return f
}
const ok = (v: number) => typeof v === 'number' && Number.isFinite(v)
const DASH = '–'
/** True minus sign instead of a hyphen; "−0" becomes "0". */
const minus = (s: string) => (/^-0(,0+)?$/.test(s) ? s.slice(1) : s.replace(/^-/, '−'))

/** Integer with thousands dot: 1234 → "1.234". */
export const int = (v: number) => (ok(v) ? minus(nf(0, 0).format(v)) : DASH)

/** Fixed decimal places: dec(1.234, 2) → "1,23". */
export const dec = (v: number, n = 1) => (ok(v) ? minus(nf(n, n).format(v)) : DASH)

/** Up to n decimal places, without trailing zeros: num(2.5, 1) → "2,5", num(2, 1) → "2". */
export const num = (v: number, n = 0) => (ok(v) ? minus(nf(0, n).format(v)) : DASH)

/** Amount in euros without cents: 460000 → "460.000 €". With n decimal places: eur(12.5, 2) → "12,50 €". */
export const eur = (v: number, n = 0) => (ok(v) ? `${minus(nf(n, n).format(v))} €` : DASH)

/** Compact euro amount: "2,5 Mrd. €", "1,2 Mio. €", "850 T€", "9.200 €". */
export function eurCompact(v: number): string {
  if (!ok(v)) return DASH
  const a = Math.abs(v)
  if (a >= 1e9) return `${minus(nf(0, 1).format(v / 1e9))} Mrd. €`
  if (a >= 1e6) return `${minus(nf(0, 1).format(v / 1e6))} Mio. €`
  if (a >= 1e4) return `${minus(nf(0, 0).format(v / 1e3))} T€`
  return `${minus(nf(0, 0).format(v))} €`
}

/** Compact number without a unit, e.g. for axes: "1,2 Mio.", "850 T", "9.200". */
export function numCompact(v: number): string {
  if (!ok(v)) return DASH
  const a = Math.abs(v)
  if (a >= 1e9) return `${minus(nf(0, 1).format(v / 1e9))} Mrd.`
  if (a >= 1e6) return `${minus(nf(0, 1).format(v / 1e6))} Mio.`
  if (a >= 1e4) return `${minus(nf(0, 0).format(v / 1e3))} T`
  return minus(nf(0, 1).format(v))
}

/** Share 0..1 as whole percent: 0.352 → "35 %". */
export const pct = (v: number) => (ok(v) ? `${minus(nf(0, 0).format(v * 100))} %` : DASH)

/** Share 0..1 with one decimal place: 0.3528 → "35,3 %". */
export const pct1 = (v: number) => (ok(v) ? `${minus(nf(1, 1).format(v * 100))} %` : DASH)

/** Like pct, but values between 0 and 1% as "< 1 %" (instead of "0 %"). */
export const pctLt1 = (v: number) => (ok(v) && v > 0 && v < 0.01 ? '< 1 %' : pct(v))

/** Difference of two shares in percentage points: 0.12 → "12 Pp.". */
export const pp = (v: number) => (ok(v) ? `${minus(nf(0, 0).format(v * 100))} Pp.` : DASH)

/** Response time: 12.3 → "12 ms", 1530 → "1,5 s". */
export const ms = (v: number) => (!ok(v) ? DASH : v >= 1000 ? `${nf(0, 1).format(v / 1000)} s` : `${nf(0, 0).format(v)} ms`)

/** Seconds with one decimal place: 2.4 → "2,4 s". */
export const sec = (v: number) => (ok(v) ? `${minus(nf(1, 1).format(v))} s` : DASH)

/** Factor: 3.5 → "3,5×", 2 → "2×". */
export const times = (v: number) => (ok(v) ? `${nf(0, 1).format(v)}×` : DASH)

/** With sign and n decimal places: 0.42 → "+0,42", −0.35 → "−0,35". */
export const signed = (v: number, n = 2) => (ok(v) ? `${v > 0 ? '+' : ''}${minus(nf(n, n).format(v))}` : DASH)

/** Range with an en dash: range(1000, 1560) → "1.000–1.560". */
export const range = (a: number, b: number, f: (v: number) => string = int) => `${f(a)}–${f(b)}`

/** Duration in seconds, easy to read: 59 → "59 s", 3720 → "1 Std. 2 Min.", 200000 → "2 Tg. 7 Std.". */
export function duration(seconds: number): string {
  if (!ok(seconds)) return DASH
  const s = Math.max(0, Math.round(seconds))
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60)
  if (d > 0) return `${d} Tg. ${h} Std.`
  if (h > 0) return `${h} Std. ${m} Min.`
  if (m > 0) return `${m} Min. ${s % 60} s`
  return `${s} s`
}

/** ISO timestamp in German short form: "15.11.2026, 09:41". */
export function dateTime(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? DASH
    : d.toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

/** Number word for small quantities in running text: word(3) → "drei", word(3, true) → "Drei" (digits from 13). */
export function word(n: number, cap = false): string {
  const w = ['null', 'ein', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun', 'zehn', 'elf', 'zwölf'][n] ?? int(n)
  return cap ? w.charAt(0).toUpperCase() + w.slice(1) : w
}

/** Storage size: bytes(9437184) → "9,0 MB". */
export function bytes(v: number): string {
  if (!ok(v)) return DASH
  if (v >= 1024 * 1024 * 1024) return `${nf(1, 1).format(v / 1024 / 1024 / 1024)} GB`
  if (v >= 1024 * 1024) return `${nf(1, 1).format(v / 1024 / 1024)} MB`
  return `${nf(0, 0).format(v / 1024)} kB`
}

/** Time of day with seconds: time('2026-11-17T20:08:11Z') → "21:08:11". */
export function time(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? DASH : d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
}
