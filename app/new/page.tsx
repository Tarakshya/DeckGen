import { Suspense } from 'react';
import { Top } from '@/components/Top';
import { NewPitch } from '@/components/NewPitch';

export const metadata = { title: 'New pitch — Thesis' };

export default function NewPage() {
  return (
    <main className="wrap">
      <Top />
      <section className="hero" style={{ paddingBottom: 10 }}>
        <div className="caps">New pitch</div>
        <h1 style={{ fontSize: 'clamp(30px, 5vw, 40px)' }}>Who are you pitching, and what are you selling?</h1>
      </section>
      <Suspense fallback={null}><NewPitch /></Suspense>
    </main>
  );
}
