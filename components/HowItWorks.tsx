'use client';

// The small "How it works" link under the title on the home screen, and the sheet it opens.
// Same pattern as Passage: the explanation is one tap away instead of filling the page.

import { useEffect, useRef, useState } from 'react';

const STEPS = [
  { name: 'Scout.', text: 'Filings, latest earnings, recent news and the executive who owns the problem, plus any PDFs or charts you add. Each fact is kept with the page it came from.' },
  { name: 'Hypothesize and test.', text: 'Six candidate hypotheses, each with what would prove it and what would kill it. Four are dropped, with reasons; the two that hold form a chain.' },
  { name: 'Size.', text: 'The cost of the problem, calculated in code so every figure can be re-run, then shown as a scenario, not a forecast.' },
  { name: 'Write and check.', text: 'Six slides in a consultant’s format. A last pass checks every number against its source before you see it.' },
  { name: 'Check any number.', text: 'Tap an amber footnote on a slide to see its source or calculation. Download the pitch as PowerPoint.' },
];

export function HowItWorks() {
  const [open, setOpen] = useState(false);
  const sheet = useRef<HTMLDivElement>(null);
  const link = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', onKey);
    sheet.current?.focus();
    const was = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = was;
      link.current?.focus();
    };
  }, [open]);

  return (
    <>
      <button ref={link} type="button" className="how-link" onClick={() => setOpen(true)} aria-haspopup="dialog">
        <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><circle cx="10" cy="10" r="8.25" fill="none" stroke="currentColor" strokeWidth="1.5" /><path d="M10 9v5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /><circle cx="10" cy="6.2" r="1" fill="currentColor" /></svg>
        How it works
      </button>
      {open ? (
        <div className="scrim" onClick={() => setOpen(false)}>
          <div className="sheet how-sheet" role="dialog" aria-modal="true" aria-label="How it works" tabIndex={-1} ref={sheet} onClick={e => e.stopPropagation()}>
            <div className="row">
              <h4>How it works</h4>
              <button type="button" className="close" onClick={() => setOpen(false)}>Close</button>
            </div>
            <p className="how-lead"><b>Thesis does the research.</b> It reads a company’s filings, results and news, tests its own ideas against the evidence, and writes the pitch. Every number keeps its source.</p>
            <ol className="tips">
              {STEPS.map(s => <li key={s.name}><b>{s.name}</b> {s.text}</li>)}
            </ol>
            <p className="sheet-tip">Open a sample pitch and tap <b>Trail</b> to see the sources it opened and the ideas it dropped.</p>
          </div>
        </div>
      ) : null}
    </>
  );
}
