'use client';

import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import type { Pitch } from '@/lib/pitch';
import { deletePitch, getPitch } from '@/lib/store';
import { PitchView } from './PitchView';

export function YourPitch() {
  const id = useSearchParams().get('id') ?? '';
  const router = useRouter();
  const [p, setP] = useState<Pitch | null | undefined>(undefined);
  useEffect(() => { getPitch(id).then(setP); }, [id]);
  if (p === undefined) return null;
  if (p === null) return <p className="empty">This pitch isn’t saved on this device. Pitches you run live only on the phone or computer you ran them on; download the .json to keep or share one.</p>;
  return (
    <>
      <PitchView pitch={p} />
      <button className="btn" style={{ marginBottom: 40 }} onClick={async () => {
        if (confirm('Delete this pitch from this device? Download it first if you want to keep it.')) { await deletePitch(p.id); router.push('/'); }
      }}>Delete from this device</button>
    </>
  );
}
