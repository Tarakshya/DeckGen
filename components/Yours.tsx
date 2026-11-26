'use client';

// T's own pitches, saved on this device. Shown on the home page only where some exist.

import { useEffect, useState } from 'react';
import type { Pitch } from '@/lib/pitch';
import { listPitches } from '@/lib/store';
import { PitchCard } from './PitchCard';

export function Yours() {
  const [mine, setMine] = useState<Pitch[]>([]);
  useEffect(() => { listPitches().then(setMine); }, []);
  if (!mine.length) return null;
  return (
    <>
      <div className="section-h"><h2 className="caps" style={{ margin: 0 }}>Yours, on this device</h2></div>
      <div className="cards">{mine.map(p => <PitchCard key={p.id} p={p} href={`/yours?id=${encodeURIComponent(p.id)}`} />)}</div>
    </>
  );
}
