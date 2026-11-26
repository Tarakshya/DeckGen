import { describe, expect, it } from 'vitest';
import { numbersIn, numbersWithoutTrace } from '@/lib/trace';
import { SAMPLES } from '@/lib/samples';
import { emptyLedger, type Ledger } from '@/lib/run-types';

describe('numbersIn', () => {
  it('reads currency, percent and scale', () => {
    const n = numbersIn('$10.6B cash, +7.0% scripts, 300,000+ people, ₹4.2 crore');
    expect(n.map(x => x.value)).toEqual([10.6e9, 7, 300000, 4.2e7]);
    expect(n[1].pct).toBe(true);
  });
});

describe('numbersWithoutTrace', () => {
  const cvs = SAMPLES.find(s => s.id === 'lyzr-cvs-compensation-original')!;
  // A ledger holding the CVS facts and calculations as the engine would have them.
  const ledger: Ledger = {
    ...emptyLedger(),
    facts: [
      '300,000+ colleagues, about 73% full-time', 'Same-store prescription volume +7.0% in Q2 2026', '243 stores closed in 2025, 87 opened',
      'Net cash provided by operating activities $10,639M in 2025', 'Union pharmacy staff at six stores voted 90–100% to authorize a strike',
      'Nearly 80% of chain pharmacists call the technician shortage severe', 'About 90,000 pharmacy staff', 'Replacement costs about 20% of annual pay for jobs under $50,000; 21% across all jobs',
      'Median technician pay $39,240', 'Median pharmacist pay $132,940', 'Under 1% of ~90,000 pharmacy staff are in the union',
    ].map((text, i) => ({ id: `F${i + 1}`, text, source: 'S1', quote: null, verified: false })),
    calcs: cvs.calcs.map(c => ({ id: c.id, label: c.label, formula: c.formula, expr: 'x', inputs: [], value: 0, result: c.result }))
      .concat([{ id: 'C5', label: 'rows', formula: '90,000 × 1% = 900; × 2% = 1,800; × 3% = 2,700; $14.1M; $21.2M', expr: 'x', inputs: [], value: 0, result: '' }]),
  };
  it('finds every CVS number in the facts and calculations', () => {
    expect(numbersWithoutTrace(cvs, ledger)).toEqual([]);
  });
  it('catches a number that came from nowhere', () => {
    const p = structuredClone(cvs);
    p.slides.today.tiles[0].value = '412,000+[^1]';
    expect(numbersWithoutTrace(p, ledger)).toEqual([{ slide: 'today', number: '412,000' }]);
  });
});
