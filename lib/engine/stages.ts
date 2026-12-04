// The seven stages. Each takes the brief and the ledger gathered so far, makes one Claude call (the
// Check stage may make a second, to revise), checks what came back, and returns it with its trail
// and cost. Server-only; called by /api/stage.

import type Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { callClaude, normUrl, OPUS, quoteFound, SONNET, type CallResult } from './claude';
import * as P from './prompts';
import { agrees, evaluate } from '../expr';
import { CoverSlide, H1Slide, H2Slide, SolutionSlide, TodaySlide, integrityProblems, type Stage, type TrailEvent, type Pitch } from '../pitch';
import type { Brief, CalcOut, Found, Ledger, StageOutput, Upload, Usage } from '../run-types';
import { UPLOAD } from '../pitch';
import { numbersWithoutTrace } from '../trace';

export class StageFail extends Error {
  constructor(message: string, public retry = true) { super(message); }
}

export interface StageResult { output: StageOutput; trail: TrailEvent[]; usage: Usage }

const ev = (stage: Stage, kind: TrailEvent['kind'], text: string, url: string | null = null): TrailEvent =>
  ({ stage, kind, text: text.slice(0, 600), url });

const addUsage = (a: Usage, b: Usage): Usage =>
  ({ costUsd: a.costUsd + b.costUsd, seconds: a.seconds + b.seconds, searches: a.searches + b.searches, model: a.model === b.model ? a.model : `${a.model}+${b.model}` });

// ---------- Context passed to Claude ----------
function briefText(b: Brief, l: Ledger): string {
  return [
    `Target company: ${b.target}`,
    `Function: ${l.func ?? b.func ?? '(not given — choose one)'}`,
    `Seller: ${b.seller}${b.sellerUrl ? ` (${b.sellerUrl})` : ''}`,
    b.buyer ? `The pitch is for: ${b.buyer}` : null,
    `Prepared by: ${b.preparedBy} · ${b.month}`,
  ].filter(Boolean).join('\n');
}

function sellerText(l: Ledger): string {
  if (!l.seller) return 'Seller products: (unknown)';
  return `Seller: ${l.seller.name}. ${l.seller.summary}\nProducts:\n${l.seller.products.map(p => `- ${p.name}: ${p.what}`).join('\n')}`;
}

function factsText(l: Ledger): string {
  const src = l.sources.map(s => `${s.id}. ${s.title} · ${s.publisher}${s.date ? ` · ${s.date}` : ''} · ${s.url}`).join('\n');
  const facts = l.facts.map(f => `${f.id} [${f.source}] ${f.text}${f.quote ? ` — “${f.quote}”` : ''}`).join('\n');
  const buyer = l.buyer ? `Buyer: ${l.buyer.name}, ${l.buyer.title}${l.buyer.source ? ` [${l.buyer.source}]` : ''}` : 'Buyer: (not found)';
  return `${buyer}\n\nSources:\n${src || '(none)'}\n\nFacts:\n${facts || '(none)'}`;
}

function hypothesesText(l: Ledger): string {
  return l.candidates.map(c => {
    const v = l.verdicts.find(x => x.id === c.id);
    const role = l.chain?.h1 === c.id ? ' (KEPT as Hypothesis 1, the mechanism)' : l.chain?.h2 === c.id ? ' (KEPT as Hypothesis 2, the price)' : v ? ` (${v.verdict})` : '';
    return `${c.id}${role}: ${c.title}\n  Mechanism: ${c.mechanism}\n  Kill: ${c.kill}${v ? `\n  Verdict: ${v.reason}` : ''}`;
  }).join('\n');
}

function calcsText(l: Ledger): string {
  return l.calcs.map(c => `${c.id}. ${c.label}: ${c.formula} → ${c.result}. Inputs: ${c.inputs.map(i => `${i.name} = ${i.display}${i.source ? ` [${i.source}]` : ''}`).join('; ')}`).join('\n') || '(none)';
}

const textBlock = (text: string): Anthropic.ContentBlockParam => ({ type: 'text', text });

// ---------- Checking what came back ----------
/** Keep only sources and facts whose URL Claude actually saw in a search result or fetched page. */
function keepSeen(stage: Stage, r: CallResult, raw: { sources: Found['sources']; facts: { text: string; url: string; quote: string | null }[] }, trail: TrailEvent[]): Found {
  const sources = new Map<string, Found['sources'][number]>();
  for (const s of raw.sources) {
    const u = normUrl(s.url);
    if (r.seen.has(u) && !sources.has(u)) sources.set(u, { ...s, url: u });
  }
  const facts: Found['facts'] = [];
  let unseen = 0;
  for (const f of raw.facts) {
    const u = normUrl(f.url);
    if (!r.seen.has(u)) { unseen++; continue; }
    if (!sources.has(u)) sources.set(u, { url: u, title: r.seen.get(u)!.title || u, publisher: new URL(u).hostname.replace(/^www\./, ''), date: r.seen.get(u)!.date });
    facts.push({ text: f.text, url: u, quote: f.quote, verified: quoteFound(r.fetched.get(u), f.quote) });
  }
  if (unseen) trail.push(ev(stage, 'check', `Set aside ${unseen} fact${unseen > 1 ? 's' : ''} citing a page Thesis never opened.`));
  return { sources: [...sources.values()], facts };
}

function searchTrail(stage: Stage, r: CallResult, trail: TrailEvent[]) {
  for (const q of r.searches) trail.push(ev(stage, 'search', q));
}

function needJson<T>(stage: string, schema: z.ZodType<T>, r: CallResult): T {
  const parsed = schema.safeParse(r.json);
  if (!parsed.success) {
    console.error(JSON.stringify({ event: 'stage_bad_json', stage, stop: r.stop, issues: parsed.error.issues.slice(0, 5) }));
    throw new StageFail(r.stop === 'max_tokens' ? 'Thesis ran out of room on this step. Try it again.' : 'Thesis’s answer for this step didn’t come back in the right shape. Try it again.');
  }
  return parsed.data;
}

// ---------- Stages ----------
const SourceIn = z.object({ url: z.string(), title: z.string(), publisher: z.string(), date: z.string().nullable() });
const FactIn = z.object({ text: z.string(), url: z.string(), quote: z.string().nullable() });

async function brief(b: Brief, l: Ledger): Promise<StageResult> {
  const trail: TrailEvent[] = [];
  const r = await callClaude({
    model: SONNET, system: P.BRIEF_SYSTEM, schema: P.BRIEF_SCHEMA, maxTokens: 4000,
    tools: [
      { type: 'web_fetch_20260318', name: 'web_fetch', max_uses: 3, max_content_tokens: 8000 },
      { type: 'web_search_20260318', name: 'web_search', max_uses: 2 },
    ],
    content: [textBlock(`${briefText(b, l)}\n\n${b.sellerNotes ? `Notes on the seller from the person running the pitch:\n${b.sellerNotes}` : 'No notes; use the website.'}`)],
  });
  const out = needJson('brief', z.object({
    summary: z.string(), products: z.array(z.object({ name: z.string(), what: z.string(), url: z.string().nullable() })), sources: z.array(SourceIn),
  }), r);
  searchTrail('brief', r, trail);
  const found = keepSeen('brief', r, { sources: out.sources, facts: [] }, trail);
  if (!out.products.length) throw new StageFail('Couldn’t find what the seller sells. Add a few lines of product notes and try again.', false);
  trail.push(ev('brief', 'note', `${out.products.length} products: ${out.products.map(p => p.name).join(', ')}.`));
  return {
    output: { stage: 'brief', seller: { name: b.seller, summary: out.summary.slice(0, 600), products: out.products.slice(0, 12).map(p => ({ name: p.name.slice(0, 80), what: p.what.slice(0, 400), url: p.url && r.seen.has(normUrl(p.url)) ? normUrl(p.url) : null })) }, found },
    trail, usage: r.usage,
  };
}

/** The upload's name as it will be cited: `upload:<name>`, made safe and unique enough. */
export const uploadUrl = (name: string) => `${UPLOAD}${name.replace(/[\u0000-\u001f\s]+/g, ' ').trim().slice(0, 100) || 'file'}`;

async function files(b: Brief, l: Ledger, up: Upload | undefined): Promise<StageResult> {
  if (!up) throw new StageFail('No file came with this step. Try it again.', false);
  const block: Anthropic.ContentBlockParam = up.mediaType === 'application/pdf'
    ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: up.data }, title: up.name }
    : { type: 'image', source: { type: 'base64', media_type: up.mediaType, data: up.data } };
  const r = await callClaude({
    model: SONNET, system: P.FILES_SYSTEM, schema: P.FILES_SCHEMA, maxTokens: 6000, timeoutMs: 180_000,
    content: [block, textBlock(`${briefText(b, l)}\n\nThe file is called “${up.name}”.`)],
  });
  const out = needJson('files', z.object({
    title: z.string(), kind: z.string(), what: z.string(),
    facts: z.array(z.object({ text: z.string(), quote: z.string().nullable(), where: z.string() })),
  }), r);
  const url = uploadUrl(up.name);
  const title = out.title.trim().slice(0, 200) || up.name;
  const found: Found = {
    sources: [{ url, title, publisher: `Provided by ${b.preparedBy}`.slice(0, 120), date: null }],
    facts: out.facts.slice(0, 15).map(f => ({
      text: `${f.text.trim()}${f.where.trim() ? ` (${f.where.trim()})` : ''}`.slice(0, 700),
      url, quote: f.quote?.trim() || null, verified: false,
    })),
  };
  if (!found.facts.length) found.sources = [];
  const trail: TrailEvent[] = [
    ev('files', 'source', `${title} · your file “${up.name}”`),
    ev('files', 'note', found.facts.length ? `${found.facts.length} fact${found.facts.length > 1 ? 's' : ''} taken from it${out.kind === 'chart' ? '; chart values are approximate' : ''}.` : `Nothing usable for this pitch: ${out.what.slice(0, 300)}`),
  ];
  return { output: { stage: 'files', found }, trail, usage: r.usage };
}

async function scout(b: Brief, l: Ledger): Promise<StageResult> {
  const trail: TrailEvent[] = [];
  const r = await callClaude({
    model: SONNET, system: P.SCOUT_SYSTEM, schema: P.SCOUT_SCHEMA, maxTokens: 12000, rounds: 6,
    tools: [
      { type: 'web_search_20260318', name: 'web_search', max_uses: 15 },
      { type: 'web_fetch_20260318', name: 'web_fetch', max_uses: 6, max_content_tokens: 12000 },
    ],
    content: [textBlock(`${briefText(b, l)}\n\n${sellerText(l)}${l.facts.length ? `\n\nThe preparer has already supplied these facts from their own files. Don't repeat them; find what they don't cover, and check any that public sources can confirm or update:\n${factsText(l)}` : ''}`)],
  });
  const out = needJson('scout', z.object({
    func: z.string(), buyer: z.object({ name: z.string(), title: z.string(), url: z.string().nullable(), quote: z.string().nullable() }),
    facts: z.array(FactIn), sources: z.array(SourceIn),
  }), r);
  searchTrail('scout', r, trail);
  const found = keepSeen('scout', r, out, trail);
  if (found.facts.length < 6) throw new StageFail('Too little public information came back about this company. Try again, or check the name.');
  const buyerUrl = out.buyer.url && r.seen.has(normUrl(out.buyer.url)) ? normUrl(out.buyer.url) : null;
  if (buyerUrl && !found.sources.some(s => s.url === buyerUrl)) {
    const s = r.seen.get(buyerUrl)!;
    found.sources.push({ url: buyerUrl, title: s.title, publisher: new URL(buyerUrl).hostname.replace(/^www\./, ''), date: s.date });
  }
  for (const s of found.sources) trail.push(ev('scout', 'source', `${s.title} · ${s.publisher}`, s.url));
  const verified = found.facts.filter(f => f.verified).length;
  trail.push(ev('scout', 'note', `${found.facts.length} facts kept; ${verified} matched word for word on a page Thesis read in full.`));
  if (!buyerUrl) trail.push(ev('scout', 'check', `Buyer “${out.buyer.name}” could not be tied to a page Thesis opened; the pitch addresses the role instead of the name.`));
  return {
    output: {
      stage: 'scout', func: (b.func ?? out.func).slice(0, 80),
      buyer: buyerUrl ? { name: out.buyer.name.slice(0, 100), title: out.buyer.title.slice(0, 160), source: null, url: buyerUrl } : { name: '', title: out.buyer.title.slice(0, 160), source: null, url: null },
      found,
    },
    trail, usage: r.usage,
  };
}

async function hypothesize(b: Brief, l: Ledger): Promise<StageResult> {
  const r = await callClaude({
    model: OPUS, system: P.HYPOTHESIZE_SYSTEM, schema: P.HYPOTHESIZE_SCHEMA, maxTokens: 16000, think: true, effort: 'high',
    content: [textBlock(`${briefText(b, l)}\n\n${sellerText(l)}\n\n${factsText(l)}`)],
  });
  const out = needJson('hypothesize', z.object({ candidates: z.array(z.object({
    id: z.string(), title: z.string(), mechanism: z.string(), support: z.string(), kill: z.string(), searchFor: z.string(),
  })) }), r);
  const ids = 'ABCDEF';
  const candidates = out.candidates.slice(0, 6).map((c, i) => ({
    id: ids[i], title: c.title.slice(0, 160), mechanism: c.mechanism.slice(0, 600), support: c.support.slice(0, 600), kill: c.kill.slice(0, 600), searchFor: c.searchFor.slice(0, 300),
  }));
  if (candidates.length < 4) throw new StageFail('Too few hypotheses came back. Try this step again.');
  return {
    output: { stage: 'hypothesize', candidates },
    trail: candidates.map(c => ev('hypothesize', 'note', `${c.id}. ${c.title}`)),
    usage: r.usage,
  };
}

async function test(b: Brief, l: Ledger): Promise<StageResult> {
  const trail: TrailEvent[] = [];
  const r = await callClaude({
    model: OPUS, system: P.TEST_SYSTEM, schema: P.testSchema(l.candidates.map(c => c.id)), maxTokens: 16000, think: true, effort: 'high', rounds: 6,
    tools: [
      { type: 'web_search_20260318', name: 'web_search', max_uses: 10 },
      { type: 'web_fetch_20260318', name: 'web_fetch', max_uses: 4, max_content_tokens: 10000 },
    ],
    content: [textBlock(`${briefText(b, l)}\n\n${sellerText(l)}\n\n${factsText(l)}\n\nCandidates:\n${l.candidates.map(c => `${c.id}: ${c.title}\n  Mechanism: ${c.mechanism}\n  Support: ${c.support}\n  Kill: ${c.kill}\n  Search for: ${c.searchFor}`).join('\n')}`)],
  });
  const out = needJson('test', z.object({
    verdicts: z.array(z.object({ id: z.string(), verdict: z.enum(['kept', 'dropped']), confidence: z.enum(['low', 'medium', 'high']), reason: z.string() })),
    chain: z.object({ h1: z.string(), h2: z.string(), why: z.string() }),
    facts: z.array(FactIn), sources: z.array(SourceIn),
  }), r);
  searchTrail('test', r, trail);
  const pick = pickChain(l.candidates.map(c => c.id), out.chain, out.verdicts);
  if (!pick) {
    console.error(JSON.stringify({ event: 'test_no_chain', chain: out.chain, verdicts: out.verdicts.map(v => `${v.id}:${v.verdict}`), stop: r.stop }));
    throw new StageFail('The test step didn’t settle on two hypotheses. Try it again.');
  }
  const { h1, h2 } = pick;
  if (pick.repaired) trail.push(ev('test', 'check', `Read the chosen pair as ${h1} → ${h2} from the drafted answer.`));
  // The chain decides what is kept; every other candidate is dropped, whatever the verdict said.
  const ids = l.candidates.map(c => c.id);
  const verdicts = l.candidates.map(c => {
    const v = out.verdicts.find(x => letterOf(x.id, ids) === c.id);
    const kept = c.id === h1 || c.id === h2;
    return {
      id: c.id, verdict: kept ? 'kept' as const : 'dropped' as const, confidence: v?.confidence ?? 'low' as const,
      reason: (v?.reason ?? (kept ? out.chain.why : 'Not chosen for the chain.')).slice(0, 600),
    };
  });
  const found = keepSeen('test', r, out, trail);
  for (const s of found.sources) trail.push(ev('test', 'source', `${s.title} · ${s.publisher}`, s.url));
  for (const v of verdicts) {
    const c = l.candidates.find(x => x.id === v.id)!;
    trail.push(ev('test', 'note', `${v.verdict === 'kept' ? 'Kept' : 'Dropped'} ${c.id}. ${c.title}: ${v.reason}`));
  }
  return { output: { stage: 'test', verdicts, chain: { h1, h2, why: out.chain.why.slice(0, 600) }, found }, trail, usage: r.usage };
}

/** "C", "c", "C.", "Candidate C", "C: Overwork…" → "C" (only if it is one of the candidates). */
export function letterOf(raw: string, ids: string[]): string | null {
  const t = raw.trim();
  if (ids.includes(t)) return t;
  const m = /^(?:candidate|hypothesis)?\s*\(?([A-Za-z])\b/i.exec(t);
  const up = m?.[1].toUpperCase() ?? null;
  return up && ids.includes(up) ? up : null;
}

/**
 * The two hypotheses the Test stage chose: the mechanism (h1) and its price (h2). Accepts small
 * slips in how the letters are written; if the chain itself is unusable but exactly two candidates
 * were marked kept, uses those, in the order given.
 */
export function pickChain(ids: string[], chain: { h1: string; h2: string }, verdicts: { id: string; verdict: string }[]): { h1: string; h2: string; repaired: boolean } | null {
  const h1 = letterOf(chain.h1, ids);
  const h2 = letterOf(chain.h2, ids);
  if (h1 && h2 && h1 !== h2) return { h1, h2, repaired: h1 !== chain.h1 || h2 !== chain.h2 };
  const kept = [...new Set(verdicts.filter(v => v.verdict === 'kept').map(v => letterOf(v.id, ids)).filter((x): x is string => !!x))];
  if (kept.length === 2) return { h1: kept[0], h2: kept[1], repaired: true };
  return null;
}

/** Format a re-run result the way Claude formatted its own (currency, %, M/B, decimals). */
export function formatLike(v: number, like: string): string {
  const cur = /^[+-]?\s*([$€£₹])/.exec(like)?.[1] ?? '';
  const pct = /%\s*$/.test(like);
  const scale = /(\d)\s*([KMB]|crore|lakh)\b/i.exec(like)?.[2] ?? '';
  const sign = /^\+/.test(like.trim()) && v > 0 ? '+' : v < 0 ? '−' : '';
  let x = Math.abs(v) * (pct ? 100 : 1);
  const div: Record<string, number> = { K: 1e3, M: 1e6, B: 1e9, k: 1e3, m: 1e6, b: 1e9, crore: 1e7, lakh: 1e5 };
  if (scale) x /= div[scale] ?? div[scale.toUpperCase()] ?? 1;
  const decimals = (/\.(\d+)/.exec(like.replace(/,/g, ''))?.[1].length) ?? 0;
  const body = x.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  return `${sign}${cur}${body}${scale ? (scale.length > 1 ? ` ${scale}` : scale) : ''}${pct ? '%' : ''}`;
}

async function size(b: Brief, l: Ledger): Promise<StageResult> {
  const trail: TrailEvent[] = [];
  const h2 = l.candidates.find(c => c.id === l.chain?.h2);
  const h1 = l.candidates.find(c => c.id === l.chain?.h1);
  if (!h1 || !h2) throw new StageFail('The hypotheses are missing. Run the Test step again.', false);
  const r = await callClaude({
    model: SONNET, system: P.SIZE_SYSTEM, schema: P.SIZE_SCHEMA, maxTokens: 8000, rounds: 4,
    tools: [{ type: 'code_execution_20260521', name: 'code_execution' }],
    content: [textBlock(`${briefText(b, l)}\n\nHypothesis 1 (mechanism): ${h1.title}. ${h1.mechanism}\nHypothesis 2 (price): ${h2.title}. ${h2.mechanism}\n\n${factsText(l)}`)],
  });
  const out = needJson('size', z.object({ calcs: z.array(z.object({
    id: z.string(), label: z.string(), formula: z.string(), expr: z.string(),
    inputs: z.array(z.object({ key: z.string(), name: z.string(), value: z.number(), display: z.string(), source: z.string().nullable() })),
    value: z.number(), result: z.string(),
  })) }), r);

  const factSource = new Map(l.facts.map(f => [f.id, f.source]));
  const calcs: CalcOut[] = [];
  const values = new Map<string, number>();
  for (const [i, c] of out.calcs.slice(0, 20).entries()) {
    const id = `C${i + 1}`;
    const vars: Record<string, number> = {};
    for (const inp of c.inputs) vars[inp.key] = inp.value;
    let v: number;
    try { v = evaluate(c.expr, vars); } catch (e) {
      trail.push(ev('size', 'check', `Dropped “${c.label}”: its formula could not be re-run (${(e as Error).message}).`));
      continue;
    }
    let result = c.result;
    if (!agrees(v, c.value)) {
      result = formatLike(v, c.result);
      trail.push(ev('size', 'check', `${id}: the drafted figure ${c.result} didn’t match the re-run; using ${result}.`));
    }
    // Inputs cite facts by F-number; the pitch cites the fact's source instead. C-numbers are
    // renumbered to the order kept here.
    const inputs = c.inputs.map(inp => {
      const ref = inp.source?.trim() ?? null;
      const source = ref && /^F\d+$/.test(ref) ? factSource.get(ref) ?? null : ref && /^C\d+$/.test(ref) ? ref : ref && /^S\d+$/.test(ref) ? ref : null;
      return { key: inp.key.slice(0, 40), name: inp.name.slice(0, 120), value: inp.value, display: inp.display.slice(0, 60), source };
    });
    values.set(id, v);
    calcs.push({ id, label: c.label.slice(0, 160), formula: c.formula.slice(0, 400), expr: c.expr.slice(0, 400), inputs, value: v, result: result.slice(0, 60) });
    trail.push(ev('size', 'note', `${id}. ${c.label}: ${c.formula}`));
  }
  if (!calcs.length) throw new StageFail('No calculation could be checked. Try this step again.');
  return { output: { stage: 'size', calcs }, trail, usage: r.usage };
}

const SlidesShape = z.object({
  cover: CoverSlide, today: TodaySlide, h1: H1Slide, h2: H2Slide, solution: SolutionSlide,
  sourcesLine: z.string().min(1).max(200), sourcesNote: z.string().min(1).max(400),
});
export type SlidesShape = z.infer<typeof SlidesShape>;

function writeContext(b: Brief, l: Ledger): string {
  return `${briefText(b, l)}\n\n${sellerText(l)}\n\n${factsText(l)}\n\nHypotheses:\n${hypothesesText(l)}\n\nCalculations (cite as [C#]; the scenario rows are among them):\n${calcsText(l)}`;
}

/** Repair small shape slips (e.g. footnote numbers as floats) before validating. */
function tidySlides(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object') return raw;
  const s = raw as Record<string, Record<string, unknown>>;
  for (const k of ['cover', 'today', 'h1', 'h2', 'solution']) {
    const slide = s[k];
    if (slide && Array.isArray(slide.footnotes)) slide.footnotes = (slide.footnotes as { n: number; text: string }[]).map(f => ({ ...f, n: Math.round(Number(f.n)) }));
  }
  return raw;
}

function validSlides(stage: string, raw: unknown): SlidesShape {
  const parsed = SlidesShape.safeParse(tidySlides(raw));
  if (!parsed.success) {
    console.error(JSON.stringify({ event: 'slides_invalid', stage, issues: parsed.error.issues.slice(0, 8) }));
    throw new StageFail('The slides came back in the wrong shape. Try this step again.');
  }
  return parsed.data;
}

const issuesText = (e: z.ZodError) =>
  e.issues.slice(0, 25).map(i => `- ${i.path.join('.') || '(top level)'}: ${i.message}`).join('\n');

/**
 * Slides are too large for structured outputs, so they come back as plain JSON text. If that text
 * doesn't match the shape (a missing field, five tiles instead of four, a field too long), one
 * quick Sonnet pass fixes the shape without touching the wording; then it must pass.
 */
async function slidesOrRepair(stage: string, raw: unknown, trail: TrailEvent[], canRepair = true): Promise<{ slides: SlidesShape; usage: Usage | null }> {
  if (raw == null) throw new StageFail('The slides didn’t come back. Try this step again.');
  const first = SlidesShape.safeParse(tidySlides(raw));
  if (first.success) return { slides: first.data, usage: null };
  if (!canRepair) return { slides: validSlides(stage, raw), usage: null };
  console.error(JSON.stringify({ event: 'slides_repair', stage, issues: first.error.issues.slice(0, 8) }));
  const r = await callClaude({
    model: SONNET, system: P.REPAIR_SYSTEM, schema: null, maxTokens: 14000, timeoutMs: 120_000,
    content: [textBlock(`Problems:\n${issuesText(first.error)}\n\nThe JSON:\n${JSON.stringify(raw)}`)],
  });
  const slides = validSlides(stage, r.json);
  trail.push(ev(stage === 'revise' ? 'check' : 'write', 'check', `Fixed the slides’ layout (${first.error.issues.length} field${first.error.issues.length > 1 ? 's' : ''}) without changing the wording.`));
  return { slides, usage: r.usage };
}

async function write(b: Brief, l: Ledger): Promise<StageResult> {
  const trail: TrailEvent[] = [];
  const r = await callClaude({
    model: OPUS, system: P.WRITE_SYSTEM, schema: null, maxTokens: 16000, think: true, effort: 'medium', timeoutMs: 230_000,
    content: [textBlock(writeContext(b, l))],
  });
  if (r.stop === 'max_tokens') throw new StageFail('Thesis ran out of room writing the slides. Try this step again.');
  const { slides, usage } = await slidesOrRepair('write', r.json, trail);
  trail.unshift(ev('write', 'note', `Drafted six slides: “${slides.cover.headline.replace(/\[\^\d+\]/g, '')}”.`));
  return { output: { stage: 'write', slides }, trail, usage: usage ? addUsage(r.usage, usage) : r.usage };
}

/** A stand-in pitch, so the code checks can run on draft slides. */
function draftPitch(slides: SlidesShape, l: Ledger): Pitch {
  return {
    format: 'thesis.pitch/1', id: 'draft', createdAt: new Date().toISOString(), origin: 'engine',
    seller: { name: 'x', url: null }, target: { name: 'x' }, func: 'x', slides,
    sources: l.sources.map(s => ({ id: s.id, title: s.title || s.url, publisher: s.publisher || 'web', date: s.date, url: s.url, quote: null })),
    calcs: l.calcs.map(c => ({ id: c.id, label: c.label, formula: c.formula, inputs: [], result: c.result, code: null })),
    hypotheses: [], trail: [], flags: [], meta: { costUsd: null, seconds: null, searches: null, models: [] },
  };
}

function codeProblems(slides: SlidesShape, l: Ledger): string[] {
  const p = draftPitch(slides, l);
  return [...integrityProblems(p), ...numbersWithoutTrace(p, l).map(n => `${n.slide}: “${n.number}” is not in any fact, source quote or calculation`)];
}

async function check(b: Brief, l: Ledger, draft: unknown): Promise<StageResult> {
  const started = Date.now();
  const trail: TrailEvent[] = [];
  const slides = validSlides('check', draft);
  const r = await callClaude({
    model: SONNET, system: P.CHECK_SYSTEM, schema: P.CHECK_SCHEMA, maxTokens: 6000,
    content: [textBlock(`${writeContext(b, l)}\n\nThe pitch:\n${JSON.stringify(slides)}`)],
  });
  const out = needJson('check', z.object({ issues: z.array(z.object({ slide: z.string(), problem: z.string(), fix: z.string() })) }), r);
  const auto = codeProblems(slides, l);
  for (const i of out.issues) trail.push(ev('check', 'check', `${i.slide}: ${i.problem}`));
  for (const a of auto) trail.push(ev('check', 'check', `Automatic check — ${a}`));
  let usage = r.usage;
  if (!out.issues.length && !auto.length) {
    trail.push(ev('check', 'note', 'Every number traced to a fact or calculation; no voice problems found.'));
    return { output: { stage: 'check', slides, flags: [] }, trail, usage };
  }

  const problems = [...out.issues.map(i => `${i.slide}: ${i.problem} Fix: ${i.fix}`), ...auto].slice(0, 30);
  const rv = await callClaude({
    model: OPUS, system: P.REVISE_SYSTEM, schema: null, maxTokens: 14000, effort: 'low', timeoutMs: 170_000,
    content: [textBlock(`${writeContext(b, l)}\n\nThe pitch:\n${JSON.stringify(slides)}\n\nProblems to fix:\n${problems.map(p => `- ${p}`).join('\n')}`)],
  });
  usage = addUsage(usage, rv.usage);
  const revised = z.object({ slides: z.unknown(), unresolved: z.array(z.string()) }).safeParse(rv.json);
  if (!revised.success) {
    trail.push(ev('check', 'check', 'The revision didn’t come back; showing the draft with its problems flagged.'));
    return { output: { stage: 'check', slides, flags: problems.map(p => p.slice(0, 300)) }, trail, usage };
  }
  let final: SlidesShape;
  try {
    // Check + Revise + Repair must fit in Vercel's 300 s; skip the repair pass if time is short.
    const fixed = await slidesOrRepair('revise', revised.data.slides, trail, Date.now() - started < 150_000);
    final = fixed.slides;
    if (fixed.usage) usage = addUsage(usage, fixed.usage);
  } catch {
    trail.push(ev('check', 'check', 'The revision came back unusable; showing the draft with its problems flagged.'));
    return { output: { stage: 'check', slides, flags: problems.map(p => p.slice(0, 300)) }, trail, usage };
  }
  const left = codeProblems(final, l);
  const flags = [...revised.data.unresolved, ...left].map(f => f.slice(0, 300)).slice(0, 20);
  trail.push(ev('check', 'note', `Revised to fix ${problems.length} point${problems.length > 1 ? 's' : ''}; ${flags.length ? `${flags.length} still to check by hand.` : 'all cleared.'}`));
  return { output: { stage: 'check', slides: final, flags }, trail, usage };
}

export async function runStage(stage: Stage, b: Brief, l: Ledger, slides: unknown, upload?: Upload): Promise<StageResult> {
  switch (stage) {
    case 'brief': return brief(b, l);
    case 'files': return files(b, l, upload);
    case 'scout': return scout(b, l);
    case 'hypothesize': return hypothesize(b, l);
    case 'test': return test(b, l);
    case 'size': return size(b, l);
    case 'write': return write(b, l);
    case 'check': return check(b, l, slides);
  }
}
