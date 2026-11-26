import { describe, expect, it } from 'vitest';
import { SAMPLES } from '@/lib/samples';
import { integrityProblems, splitFootnotes, splitRefs, plain, Pitch } from '@/lib/pitch';

describe('samples', () => {
  it('every sample passes the schema', () => {
    expect(SAMPLES.length).toBeGreaterThan(0);
    for (const s of SAMPLES) expect(() => Pitch.parse(s)).not.toThrow();
  });
  it('every footnote marker has a footnote, and every [S#]/[C#] exists', () => {
    for (const s of SAMPLES) expect(integrityProblems(s)).toEqual([]);
  });
  it('sample ids are unique', () => {
    expect(new Set(SAMPLES.map(s => s.id)).size).toBe(SAMPLES.length);
  });
});

describe('text helpers', () => {
  it('splits footnote markers', () => {
    expect(splitFootnotes('300,000+[^1] colleagues[^12]')).toEqual(['300,000+', 1, ' colleagues', 12]);
    expect(plain('A[^1] b[^2]')).toBe('A b');
  });
  it('splits single and grouped references', () => {
    const r = splitRefs('See [S1, C2] and [S10].');
    expect(r.filter(x => x.ref).map(x => x.ref)).toEqual(['S1', 'C2', 'S10']);
    expect(r.map(x => x.text).join('')).toBe('See [S1, C2] and [S10].');
  });
  it('flags a missing footnote and a missing source', () => {
    const p = structuredClone(SAMPLES[0]);
    p.slides.h1.headline += '[^9]';
    p.slides.h1.footnotes[0].text += ' [S99]';
    const probs = integrityProblems(p);
    expect(probs.some(x => x.includes('[^9]'))).toBe(true);
    expect(probs.some(x => x.includes('S99'))).toBe(true);
  });
});

describe('PowerPoint footnotes', async () => {
  const { fitsOnSlide, noteLines } = await import('@/lib/pptx');
  it('keeps the CVS pitch footnotes on their slides', () => {
    const s = SAMPLES[0].slides;
    for (const slide of [s.cover, s.today, s.h1, s.h2, s.solution]) expect(fitsOnSlide(slide.footnotes)).toBe(true);
  });
  it('moves footnotes that would overflow', () => {
    const long = Array.from({ length: 5 }, (_, i) => ({ n: i + 1, text: 'x'.repeat(500) }));
    expect(noteLines(long)).toBeGreaterThan(8);
    expect(fitsOnSlide(long)).toBe(false);
  });
});
