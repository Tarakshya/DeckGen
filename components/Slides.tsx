'use client';

// The six slides, drawn in HTML from a Pitch. Footnote numbers and [S3]/[C2] references are buttons
// that open the detail sheet, so a reader can check any figure in one tap.

import { createContext, useContext, type ReactNode } from 'react';
import { isUpload, splitFootnotes, splitRefs, uploadName, type Footnote, type Pitch, type SlideKey } from '@/lib/pitch';

export type Detail =
  | { kind: 'footnote'; slide: SlideKey; n: number }
  | { kind: 'ref'; id: string };

const OpenCtx = createContext<{ slide: SlideKey; open: (d: Detail) => void }>({ slide: 'cover', open: () => {} });

/** Text with [^n] footnote markers turned into superscript buttons. */
export function Rich({ text }: { text: string }) {
  const { slide, open } = useContext(OpenCtx);
  return (
    <>
      {splitFootnotes(text).map((part, i) =>
        typeof part === 'number' ? (
          <sup className="fn" key={i}>
            <button type="button" aria-label={`Footnote ${part}`} onClick={() => open({ kind: 'footnote', slide, n: part })}>{part}</button>
          </sup>
        ) : (
          <span key={i}>{part}</span>
        ),
      )}
    </>
  );
}

/** Footnote text with [S3] and [C2] turned into buttons. */
export function Refs({ text, onRef }: { text: string; onRef: (id: string) => void }) {
  return (
    <>
      {splitRefs(text).map((r, i) =>
        r.ref ? (
          <button type="button" className="ref" key={i} onClick={() => onRef(r.ref!)}>{r.text}</button>
        ) : (
          <span key={i}>{r.text}</span>
        ),
      )}
    </>
  );
}

function Foot({ notes }: { notes: Footnote[] }) {
  const { open } = useContext(OpenCtx);
  if (!notes.length) return null;
  return (
    <div className="s-foot">
      {notes.map(f => (
        <div key={f.n}>{f.n}. <Refs text={f.text} onRef={id => open({ kind: 'ref', id })} /></div>
      ))}
    </div>
  );
}

function Frame({ k, n, className, children }: { k: SlideKey; n: number; className?: string; children: ReactNode }) {
  return (
    <section className="slide-box" id={`slide-${k}`} aria-label={`Slide ${n}`}>
      <div className={`slide ${className ?? ''}`}>
        {children}
        <span className="s-num">{n}</span>
      </div>
    </section>
  );
}

const P = ({ lead, text }: { lead: string; text: string }) => (
  <p><b>{lead}</b> <Rich text={text} /></p>
);

export function Slides({ pitch, open }: { pitch: Pitch; open: (d: Detail) => void }) {
  const { cover, today, h1, h2, solution } = pitch.slides;
  const ctx = (slide: SlideKey) => ({ slide, open });
  return (
    <div className="deck">
      <OpenCtx.Provider value={ctx('cover')}>
        <Frame k="cover" n={1} className="s-cover">
          <div className="s-kicker">{cover.kicker}</div>
          <div>
            <h2 className="s-head"><Rich text={cover.headline} /></h2>
            <p className="s-sub" style={{ marginTop: '0.6em' }}><Rich text={cover.subhead} /></p>
          </div>
          <div className="who">
            <span><Rich text={cover.buyer} /></span>
            <span className="muted"><Rich text={cover.prepared} /></span>
          </div>
          <Foot notes={cover.footnotes} />
        </Frame>
      </OpenCtx.Provider>

      <OpenCtx.Provider value={ctx('today')}>
        <Frame k="today" n={2}>
          <div className="s-kicker">{today.kicker}</div>
          <h2 className="s-head"><Rich text={today.headline} /></h2>
          <div className="s-body">
            <div className="tiles">
              {today.tiles.map((t, i) => (
                <div className="tile" key={i}>
                  <div className="v"><Rich text={t.value} /></div>
                  <div className="l"><Rich text={t.label} /></div>
                </div>
              ))}
            </div>
            <div className="question"><Rich text={today.question} /></div>
            <div className="chain">
              {today.chain.map((c, i) => (
                <div className={`link ${i > 0 ? 'h' : ''}`} key={i}>
                  <span>{i > 0 ? '→ ' : ''}{c.label}</span>
                  <small>{c.sub}</small>
                </div>
              ))}
            </div>
          </div>
          <Foot notes={today.footnotes} />
        </Frame>
      </OpenCtx.Provider>

      <OpenCtx.Provider value={ctx('h1')}>
        <Frame k="h1" n={3}>
          <div className="s-kicker">{h1.kicker}</div>
          <h2 className="s-head"><Rich text={h1.headline} /></h2>
          <div className="s-body two">
            <div>{h1.points.map((p, i) => <P key={i} {...p} />)}</div>
            <div>
              <div className="testbox">
                <div className="t-h">Test with {pitch.target.name} data</div>
                <ul>{h1.test.data.map((d, i) => <li key={i}><Rich text={d} /></li>)}</ul>
                <div><b><Rich text={h1.test.question} /></b></div>
                <div className="kill"><Rich text={h1.test.kill} /></div>
              </div>
            </div>
          </div>
          <Foot notes={h1.footnotes} />
        </Frame>
      </OpenCtx.Provider>

      <OpenCtx.Provider value={ctx('h2')}>
        <Frame k="h2" n={4}>
          <div className="s-kicker">{h2.kicker}</div>
          <h2 className="s-head"><Rich text={h2.headline} /></h2>
          <div className="s-body two">
            <div>{h2.points.map((p, i) => <P key={i} {...p} />)}</div>
            <div>
              <div>
                <div className="scn-cap"><Rich text={h2.scenario.caption} /></div>
                <table className="scn">
                  <thead><tr>{h2.scenario.columns.map((c, i) => <th key={i}>{c}</th>)}</tr></thead>
                  <tbody>{h2.scenario.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}><Rich text={c} /></td>)}</tr>)}</tbody>
                </table>
              </div>
              <div className="caveat"><Rich text={h2.scenario.caveat} /></div>
              <div className="testbox"><div><Rich text={h2.test} /></div></div>
            </div>
          </div>
          <Foot notes={h2.footnotes} />
        </Frame>
      </OpenCtx.Provider>

      <OpenCtx.Provider value={ctx('solution')}>
        <Frame k="solution" n={5}>
          <div className="s-kicker">{solution.kicker}</div>
          <h2 className="s-head"><Rich text={solution.headline} /></h2>
          <div className="s-body">
            <div className="steps">
              {solution.steps.map((s, i) => (
                <div className="step" key={i}><b><span className="n">{i + 1}.</span> {s.name}</b><Rich text={s.text} /></div>
              ))}
            </div>
            {solution.points.map((p, i) => <P key={i} {...p} />)}
          </div>
          <Foot notes={solution.footnotes} />
        </Frame>
      </OpenCtx.Provider>

      <OpenCtx.Provider value={ctx('sources')}>
        <Frame k="sources" n={6}>
          <div className="s-kicker">Sources</div>
          <h2 className="s-head">{pitch.slides.sourcesLine}</h2>
          <div className="s-body srcs">
            {pitch.sources.map(s => (
              <div className="src" key={s.id}>
                <b>{s.id}.</b> {s.title}{s.publisher ? ` · ${s.publisher}` : ''}{s.date ? ` · ${s.date}` : ''}<br />
                {isUpload(s.url)
                  ? <span className="muted">File provided: {uploadName(s.url)}</span>
                  : <a href={s.url} target="_blank" rel="noopener noreferrer">{s.url.replace(/^https?:\/\/(www\.)?/, '')}</a>}
              </div>
            ))}
          </div>
        </Frame>
      </OpenCtx.Provider>
    </div>
  );
}
