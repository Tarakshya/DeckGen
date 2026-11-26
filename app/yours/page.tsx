import { Suspense } from 'react';
import { Top } from '@/components/Top';
import { YourPitch } from '@/components/YourPitch';

export const metadata = { title: 'Your pitch — Thesis' };

export default function YoursPage() {
  return (
    <main className="wrap">
      <Top />
      <Suspense fallback={null}><YourPitch /></Suspense>
    </main>
  );
}
