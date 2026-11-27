import Link from 'next/link';
import { SAMPLES } from '@/lib/samples';
import { Yours } from '@/components/Yours';
import { PitchCard } from '@/components/PitchCard';
import { HowItWorks } from '@/components/HowItWorks';

export default function Home() {
  return (
    <main className="wrap">
      <section className="masthead">
        <h1 className="mast">Thesis<b>.</b></h1>
        <p className="mast-sub">A presales pitch engine</p>
        <p className="mast-line">A company and a seller in. A six-slide executive pitch out, with a source behind every number.</p>
        <HowItWorks />
      </section>

      <div className="section-h"><h2 className="caps" style={{ margin: 0 }}>Sample pitches</h2></div>
      <div className="cards">
        {SAMPLES.map(p => <PitchCard key={p.id} p={p} href={`/p/${p.id}`} />)}
      </div>

      <Yours />

      <footer className="foot" style={{ marginTop: 48 }}>
        <span>Built by Tarakshya Mehrish with Claude · Portfolio product 2</span>
        <Link href="/new">New pitch (owner only)</Link>
      </footer>
    </main>
  );
}
