'use client';

import { useCallback, useState } from 'react';
import Link from 'next/link';
import { plain, type Pitch } from '@/lib/pitch';
import { Slides, type Detail } from './Slides';
import { Trail } from './Trail';
import { DetailSheet } from './Detail';

type Tab = 'slides' | 'trail';

function download(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export const fileBase = (p: Pitch) =>
  `${p.seller.name}-x-${p.target.name}-${p.func}`.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '');

export function PitchView({ pitch }: { pitch: Pitch }) {
  const [tab, setTab] = useState<Tab>('slides');
  const [detail, setDetail] = useState<Detail | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const close = useCallback(() => setDetail(null), []);

  async function pptx() {
    setBusy(true);
    setErr(null);
    try {
      const { buildPptx } = await import('@/lib/pptx');
      download(`${fileBase(pitch)}.pptx`, await buildPptx(pitch));
    } catch (e) {
      console.error(e);
      setErr('The PowerPoint couldn’t be made. Try again.');
    } finally {
      setBusy(false);
    }
  }
  const json = () => download(`${fileBase(pitch)}.pitch.json`, new Blob([JSON.stringify(pitch, null, 2)], { type: 'application/json' }));

  return (
    <>
      <div className="pv-head">
        <div>
          <div className="caps">
            {pitch.seller.name} × {pitch.target.name} · {pitch.func}
            {pitch.origin === 'by-hand' ? ' · made by hand' : ''}
          </div>
          <h1>{plain(pitch.slides.cover.headline)}</h1>
        </div>
      </div>
      <div className="pv-bar">
        <div className="tabs" role="tablist" aria-label="View">
          <button role="tab" aria-selected={tab === 'slides'} onClick={() => setTab('slides')}>Slides</button>
          <button role="tab" aria-selected={tab === 'trail'} onClick={() => setTab('trail')}>Trail</button>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn" onClick={json} title="The pitch as a file you can keep or send to Claude">.json</button>
          <button className="btn primary" onClick={pptx} disabled={busy}>{busy ? 'Making…' : 'PowerPoint'}</button>
        </div>
      </div>
      {err ? <p className="err">{err}</p> : null}
      {pitch.flags.length ? (
        <div className="flagbox" style={{ marginBottom: 18 }}>
          {pitch.flags.length} point{pitch.flags.length > 1 ? 's' : ''} the Check stage could not clear. See “Still to check” in the Trail before sending.
        </div>
      ) : null}
      <div className={`pv-grid ${tab === 'slides' ? 'both' : ''}`}>
        {tab === 'slides' ? <Slides pitch={pitch} open={setDetail} /> : null}
        <div className="trail-col" style={tab === 'slides' ? undefined : { maxWidth: 760 }}>
          {tab === 'trail' ? <Trail pitch={pitch} open={setDetail} /> : <div className="wide-only"><Trail pitch={pitch} open={setDetail} /></div>}
        </div>
      </div>
      {detail ? <DetailSheet pitch={pitch} detail={detail} onClose={close} onOpen={setDetail} /> : null}
      <p className="muted" style={{ fontSize: 13, paddingBottom: 30 }}><Link href="/">← All pitches</Link></p>
    </>
  );
}
