// The shape of a pitch: six slides in T's CVS format, plus the sources, calculations and research
// trail behind them. Everything the app shows or exports is built from one of these. Sample pitches
// ship as JSON files in /samples; T's own runs are saved on the device and downloaded as
// `.pitch.json`. Both are checked against this schema before they are shown.
//
// Text fields may carry footnote markers written as [^n]. Each slide's `footnotes` list says what
// footnote n is; a footnote's text may cite sources as [S3] and calculations as [C2], which the app
// turns into links.

import { z } from 'zod';

const text = (max: number) => z.string().min(1).max(max);
const short = text(200);
const para = text(900);

export const Footnote = z.object({ n: z.number().int().min(1).max(30), text: text(700) });
export type Footnote = z.infer<typeof Footnote>;

const SlideBase = {
  kicker: text(80),         // small capitals above the headline, e.g. "HYPOTHESIS 1 · OVERWORK DRIVES PEOPLE OUT"
  headline: text(160),      // a claim, not a topic
  footnotes: z.array(Footnote).max(12),
  note: text(1200),         // speaker note
};

export const CoverSlide = z.object({
  ...SlideBase,
  subhead: short,           // "Two hypotheses from public data, and a simple way to check them"
  buyer: short,             // "For: Heidi Capozzi, EVP and Chief People Officer, CVS Health[^1]"
  prepared: short,          // "Prepared by Tarakshya Mehrish · October 2026"
});

export const Tile = z.object({ value: text(24), label: text(120) });
export const TodaySlide = z.object({
  ...SlideBase,
  tiles: z.array(Tile).length(4),
  question: short,          // the one question that matters
  chain: z.array(z.object({ label: text(60), sub: text(60) })).length(3), // situation → H1 → H2
});

export const Point = z.object({ lead: text(80), text: para });
export const TestBox = z.object({
  data: z.array(text(120)).min(1).max(3), // the target's own datasets that would test it
  question: short,
  kill: short,                            // "If not, the hypothesis is wrong and we drop it."
});

export const H1Slide = z.object({ ...SlideBase, points: z.array(Point).min(2).max(4), test: TestBox });

export const Scenario = z.object({
  caption: short,
  columns: z.array(text(40)).length(3),
  rows: z.array(z.array(text(40)).length(3)).min(2).max(4),
  caveat: short,            // "A scenario, not a forecast. …"
});
export const H2Slide = z.object({
  ...SlideBase,
  points: z.array(Point).min(2).max(5),
  scenario: Scenario,
  test: short,              // "Test with CVS data: …"
});

export const SolutionSlide = z.object({
  ...SlideBase,
  agent: text(60),          // the agent's name, e.g. "Pay Watch"
  steps: z.array(z.object({ name: text(30), text: text(220) })).length(3), // Watches → Flags → Recommends
  points: z.array(Point).min(2).max(4), // why it fits, the business case, people decide, the ask
});

/** A file the person running the pitch uploaded is cited as `upload:<file name>`, not a web address. */
export const UPLOAD = 'upload:';
export const isUpload = (url: string) => url.startsWith(UPLOAD);
export const uploadName = (url: string) => url.slice(UPLOAD.length);

export const Source = z.object({
  id: z.string().regex(/^S\d{1,2}$/),
  title: text(240),
  publisher: text(120),
  date: z.string().max(40).nullable(),  // when the source was published, as written on it
  url: z.string().max(600).refine(u => /^https?:\/\/\S+$/.test(u) || (isUpload(u) && u.length > UPLOAD.length), 'a web address or an uploaded file'),
  quote: z.string().max(600).nullable(), // the sentence a figure was taken from
});
export type Source = z.infer<typeof Source>;

export const Calc = z.object({
  id: z.string().regex(/^C\d{1,2}$/),
  label: text(160),
  formula: text(400),       // written out as on the slide, e.g. "20% × $39,240 = $7,848"
  inputs: z.array(z.object({ name: text(120), value: text(60), source: z.string().max(40).nullable() })).max(10),
  result: text(60),
  code: z.string().max(4000).nullable(), // the code that produced it, when the engine ran it
});
export type Calc = z.infer<typeof Calc>;

export const Hypothesis = z.object({
  id: z.string().max(8),
  title: text(160),
  mechanism: text(600),
  verdict: z.enum(['kept', 'dropped']),
  reason: text(600),
  confidence: z.enum(['low', 'medium', 'high']),
});
export type Hypothesis = z.infer<typeof Hypothesis>;

export const STAGES = ['brief', 'files', 'scout', 'hypothesize', 'test', 'size', 'write', 'check'] as const;
export type Stage = (typeof STAGES)[number];

export const TrailEvent = z.object({
  stage: z.enum(STAGES),
  kind: z.enum(['search', 'source', 'fact', 'note', 'check']),
  text: text(600),
  url: z.string().max(600).nullable().optional(),
});
export type TrailEvent = z.infer<typeof TrailEvent>;

export const Pitch = z.object({
  format: z.literal('thesis.pitch/1'),
  id: z.string().regex(/^[a-z0-9-]{3,80}$/),
  createdAt: z.string(),
  origin: z.enum(['engine', 'by-hand']),
  seller: z.object({ name: text(80), url: z.string().max(300).nullable() }),
  target: z.object({ name: text(120) }),
  func: text(80),
  slides: z.object({
    cover: CoverSlide,
    today: TodaySlide,
    h1: H1Slide,
    h2: H2Slide,
    solution: SolutionSlide,
    sourcesNote: text(400),  // speaker note on the Sources slide
    sourcesLine: short,      // "Sources (all opened 22–26 October 2026)"
  }),
  sources: z.array(Source).min(1).max(40),
  calcs: z.array(Calc).max(20),
  hypotheses: z.array(Hypothesis).max(12),
  trail: z.array(TrailEvent).max(400),
  flags: z.array(text(300)).max(20),     // anything the Check stage could not clear
  meta: z.object({
    costUsd: z.number().nullable(),
    seconds: z.number().nullable(),
    searches: z.number().nullable(),
    models: z.array(z.string()).max(4),
  }),
});
export type Pitch = z.infer<typeof Pitch>;

export const SLIDE_ORDER = ['cover', 'today', 'h1', 'h2', 'solution', 'sources'] as const;
export type SlideKey = (typeof SLIDE_ORDER)[number];

/** Split text on footnote markers: "Pay[^2] rose" → ["Pay", 2, " rose"]. */
export function splitFootnotes(s: string): (string | number)[] {
  const out: (string | number)[] = [];
  const re = /\[\^(\d{1,2})\]/g;
  let last = 0;
  for (let m = re.exec(s); m; m = re.exec(s)) {
    if (m.index > last) out.push(s.slice(last, m.index));
    out.push(Number(m[1]));
    last = m.index + m[0].length;
  }
  if (last < s.length) out.push(s.slice(last));
  return out;
}

/**
 * Split footnote text on source and calc references, keeping the brackets as text:
 * "See [S3] and [S1, C2]" → "See ", "[", S3, "]", " and ", "[", S1, ", ", C2, "]".
 */
export function splitRefs(s: string): { text: string; ref: string | null }[] {
  const out: { text: string; ref: string | null }[] = [];
  const re = /\[([SC]\d{1,2}(?:,\s*[SC]\d{1,2})*)\]/g;
  let last = 0;
  for (let m = re.exec(s); m; m = re.exec(s)) {
    if (m.index > last) out.push({ text: s.slice(last, m.index), ref: null });
    out.push({ text: '[', ref: null });
    m[1].split(/,\s*/).forEach((id, i) => {
      if (i > 0) out.push({ text: ', ', ref: null });
      out.push({ text: id, ref: id });
    });
    out.push({ text: ']', ref: null });
    last = m.index + m[0].length;
  }
  if (last < s.length) out.push({ text: s.slice(last), ref: null });
  return out;
}

/** Strip footnote markers, for plain-text uses (titles, aria labels). */
export const plain = (s: string) => s.replace(/\[\^\d{1,2}\]/g, '');

/** Every problem that would make a pitch untrustworthy to show: dangling footnotes and references. */
export function integrityProblems(p: Pitch): string[] {
  const problems: string[] = [];
  const sourceIds = new Set(p.sources.map(s => s.id));
  const calcIds = new Set(p.calcs.map(c => c.id));
  const slides = [
    ['cover', p.slides.cover], ['today', p.slides.today], ['h1', p.slides.h1], ['h2', p.slides.h2], ['solution', p.slides.solution],
  ] as const;
  for (const [key, slide] of slides) {
    const notes = new Set(slide.footnotes.map(f => f.n));
    const used = new Set<number>();
    for (const s of collectText(slide)) for (const part of splitFootnotes(s)) if (typeof part === 'number') used.add(part);
    for (const n of used) if (!notes.has(n)) problems.push(`${key}: marker [^${n}] has no footnote`);
    for (const f of slide.footnotes) {
      for (const r of splitRefs(f.text)) {
        if (r.ref?.startsWith('S') && !sourceIds.has(r.ref)) problems.push(`${key}: footnote ${f.n} cites missing ${r.ref}`);
        if (r.ref?.startsWith('C') && !calcIds.has(r.ref)) problems.push(`${key}: footnote ${f.n} cites missing ${r.ref}`);
      }
    }
  }
  for (const c of p.calcs) for (const i of c.inputs) if (i.source && !sourceIds.has(i.source) && !calcIds.has(i.source)) problems.push(`${c.id}: input "${i.name}" cites missing ${i.source}`);
  return problems;
}

/** All visible strings on a slide (not its footnotes or note). */
export function collectText(v: unknown): string[] {
  if (typeof v === 'string') return [v];
  if (Array.isArray(v)) return v.flatMap(collectText);
  if (v && typeof v === 'object') {
    return Object.entries(v).filter(([k]) => k !== 'footnotes' && k !== 'note').flatMap(([, x]) => collectText(x));
  }
  return [];
}
