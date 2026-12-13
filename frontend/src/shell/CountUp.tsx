import { useEffect, useMemo, useState } from 'react'

/**
 * Counts up the numbers of a formatted value once ("1.000–1.560 PT", "3,5×", "46 % vs. < 1 %") - the German number
 * format is preserved and the last frame shows exactly the original text. Screen readers only read the final value;
 * with "reduce motion" the final value appears immediately.
 */

const NUM = /\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:,\d+)?/g

interface Token { start: number; end: number; value: number; decimals: number; grouped: boolean }

function parse(text: string): Token[] {
  return Array.from(text.matchAll(NUM)).map((m) => {
    const raw = m[0]
    const decimals = raw.includes(',') ? raw.split(',')[1].length : 0
    return {
      start: m.index ?? 0, end: (m.index ?? 0) + raw.length, decimals, grouped: raw.includes('.'),
      value: Number(raw.replace(/\./g, '').replace(',', '.')),
    }
  })
}

function frame(text: string, tokens: Token[], t: number): string {
  let out = '', pos = 0
  tokens.forEach((k) => {
    const v = k.value * t
    out += text.slice(pos, k.start) + v.toLocaleString('de-DE', {
      minimumFractionDigits: k.decimals, maximumFractionDigits: k.decimals, useGrouping: k.grouped,
    })
    pos = k.end
  })
  return out + text.slice(pos)
}

const reducedMotion = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

export function CountUp({ value, duration = 1100 }: { value: string; duration?: number }) {
  const tokens = useMemo(() => parse(value), [value])
  const [t, setT] = useState(() => (reducedMotion() || !tokens.length ? 1 : 0))
  useEffect(() => {
    if (reducedMotion() || !tokens.length) { setT(1); return }
    let raf = 0
    const t0 = performance.now()
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / duration)
      setT(1 - (1 - p) ** 3)
      if (p < 1) raf = window.requestAnimationFrame(step)
    }
    setT(0)
    raf = window.requestAnimationFrame(step)
    return () => window.cancelAnimationFrame(raf)
  }, [tokens, duration])
  return (
    <>
      <span aria-hidden="true">{t >= 1 ? value : frame(value, tokens, t)}</span>
      <span className="sr-only">{value}</span>
    </>
  )
}
