'use client';

// The research trail: how the pitch was made, stage by stage. Hypotheses show as cards (kept in
// amber, dropped struck through with the reason), so the method is visible, not just the result.

import { STAGES, type Pitch, type Stage } from '@/lib/pitch';
import type { Detail } from './Slides';

export const STAGE_NAMES: Record<Stage, { name: string; what: string }> = {
  brief: { name: 'Brief', what: 'Read the seller’s products' },
  files: { name: 'Your files', what: 'Read the PDFs and charts you added' },
  scout: { name: 'Scout', what: 'Filings, earnings, news and the buyer' },
  hypothesize: { name: 'Hypothesize', what: 'Six candidate hypotheses' },
  test: { name: 'Test', what: 'Evidence for each; keep two' },
  size: { name: 'Size', what: 'The arithmetic, run in code' },
  write: { name: 'Write', what: 'Six slides in the house format' },
  check: { name: 'Check', what: 'Every number against its source' },
};

export function Trail({ pitch, open }: { pitch: Pitch; open: (d: Detail) => void }) {
  const kept = pitch.hypotheses.filter(h => h.verdict === 'kept');
  const dropped = pitch.hypotheses.filter(h => h.verdict === 'dropped');
  const byHand = pitch.origin === 'by-hand';
  const m = pitch.meta;
  const facts = [
    m.seconds != null ? `${Math.round(m.seconds / 60)} min` : null,
    m.searches != null ? `${m.searches} searches` : null,
    `${pitch.sources.length} sources`,
    `${pitch.calcs.length} calculations`,
    m.costUsd != null ? `$${m.costUsd.toFixed(2)}` : null,
  ].filter(Boolean);

  return (
    <aside className="trail" aria-label="Research trail">
      <h2>How this pitch was made</h2>
      <p className="intro">{facts.join(' · ')}</p>

      {pitch.hypotheses.length ? (
        <div className="t-stage">
          <h3>Hypotheses <small>{kept.length} kept{dropped.length ? `, ${dropped.length} dropped` : ''}</small></h3>
          {[...kept, ...dropped].map(h => (
            <div className={`hyp ${h.verdict}`} key={h.id}>
              <div className="h-t">{h.title}</div>
              <div className="h-v" style={{ color: h.verdict === 'kept' ? 'var(--amber-ink)' : 'var(--muted)' }}>
                {h.verdict === 'kept' ? 'Kept' : 'Dropped'} · {h.confidence} confidence
              </div>
              <div>{h.reason}</div>
            </div>
          ))}
        </div>
      ) : null}

      {pitch.calcs.length ? (
        <div className="t-stage">
          <h3>Calculations <small>tap to check inputs</small></h3>
          {pitch.calcs.map(c => (
            <button type="button" className="calc" key={c.id} style={{ display: 'block', textAlign: 'left', width: '100%' }} onClick={() => open({ kind: 'ref', id: c.id })}>
              <div className="caps" style={{ fontSize: 10.5 }}>{c.id} · {c.label}</div>
              <div className="f">{c.formula}</div>
            </button>
          ))}
        </div>
      ) : null}

      {STAGES.map(stage => {
        const events = pitch.trail.filter(e => e.stage === stage);
        if (!events.length) return null;
        return (
          <div className="t-stage" key={stage}>
            <h3>{byHand ? 'Note' : STAGE_NAMES[stage].name} {byHand ? null : <small>{STAGE_NAMES[stage].what}</small>}</h3>
            {events.map((e, i) => (
              <div className={`t-ev ${e.kind}`} key={i}>
                {e.kind === 'search' ? <span className="muted">Searched: </span> : null}
                {e.url ? <a href={e.url} target="_blank" rel="noopener noreferrer">{e.text}</a> : e.text}
              </div>
            ))}
          </div>
        );
      })}

      {pitch.flags.length ? (
        <div className="t-stage">
          <h3>Still to check</h3>
          {pitch.flags.map((f, i) => <div className="t-ev check" key={i}>{f}</div>)}
        </div>
      ) : null}
    </aside>
  );
}
