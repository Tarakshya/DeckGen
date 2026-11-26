'use client';

// The pitch as a PowerPoint file, built in the browser. Same six slides as the app, in T's house
// style: Garamond headlines and figures, one amber, footnotes as superscript numbers with the
// footnote text at the foot of each slide, speaker notes, and live links on the Sources slide.

import PptxGenJS from 'pptxgenjs';
import { isUpload, splitFootnotes, uploadName, type Footnote, type Pitch } from './pitch';

const AMBER = 'B45309';
const AMBER_INK = '8F4207';
const INK = '1D1B18';
const INK2 = '3A3631';
const MUTED = '6E675C';
const RULE = 'D2C9B8';
const TINT = 'F8EEE4';
const SERIF = 'Garamond';
const SANS = 'Calibri';

const W = 13.333;
const X = 0.75;
const CW = W - 2 * X; // content width

type Run = PptxGenJS.TextProps;
type Border = PptxGenJS.BorderProps;
const NONE: Border = { type: 'none' };
/** Only a bottom rule: [top, right, bottom, left]. */
const under = (pt: number, color: string): [Border, Border, Border, Border] => [NONE, NONE, { type: 'solid', pt, color }, NONE];

/** Text with [^n] markers → runs with superscript amber numbers. */
function rich(text: string, base: PptxGenJS.TextPropsOptions = {}): Run[] {
  return splitFootnotes(text).map(part =>
    typeof part === 'number'
      ? { text: String(part), options: { ...base, superscript: true, color: AMBER_INK, bold: false } }
      : { text: part, options: base },
  );
}

const br = (runs: Run[]): Run[] => {
  if (!runs.length) return runs;
  const last = runs[runs.length - 1];
  return [...runs.slice(0, -1), { ...last, options: { ...last.options, breakLine: true } }];
};

function frame(pptx: PptxGenJS, n: number, kicker: string, headline: string | null, notes: string) {
  const s = pptx.addSlide();
  s.background = { color: 'FFFDF8' };
  s.addShape('rect', { x: 0, y: 0, w: 0.09, h: 7.5, fill: { color: AMBER }, line: { color: AMBER } });
  s.addText(kicker.toUpperCase(), { x: X, y: 0.42, w: CW, h: 0.32, fontFace: SANS, fontSize: 11, color: AMBER_INK, charSpacing: 2, margin: 0 });
  if (headline) s.addText(rich(headline), { x: X, y: 0.78, w: CW, h: 1.05, fontFace: SERIF, fontSize: 30, bold: true, color: INK, valign: 'top', margin: 0, fit: 'shrink' });
  s.addText(String(n), { x: W - 0.9, y: 7.05, w: 0.5, h: 0.3, fontFace: SANS, fontSize: 9, color: MUTED, align: 'right', margin: 0 });
  s.addNotes(notes);
  return s;
}

// Footnotes sit in a band at the foot of the slide, under the body (which ends by FOOT_TOP).
// PowerPoint does not shrink text to fit until someone edits it, so the space is estimated: about
// 175 characters per line at 8 pt across the band, 0.155" per line. When a slide's notes need more
// than the band, they move to a Notes slide before Sources and the slide says where they went.
const FOOT_TOP = 6.02;
const FOOT_BOTTOM = 7.3;
const FOOT_W = CW - 0.6;
const LINE_IN = 0.155;
export const noteLines = (notes: Footnote[], charsPerLine = 175) =>
  notes.reduce((t, f) => t + Math.max(1, Math.ceil(`${f.n}. ${f.text}`.length / charsPerLine)), 0);
export const fitsOnSlide = (notes: Footnote[]) => noteLines(notes) * LINE_IN + 0.12 <= FOOT_BOTTOM - FOOT_TOP;

interface Moved { slide: number; title: string; notes: Footnote[] }

function footnotes(s: PptxGenJS.Slide, notes: Footnote[], slideNo: number, title: string, moved: Moved[]) {
  if (!notes.length) return;
  if (!fitsOnSlide(notes)) {
    moved.push({ slide: slideNo, title, notes });
    const y = FOOT_BOTTOM - 0.3;
    s.addShape('line', { x: X, y, w: FOOT_W, h: 0, line: { color: RULE, width: 0.75 } });
    s.addText('Footnotes for this slide are on the Notes slide at the end, before Sources.', { x: X, y: y + 0.05, w: FOOT_W, h: 0.24, fontFace: SANS, fontSize: 8, italic: true, color: MUTED, margin: 0 });
    return;
  }
  const y = FOOT_BOTTOM - noteLines(notes) * LINE_IN - 0.08;
  s.addShape('line', { x: X, y, w: FOOT_W, h: 0, line: { color: RULE, width: 0.75 } });
  s.addText(notes.map((f, i) => ({ text: `${f.n}. ${f.text}`, options: { breakLine: i < notes.length - 1 } })), {
    x: X, y: y + 0.05, w: FOOT_W, h: FOOT_BOTTOM - y - 0.02, fontFace: SANS, fontSize: 8, color: MUTED, valign: 'top', margin: 0, lineSpacingMultiple: 0.95,
  });
}

/** The Notes slide(s): every footnote that didn't fit on its own slide, grouped by slide. */
function notesSlides(pptx: PptxGenJS, moved: Moved[], firstNo: number): number {
  if (!moved.length) return 0;
  // Pack groups into pages of about 30 lines at 9.5 pt (≈200 characters a line across the slide).
  const pages: Moved[][] = [[]];
  let used = 0;
  for (const m of moved) {
    const need = noteLines(m.notes, 200) + 1.6;
    if (used + need > 30 && pages[pages.length - 1].length) { pages.push([]); used = 0; }
    pages[pages.length - 1].push(m);
    used += need;
  }
  pages.forEach((page, i) => {
    const s = frame(pptx, firstNo + i, 'Notes', pages.length > 1 ? `Footnotes, continued (${i + 1} of ${pages.length})` : 'Footnotes that didn’t fit on their slides', 'The full footnotes for slides where they would not fit. Every number on those slides is traced here.');
    const runs: Run[] = page.flatMap((m, gi) => [
      { text: `Slide ${m.slide} · ${m.title}`, options: { bold: true, color: INK, fontSize: 10.5, breakLine: true, paraSpaceBefore: gi ? 8 : 0 } },
      ...m.notes.map((f, k) => ({ text: `${f.n}. ${f.text}`, options: { color: INK2, breakLine: gi < page.length - 1 || k < m.notes.length - 1 } } as Run)),
    ]);
    s.addText(runs, { x: X, y: 1.95, w: CW, h: 5.2, fontFace: SANS, fontSize: 9.5, valign: 'top', margin: 0, paraSpaceAfter: 3 });
  });
  return pages.length;
}

function points(ps: { lead: string; text: string }[], size: number): Run[] {
  return ps.flatMap((p, i) => {
    const runs: Run[] = [{ text: `${p.lead} `, options: { bold: true, color: INK } }, ...rich(p.text, { color: INK2 })];
    return i < ps.length - 1 ? [...br(runs), { text: ' ', options: { fontSize: size * 0.5, breakLine: true } }] : runs;
  });
}

export async function buildPptx(p: Pitch): Promise<Blob> {
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.author = p.slides.cover.prepared.replace(/^Prepared by\s*/i, '').split('·')[0].trim();
  pptx.company = p.seller.name;
  pptx.title = `${p.seller.name} × ${p.target.name} · ${p.func}`;
  const { cover, today, h1, h2, solution } = p.slides;
  const moved: Moved[] = [];

  // 1. Cover
  {
    const s = frame(pptx, 1, cover.kicker, null, cover.note);
    s.addText(rich(cover.headline), { x: X, y: 1.7, w: CW * 0.85, h: 2.0, fontFace: SERIF, fontSize: 42, bold: true, color: INK, valign: 'bottom', margin: 0, fit: 'shrink' });
    s.addText(rich(cover.subhead), { x: X, y: 3.85, w: CW * 0.85, h: 0.6, fontFace: SANS, fontSize: 18, color: INK2, margin: 0 });
    s.addText([...br(rich(cover.buyer, { color: INK2 })), ...rich(cover.prepared, { color: MUTED })], { x: X, y: 5.0, w: CW, h: 0.8, fontFace: SANS, fontSize: 14, margin: 0, valign: 'top', paraSpaceAfter: 4 });
    footnotes(s, cover.footnotes, 1, 'Cover', moved);
  }

  // 2. Where they are today
  {
    const s = frame(pptx, 2, today.kicker, today.headline, today.note);
    const tw = (CW - 3 * 0.3) / 4;
    today.tiles.forEach((t, i) => {
      const x = X + i * (tw + 0.3);
      s.addShape('line', { x, y: 2.05, w: tw, h: 0, line: { color: AMBER, width: 2 } });
      s.addText(rich(t.value), { x, y: 2.15, w: tw, h: 0.75, fontFace: SERIF, fontSize: 38, bold: true, color: INK, margin: 0, valign: 'top', fit: 'shrink' });
      s.addText(rich(t.label), { x, y: 2.92, w: tw, h: 0.65, fontFace: SANS, fontSize: 12, color: MUTED, margin: 0, valign: 'top', fit: 'shrink' });
    });
    s.addText(rich(today.question), { x: X, y: 3.85, w: CW, h: 0.55, fontFace: SERIF, fontSize: 21, italic: true, color: INK, margin: 0 });
    const cw = (CW - 2 * 0.3) / 3;
    today.chain.forEach((c, i) => {
      const x = X + i * (cw + 0.3);
      s.addShape('roundRect', { x, y: 4.6, w: cw, h: 0.82, rectRadius: 0.08, fill: { color: i ? TINT : 'FFFDF8' }, line: { color: i ? 'D9A77E' : RULE, width: 1 } });
      s.addText([{ text: `${i ? '→ ' : ''}${c.label}`, options: { breakLine: true, color: INK, fontSize: 13 } }, { text: c.sub, options: { color: MUTED, fontSize: 11 } }],
        { x: x + 0.15, y: 4.62, w: cw - 0.3, h: 0.78, fontFace: SANS, margin: 0, valign: 'middle' });
    });
    footnotes(s, today.footnotes, 2, 'Where they are today', moved);
  }

  // 3. Hypothesis 1
  {
    const s = frame(pptx, 3, h1.kicker, h1.headline, h1.note);
    s.addText(points(h1.points, 13), { x: X, y: 2.0, w: 7.1, h: 3.9, fontFace: SANS, fontSize: 13, valign: 'top', margin: 0, fit: 'shrink' });
    const bx = X + 7.5;
    const bw = CW - 7.5;
    s.addShape('roundRect', { x: bx, y: 2.0, w: bw, h: 2.6, rectRadius: 0.1, fill: { color: TINT }, line: { color: 'D9A77E', width: 1 } });
    s.addText([
      { text: `TEST WITH ${p.target.name.toUpperCase()} DATA`, options: { fontSize: 10, color: AMBER_INK, charSpacing: 1.5, breakLine: true } },
      ...h1.test.data.map(d => ({ text: d, options: { bullet: { indent: 12 }, color: INK2, breakLine: true } } as Run)),
      ...br(rich(h1.test.question, { bold: true, color: INK })),
      ...rich(h1.test.kill, { italic: true, color: INK }),
    ], { x: bx + 0.2, y: 2.1, w: bw - 0.4, h: 2.4, fontFace: SANS, fontSize: 12.5, valign: 'top', margin: 0, paraSpaceAfter: 5, fit: 'shrink' });
    footnotes(s, h1.footnotes, 3, 'Hypothesis 1', moved);
  }

  // 4. Hypothesis 2
  {
    const s = frame(pptx, 4, h2.kicker, h2.headline, h2.note);
    s.addText(points(h2.points, 12.5), { x: X, y: 2.0, w: 6.6, h: 3.9, fontFace: SANS, fontSize: 12.5, valign: 'top', margin: 0, fit: 'shrink' });
    const rx = X + 7.0;
    const rw = CW - 7.0;
    s.addText(rich(h2.scenario.caption, { color: INK }), { x: rx, y: 2.0, w: rw, h: 0.4, fontFace: SANS, fontSize: 12.5, margin: 0 });
    const head = h2.scenario.columns.map(c => ({ text: c.toUpperCase(), options: { bold: false, color: MUTED, fontSize: 9.5, align: 'center' as const, border: under(1, INK) } }));
    const body = h2.scenario.rows.map(r => r.map((c, j) => ({
      text: rich(c), options: { align: 'center' as const, fontFace: j === r.length - 1 ? SERIF : SANS, fontSize: j === r.length - 1 ? 16 : 12.5, bold: j === r.length - 1, color: INK, border: under(0.75, RULE) },
    })));
    s.addTable([head, ...body], { x: rx, y: 2.45, w: rw, colW: [rw / 3, rw / 3, rw / 3], rowH: 0.36, fontFace: SANS, margin: 0.04 });
    const ty = 2.45 + 0.36 * (body.length + 1) + 0.12;
    s.addText(rich(h2.scenario.caveat), { x: rx, y: ty, w: rw, h: 0.55, fontFace: SANS, fontSize: 11, italic: true, color: MUTED, margin: 0, valign: 'top', fit: 'shrink' });
    s.addShape('roundRect', { x: rx, y: ty + 0.65, w: rw, h: 0.95, rectRadius: 0.1, fill: { color: TINT }, line: { color: 'D9A77E', width: 1 } });
    s.addText(rich(h2.test, { color: INK2 }), { x: rx + 0.18, y: ty + 0.7, w: rw - 0.36, h: 0.85, fontFace: SANS, fontSize: 11.5, margin: 0, valign: 'middle', fit: 'shrink' });
    footnotes(s, h2.footnotes, 4, 'Hypothesis 2', moved);
  }

  // 5. Solution
  {
    const s = frame(pptx, 5, solution.kicker, solution.headline, solution.note);
    const sw = (CW - 2 * 0.3) / 3;
    solution.steps.forEach((st, i) => {
      const x = X + i * (sw + 0.3);
      s.addShape('roundRect', { x, y: 2.0, w: sw, h: 1.25, rectRadius: 0.1, fill: { color: 'FFFDF8' }, line: { color: RULE, width: 1 } });
      s.addText([{ text: `${i + 1}. `, options: { color: AMBER_INK, fontFace: SERIF, fontSize: 19, bold: true } }, { text: st.name, options: { fontFace: SERIF, fontSize: 19, bold: true, color: INK, breakLine: true } }, ...rich(st.text, { fontSize: 11.5, color: INK2 })],
        { x: x + 0.15, y: 2.05, w: sw - 0.3, h: 1.15, fontFace: SANS, margin: 0, valign: 'top', fit: 'shrink' });
    });
    s.addText(points(solution.points, 12.5), { x: X, y: 3.5, w: CW, h: 2.5, fontFace: SANS, fontSize: 12.5, valign: 'top', margin: 0, fit: 'shrink' });
    footnotes(s, solution.footnotes, 5, 'The solution', moved);
  }

  // 6. Notes, only when some slide's footnotes didn't fit; then Sources
  const extra = notesSlides(pptx, moved, 6);
  {
    const s = frame(pptx, 6 + extra, 'Sources', p.slides.sourcesLine, p.slides.sourcesNote);
    const half = Math.ceil(p.sources.length / 2);
    [p.sources.slice(0, half), p.sources.slice(half)].forEach((col, ci) => {
      if (!col.length) return;
      const runs: Run[] = col.flatMap((src, i) => [
        { text: `${src.id}. `, options: { bold: true, color: INK } },
        { text: `${src.title}${src.publisher ? ` · ${src.publisher}` : ''}${src.date ? ` · ${src.date}` : ''}`, options: { color: INK2, breakLine: true } },
        isUpload(src.url)
          ? { text: `File provided: ${uploadName(src.url)}`, options: { color: MUTED, fontSize: 8, breakLine: i < col.length - 1 } }
          : { text: src.url.replace(/^https?:\/\/(www\.)?/, ''), options: { color: AMBER_INK, fontSize: 8, hyperlink: { url: src.url }, breakLine: i < col.length - 1 } },
      ]);
      s.addText(runs, { x: X + ci * (CW / 2 + 0.15), y: 1.95, w: CW / 2 - 0.15, h: 5.0, fontFace: SANS, fontSize: 9.5, valign: 'top', margin: 0, paraSpaceAfter: 4, fit: 'shrink' });
    });
  }

  return (await pptx.write({ outputType: 'blob' })) as Blob;
}
