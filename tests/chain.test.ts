import { describe, expect, it } from 'vitest';
import { letterOf, pickChain } from '@/lib/engine/stages';
import { testSchema } from '@/lib/engine/prompts';

const ids = ['A', 'B', 'C', 'D', 'E', 'F'];

describe('reading the chosen hypotheses', () => {
  it('accepts the ways a letter gets written', () => {
    for (const raw of ['C', 'c', ' C ', 'C.', 'C:', 'Candidate C', 'candidate c', 'Hypothesis C', '(C)', 'C: Overwork drives exits'])
      expect(letterOf(raw, ids)).toBe('C');
  });
  it('refuses letters that are not candidates, and words that only start with a letter', () => {
    expect(letterOf('G', ids)).toBeNull();
    expect(letterOf('Overwork drives exits', ids)).toBeNull();
    expect(letterOf('', ids)).toBeNull();
  });
  it('uses the chain when it is clean', () => {
    expect(pickChain(ids, { h1: 'C', h2: 'E' }, [])).toEqual({ h1: 'C', h2: 'E', repaired: false });
  });
  it('repairs a loosely written chain', () => {
    expect(pickChain(ids, { h1: 'Candidate B', h2: 'd' }, [])).toEqual({ h1: 'B', h2: 'D', repaired: true });
  });
  it('falls back to the two kept verdicts', () => {
    const v = ['A', 'B', 'C', 'D', 'E', 'F'].map(id => ({ id, verdict: id === 'B' || id === 'F' ? 'kept' : 'dropped' }));
    expect(pickChain(ids, { h1: '', h2: 'B' }, v)).toEqual({ h1: 'B', h2: 'F', repaired: true });
  });
  it('gives up when it truly cannot tell', () => {
    const v = ids.map(id => ({ id, verdict: 'kept' }));
    expect(pickChain(ids, { h1: 'A', h2: 'A' }, v)).toBeNull();
  });
  it('limits the answer to the candidates’ letters', () => {
    const s = testSchema(['A', 'B', 'C']) as { properties: { chain: { properties: { h1: { enum: string[] } } } } };
    expect(s.properties.chain.properties.h1.enum).toEqual(['A', 'B', 'C']);
  });
});
