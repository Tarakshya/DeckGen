// Browser side of a live run: calls /api/stage for each stage in order, folds each result into the
// ledger (numbering sources S1, S2… and facts F1, F2…), saves the run on the device after every
// stage, and at the end assembles the finished Pitch. A failed stage can be retried on its own.

import { Pitch, STAGES, type Pitch as PitchT, type Stage } from './pitch';
import { emptyLedger, type Brief, type Found, type Ledger, type RunState, type StageError, type StageOutput, type StageResponse, type Upload, type Usage } from './run-types';

export function newRun(brief: Brief, uploads: Upload[] = []): RunState {
  const stages = Object.fromEntries(STAGES.map(s => [s, { status: 'pending', error: null, usage: null, trail: [] }])) as unknown as RunState['stages'];
  return {
    id: `run-${Date.now().toString(36)}`, startedAt: new Date().toISOString(), brief, ledger: emptyLedger(), slides: null, flags: [], stages, pitchId: null,
    uploads, uploadNames: uploads.map(u => u.name), uploadsDone: 0,
  };
}

/** Runs saved before a stage was added lack it; fill in what's missing so they can still resume. */
export function upgradeRun(r: RunState): RunState {
  const stages = { ...r.stages };
  for (const s of STAGES) if (!stages[s]) stages[s] = { status: 'done', error: null, usage: null, trail: [] };
  return { ...r, stages, uploads: r.uploads ?? [], uploadNames: r.uploadNames ?? [], uploadsDone: r.uploadsDone ?? 0 };
}

export const spent = (r: RunState) => STAGES.reduce((t, s) => t + (r.stages[s].usage?.costUsd ?? 0), 0);
export const nextStage = (r: RunState): Stage | null => STAGES.find(s => r.stages[s].status !== 'done') ?? null;

const publisherOf = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, '') || 'Your file'; } catch { return 'web'; } };

/** Add newly found sources and facts to the ledger, giving each a stable number. */
export function mergeFound(l: Ledger, f: Found): Ledger {
  const sources = [...l.sources];
  const idFor = (url: string, meta?: Found['sources'][number]) => {
    const have = sources.find(s => s.url === url);
    if (have) return have.id;
    const id = `S${sources.length + 1}`;
    sources.push({ id, url, title: (meta?.title || url).slice(0, 240), publisher: (meta?.publisher || publisherOf(url)).slice(0, 120), date: meta?.date ?? null });
    return id;
  };
  for (const s of f.sources) idFor(s.url, s);
  const facts = [...l.facts];
  for (const x of f.facts) {
    if (facts.some(y => y.text === x.text)) continue;
    facts.push({ id: `F${facts.length + 1}`, text: x.text.slice(0, 700), source: idFor(x.url), quote: x.quote?.slice(0, 600) ?? null, verified: x.verified });
  }
  return { ...l, sources: sources.slice(0, 60), facts: facts.slice(0, 120) };
}

/** Fold one stage's output into the run. */
export function apply(r: RunState, out: StageOutput): RunState {
  let l = r.ledger;
  let slides = r.slides;
  let flags = r.flags;
  switch (out.stage) {
    case 'brief': l = mergeFound({ ...l, seller: out.seller }, out.found); break;
    case 'files': l = mergeFound(l, out.found); break;
    case 'scout': {
      l = mergeFound({ ...l, func: out.func }, out.found);
      const src = out.buyer.url ? l.sources.find(s => s.url === out.buyer.url)?.id ?? null : null;
      l = { ...l, buyer: { name: out.buyer.name, title: out.buyer.title, source: src } };
      break;
    }
    case 'hypothesize': l = { ...l, candidates: out.candidates, verdicts: [], chain: null }; break;
    case 'test': l = mergeFound({ ...l, verdicts: out.verdicts, chain: out.chain }, out.found); break;
    case 'size': l = { ...l, calcs: out.calcs }; break;
    case 'write': slides = out.slides; break;
    case 'check': slides = out.slides; flags = out.flags; break;
  }
  return { ...r, ledger: l, slides, flags };
}

async function post(r: RunState, stage: Stage, passcode: string, upload?: Upload, signal?: AbortSignal): Promise<StageResponse | StageError> {
  let res: Response;
  try {
    res = await fetch('/api/stage', {
      method: 'POST', headers: { 'content-type': 'application/json' }, signal,
      body: JSON.stringify({ passcode, stage, brief: r.brief, ledger: r.ledger, slides: r.slides ?? undefined, upload, spentUsd: spent(r) }),
    });
  } catch {
    return { ok: false, message: 'No connection. Check your internet and try this step again.', retry: true };
  }
  try { return await res.json(); } catch {
    return {
      ok: false, retry: true,
      message: res.status === 413 ? 'That file is too big to send. Use one under 3 MB.' : res.status === 504 ? 'This step took too long. Try it again.' : 'This step didn’t work. Try it again.',
    };
  }
}

const sumUsage = (a: Usage | null, b: Usage): Usage =>
  a ? { costUsd: a.costUsd + b.costUsd, seconds: a.seconds + b.seconds, searches: a.searches + b.searches, model: a.model } : b;

/** Run one stage on the server. Returns the updated run (stage marked done or failed). */
export async function runOne(r: RunState, stage: Stage, passcode: string, signal?: AbortSignal): Promise<RunState> {
  if (stage === 'files') return runFiles(r, passcode, signal);
  const data = await post(r, stage, passcode, undefined, signal);
  if (!data.ok) return mark(r, stage, data.message);
  const next = apply(r, data.output);
  return { ...next, stages: { ...next.stages, [stage]: { status: 'done', error: null, usage: data.usage, trail: data.trail } } };
}

/**
 * The "files" stage: one server call per uploaded file, so each request stays small. Progress is
 * kept after every file, so a retry carries on from the file that failed. Once a file is read its
 * data is dropped from the run; only its facts stay.
 */
async function runFiles(r: RunState, passcode: string, signal?: AbortSignal): Promise<RunState> {
  let cur = r;
  while (cur.uploads.length) {
    const up = cur.uploads[0];
    const data = await post(cur, 'files', passcode, up, signal);
    if (!data.ok) return mark(cur, 'files', `“${up.name}”: ${data.message}`);
    const next = apply(cur, data.output);
    const st = next.stages.files;
    cur = {
      ...next, uploads: next.uploads.slice(1), uploadsDone: next.uploadsDone + 1,
      stages: { ...next.stages, files: { ...st, usage: sumUsage(st.usage, data.usage), trail: [...st.trail, ...data.trail] } },
    };
  }
  const st = cur.stages.files;
  return { ...cur, stages: { ...cur.stages, files: { ...st, status: 'done', error: null } } };
}

function mark(r: RunState, stage: Stage, error: string): RunState {
  return { ...r, stages: { ...r.stages, [stage]: { ...r.stages[stage], status: 'failed', error } } };
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24);

/** Turn a finished run into a Pitch. Throws if the result doesn't pass the schema. */
export function assemble(r: RunState): PitchT {
  const l = r.ledger;
  const usage = STAGES.map(s => r.stages[s].usage).filter(Boolean);
  const keptIds = l.chain ? [l.chain.h1, l.chain.h2] : [];
  const hypotheses = l.candidates.map(c => {
    const v = l.verdicts.find(x => x.id === c.id);
    return {
      id: l.chain?.h1 === c.id ? 'H1' : l.chain?.h2 === c.id ? 'H2' : c.id,
      title: c.title, mechanism: c.mechanism,
      verdict: keptIds.includes(c.id) ? 'kept' as const : 'dropped' as const,
      reason: v?.reason ?? 'Not tested.', confidence: v?.confidence ?? 'low' as const,
    };
  });
  const factById = new Map(l.facts.map(f => [f.id, f]));
  const candidate = {
    format: 'thesis.pitch/1',
    id: `${slug(r.brief.seller)}-${slug(r.brief.target)}-${r.id.slice(4)}`,
    createdAt: new Date().toISOString(),
    origin: 'engine',
    seller: { name: r.brief.seller, url: r.brief.sellerUrl },
    target: { name: r.brief.target },
    func: l.func ?? r.brief.func ?? 'Strategy',
    slides: r.slides,
    sources: l.sources.map(s => ({
      id: s.id, title: s.title || s.url, publisher: s.publisher || publisherOf(s.url), date: s.date, url: s.url,
      // The sentence a figure came from: the first quote we hold for this source.
      quote: l.facts.find(f => f.source === s.id && f.quote)?.quote ?? null,
    })),
    calcs: l.calcs.map(c => ({
      id: c.id, label: c.label, formula: c.formula, result: c.result,
      inputs: c.inputs.map(i => ({ name: i.name, value: i.display, source: i.source && /^F\d+$/.test(i.source) ? factById.get(i.source)?.source ?? null : i.source })),
      code: `${c.expr}\n\nwhere ${c.inputs.map(i => `${i.key} = ${i.value}`).join(', ')}\n→ ${c.value}`,
    })),
    hypotheses,
    trail: STAGES.flatMap(s => r.stages[s].trail).slice(0, 400),
    flags: r.flags,
    meta: {
      costUsd: Math.round(usage.reduce((t, u) => t + u!.costUsd, 0) * 100) / 100,
      seconds: Math.round(usage.reduce((t, u) => t + u!.seconds, 0)),
      searches: usage.reduce((t, u) => t + u!.searches, 0),
      models: [...new Set(usage.flatMap(u => u!.model.split('+')))],
    },
  };
  return Pitch.parse(candidate);
}
