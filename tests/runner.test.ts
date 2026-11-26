import { afterEach, describe, expect, it, vi } from 'vitest';
import { mergeFound, newRun, runOne, upgradeRun } from '@/lib/runner';
import { emptyLedger, type Brief, type Upload } from '@/lib/run-types';
import { Source } from '@/lib/pitch';
import { uploadUrl } from '@/lib/engine/stages';

const brief: Brief = { target: 'CVS Health', func: 'Compensation', seller: 'Lyzr', sellerUrl: 'https://www.lyzr.ai', sellerNotes: null, buyer: null, preparedBy: 'Tarakshya Mehrish', month: 'November 2026' };
const file = (name: string): Upload => ({ name, mediaType: 'image/png', data: 'iVBORw0KGgo=' });

describe('ledger numbering', () => {
  it('numbers sources and facts once each, uploads included', () => {
    let l = mergeFound(emptyLedger(), {
      sources: [{ url: 'https://sec.gov/a', title: '10-K', publisher: 'SEC', date: null }],
      facts: [{ text: '300,000 colleagues', url: 'https://sec.gov/a', quote: null, verified: true }],
    });
    l = mergeFound(l, {
      sources: [{ url: 'upload:turnover.png', title: 'Chart: turnover by quarter', publisher: 'Provided by T', date: null }],
      facts: [{ text: 'Turnover about 18% in Q3 2025, read from the chart', url: 'upload:turnover.png', quote: null, verified: false },
        { text: '300,000 colleagues', url: 'https://sec.gov/a', quote: null, verified: true }],
    });
    expect(l.sources.map(s => s.id)).toEqual(['S1', 'S2']);
    expect(l.facts.map(f => `${f.id}:${f.source}`)).toEqual(['F1:S1', 'F2:S2']);
  });
});

describe('uploaded files as sources', () => {
  it('cites an upload by its name and passes the schema', () => {
    const url = uploadUrl('  Q3 turnover\nchart.png ');
    expect(url).toBe('upload:Q3 turnover chart.png');
    expect(Source.safeParse({ id: 'S2', title: 'Chart', publisher: 'Provided by T', date: null, url, quote: null }).success).toBe(true);
    expect(Source.safeParse({ id: 'S2', title: 'x', publisher: 'x', date: null, url: 'upload:', quote: null }).success).toBe(false);
    expect(Source.safeParse({ id: 'S2', title: 'x', publisher: 'x', date: null, url: 'javascript:alert(1)', quote: null }).success).toBe(false);
  });
});

describe('the files stage', () => {
  afterEach(() => vi.unstubAllGlobals());

  const ok = (name: string) => ({
    ok: true,
    output: { stage: 'files', found: { sources: [{ url: `upload:${name}`, title: name, publisher: 'Provided by T', date: null }], facts: [{ text: `fact from ${name}`, url: `upload:${name}`, quote: null, verified: false }] } },
    trail: [{ stage: 'files', kind: 'note', text: `read ${name}`, url: null }],
    usage: { costUsd: 0.02, seconds: 5, searches: 0, model: 'claude-sonnet-5-5' },
  });

  it('skips without calling the server when there are no files', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const r = await runOne(newRun(brief), 'files', 'code');
    expect(fetch).not.toHaveBeenCalled();
    expect(r.stages.files.status).toBe('done');
  });

  it('sends one file per call, keeps progress, and resumes after a failure', async () => {
    const sent: string[] = [];
    let fail = true;
    vi.stubGlobal('fetch', vi.fn(async (_u: string, init: { body: string }) => {
      const name = JSON.parse(init.body).upload.name as string;
      sent.push(name);
      if (name === 'b.png' && fail) { fail = false; return { status: 502, json: async () => ({ ok: false, message: 'Try again.', retry: true }) }; }
      return { status: 200, json: async () => ok(name) };
    }));
    let r = newRun(brief, [file('a.png'), file('b.png'), file('c.png')]);
    r = await runOne(r, 'files', 'code');
    expect(r.stages.files.status).toBe('failed');
    expect(r.stages.files.error).toContain('b.png');
    expect(r.uploadsDone).toBe(1);
    expect(r.uploads.map(u => u.name)).toEqual(['b.png', 'c.png']);
    r = await runOne(r, 'files', 'code');
    expect(r.stages.files.status).toBe('done');
    expect(sent).toEqual(['a.png', 'b.png', 'b.png', 'c.png']);
    expect(r.uploads).toEqual([]);
    expect(r.uploadNames).toEqual(['a.png', 'b.png', 'c.png']);
    expect(r.ledger.facts).toHaveLength(3);
    expect(r.stages.files.usage?.costUsd).toBeCloseTo(0.06);
  });

  it('fills in stages missing from runs saved before this step existed', () => {
    const old = newRun(brief) as unknown as Record<string, unknown>;
    const stages = { ...(old.stages as Record<string, unknown>) };
    delete stages.files;
    const r = upgradeRun({ ...old, stages, uploads: undefined } as never);
    expect(r.stages.files.status).toBe('done');
    expect(r.uploads).toEqual([]);
  });
});
