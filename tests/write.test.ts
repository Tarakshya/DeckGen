import { beforeEach, describe, expect, it, vi } from 'vitest';
import cvs from '@/samples/cvs-original.json';
import { emptyLedger, type Brief } from '@/lib/run-types';

const calls: { system: string; schema: unknown }[] = [];
let answers: unknown[] = [];
vi.mock('@/lib/engine/claude', async orig => ({
  ...(await orig<typeof import('@/lib/engine/claude')>()),
  callClaude: vi.fn(async (o: { system: string; schema: unknown }) => {
    calls.push({ system: o.system, schema: o.schema });
    return { json: answers.shift(), usage: { costUsd: 0.1, seconds: 1, searches: 0, model: 'm' }, searches: [], seen: new Map(), fetched: new Map(), stop: 'end_turn' };
  }),
}));

const { runStage } = await import('@/lib/engine/stages');
const brief: Brief = { target: 'CVS Health', func: 'Compensation', seller: 'Lyzr', sellerUrl: null, sellerNotes: 'x', buyer: null, preparedBy: 'T', month: 'Nov 2026' };

describe('Write', () => {
  beforeEach(() => { calls.length = 0; answers = []; });

  it('asks for the slides as text, not a structured schema (too large for the API)', async () => {
    answers = [structuredClone(cvs.slides)];
    const r = await runStage('write', brief, emptyLedger(), null);
    expect(calls).toHaveLength(1);
    expect(calls[0].schema).toBeNull();
    expect(calls[0].system).toContain('exactly this shape');
    expect(r.output.stage).toBe('write');
  });

  it('repairs a slip in shape once, keeping the wording', async () => {
    const broken = structuredClone(cvs.slides) as Record<string, any>;
    broken.today.tiles.push({ value: '1', label: 'extra' }); // five tiles
    answers = [broken, structuredClone(cvs.slides)];
    const r = await runStage('write', brief, emptyLedger(), null);
    expect(calls).toHaveLength(2);
    expect(calls[1].system).toContain('fix the SHAPE');
    expect(r.trail.some(e => e.text.includes('without changing the wording'))).toBe(true);
    expect(r.usage.costUsd).toBeCloseTo(0.2);
  });

  it('fails clearly when even the repair is unusable', async () => {
    answers = [{ nope: true }, { still: 'no' }];
    await expect(runStage('write', brief, emptyLedger(), null)).rejects.toThrow(/wrong shape/);
  });
});
