'use client';

// The sheet that answers "where did this number come from?": a footnote, with every source and
// calculation it cites laid out underneath, or a single source or calculation.

import { useEffect, useRef } from 'react';
import { isUpload, splitRefs, uploadName, type Pitch, type SlideKey } from '@/lib/pitch';
import { Refs, type Detail } from './Slides';

function slideNotes(p: Pitch, k: SlideKey) {
  return k === 'sources' ? [] : p.slides[k].footnotes;
}

function SourceBlock({ p, id }: { p: Pitch; id: string }) {
  const s = p.sources.find(x => x.id === id);
  if (!s) return <div className="block">{id} is not in this pitch’s sources.</div>;
  return (
    <div className="block">
      <div className="caps">Source {s.id}</div>
      <div style={{ fontWeight: 500, color: 'var(--ink)', marginTop: 4 }}>{s.title}</div>
      <div className="muted" style={{ fontSize: 14 }}>{[s.publisher, s.date].filter(Boolean).join(' · ')}</div>
      {s.quote ? <blockquote>“{s.quote}”</blockquote> : null}
      {isUpload(s.url)
        ? <div className="muted" style={{ fontSize: 14, marginTop: 8 }}>A file provided with the brief: “{uploadName(s.url)}”. It isn’t stored online, so there’s no link.</div>
        : <a className="chip" href={s.url} target="_blank" rel="noopener noreferrer">Open the source ↗</a>}
    </div>
  );
}

function CalcBlock({ p, id, onRef }: { p: Pitch; id: string; onRef: (id: string) => void }) {
  const c = p.calcs.find(x => x.id === id);
  if (!c) return <div className="block">{id} is not in this pitch’s calculations.</div>;
  return (
    <div className="block">
      <div className="caps">Calculation {c.id}</div>
      <div style={{ fontWeight: 500, color: 'var(--ink)', marginTop: 4 }}>{c.label}</div>
      <div className="formula">{c.formula}</div>
      {c.inputs.length ? (
        <ul>
          {c.inputs.map((i, k) => (
            <li key={k}>
              {i.name}: <b>{i.value}</b>
              {i.source ? <> <button type="button" className="chip" onClick={() => onRef(i.source!)}>{i.source}</button></> : null}
            </li>
          ))}
        </ul>
      ) : null}
      {c.code ? <details style={{ marginTop: 8 }}><summary className="muted" style={{ fontSize: 13, cursor: 'pointer' }}>The code that ran it</summary><pre>{c.code}</pre></details> : null}
    </div>
  );
}

export function DetailSheet({ pitch, detail, onClose, onOpen }: { pitch: Pitch; detail: Detail; onClose: () => void; onOpen: (d: Detail) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    ref.current?.focus();
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose, detail]);

  const openRef = (id: string) => onOpen({ kind: 'ref', id });
  let title = '';
  let body: React.ReactNode = null;
  if (detail.kind === 'footnote') {
    const f = slideNotes(pitch, detail.slide).find(x => x.n === detail.n);
    title = `Footnote ${detail.n}`;
    const ids = f ? [...new Set(splitRefs(f.text).map(r => r.ref).filter((x): x is string => !!x))] : [];
    body = (
      <>
        <div className="block">{f ? <Refs text={f.text} onRef={openRef} /> : 'This footnote is missing.'}</div>
        {ids.map(id => (id.startsWith('S') ? <SourceBlock key={id} p={pitch} id={id} /> : <CalcBlock key={id} p={pitch} id={id} onRef={openRef} />))}
      </>
    );
  } else {
    title = detail.id.startsWith('S') ? 'Source' : 'Calculation';
    body = detail.id.startsWith('S') ? <SourceBlock p={pitch} id={detail.id} /> : <CalcBlock p={pitch} id={detail.id} onRef={openRef} />;
  }

  return (
    <div className="scrim" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={ref} onClick={e => e.stopPropagation()}>
        <div className="row">
          <h4>{title}</h4>
          <button type="button" className="close" onClick={onClose}>Close</button>
        </div>
        {body}
      </div>
    </div>
  );
}
