// The automatic half of the Check stage: every number visible on a slide must match (allowing for
// rounding) a number in a fact, a source quote or a calculation. Years, small counts and scenario
// levers are ignored. What can't be traced is sent back for revision, then flagged.

import { collectText, type Pitch } from './pitch';
import type { Ledger } from './run-types';

export interface Num { raw: string; value: number }

const SCALE: Record<string, number> = { k: 1e3, m: 1e6, mn: 1e6, million: 1e6, b: 1e9, bn: 1e9, billion: 1e9, t: 1e12, trillion: 1e12, lakh: 1e5, crore: 1e7, cr: 1e7 };

/** Numbers in text, with $/%/scale read: "$10.6B" → 1.06e10, "+7.3%" → 7.3, "300,000+" → 300000. */
export function numbersIn(text: string): (Num & { money: boolean; pct: boolean; context: string })[] {
  const out: (Num & { money: boolean; pct: boolean; context: string })[] = [];
  const re = /([$€£₹])?\s?(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s?(%|percent\b|k\b|mn\b|m\b|million\b|bn\b|b\b|billion\b|t\b|trillion\b|lakh\b|crore\b|cr\b)?/gi;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const [raw, cur, digits, unit] = m;
    let value = Number(digits.replace(/,/g, ''));
    const u = unit?.toLowerCase();
    const pct = u === '%' || u === 'percent';
    if (u && !pct) value *= SCALE[u] ?? 1;
    out.push({ raw: raw.trim(), value, money: !!cur, pct, context: text.slice(m.index + raw.length, m.index + raw.length + 10) });
  }
  return out;
}

function ignorable(n: ReturnType<typeof numbersIn>[number]): boolean {
  if (n.money || n.pct) return false;
  if (Number.isInteger(n.value) && n.value >= 1990 && n.value <= 2040) return true;   // years
  if (n.value <= 12) return true;                                                     // small counts, slide numbers, quarters
  if (/^\s?-?\s?(day|days|week|weeks|month|months|year|years|hour|hours|minute|minutes)\b/i.test(n.context)) return true; // "90-day pilot"
  return false;
}

const close = (a: number, b: number) => a === b || Math.abs(a - b) <= 0.015 * Math.max(Math.abs(a), Math.abs(b));

export function numbersWithoutTrace(p: Pitch, l: Ledger): { slide: string; number: string }[] {
  const corpus = [
    ...l.facts.flatMap(f => [f.text, f.quote ?? '']),
    ...l.calcs.flatMap(c => [c.formula, c.result, ...c.inputs.map(i => i.display), String(c.value)]),
  ].flatMap(t => numbersIn(t).map(n => n.value));
  const missing: { slide: string; number: string }[] = [];
  const slides = { cover: p.slides.cover, today: p.slides.today, h1: p.slides.h1, h2: p.slides.h2, solution: p.slides.solution };
  for (const [key, slide] of Object.entries(slides)) {
    for (const t of collectText(slide)) {
      for (const n of numbersIn(t.replace(/\[\^\d{1,2}\]/g, ''))) {
        if (ignorable(n)) continue;
        if (!corpus.some(c => close(c, n.value) || (n.pct && close(c, n.value / 100)) || (n.pct && close(c * 100, n.value)))) {
          missing.push({ slide: key, number: n.raw });
        }
      }
    }
  }
  return missing;
}
