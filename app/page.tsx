import Link from 'next/link';
import { SAMPLES } from '@/lib/samples';
import { Top } from '@/components/Top';
import { Yours } from '@/components/Yours';
import { PitchCard } from '@/components/PitchCard';

export default function Home() {
  return (
    <main className="wrap">
      <Top />
      <section className="hero">
        <div className="caps">A presales pitch engine</div>
        <h1>A company and a seller in. A six-slide executive pitch out, with a source behind every number.</h1>
        <p>
          Thesis reads a company’s filings, earnings and news, proposes six hypotheses about where it hurts, tests each one against
          the evidence and keeps the two that hold. Then it prices the problem, in code, and writes the pitch. The trail beside each
          pitch shows every source it opened and every idea it dropped.
        </p>
      </section>

      <div className="section-h"><h2 className="caps" style={{ margin: 0 }}>Sample pitches</h2></div>
      <div className="cards">
        {SAMPLES.map(p => <PitchCard key={p.id} p={p} href={`/p/${p.id}`} />)}
      </div>

      <Yours />

      <div className="section-h"><h2 className="caps" style={{ margin: 0 }}>How it works</h2></div>
      <div className="how">
        <div><b>Scout</b>Filings, latest earnings, recent news and the named executive who owns the problem, plus any PDFs or charts you add, each fact kept with its source.</div>
        <div><b>Hypothesize and test</b>Six candidate hypotheses, each with what would prove it and what would kill it. Four are dropped, with reasons.</div>
        <div><b>Size</b>The cost of the problem, calculated in code so every figure can be re-run, then shown as a scenario, not a forecast.</div>
        <div><b>Write and check</b>Six slides in a consultant’s format. A last pass checks every number against its source before you see it.</div>
      </div>

      <footer className="foot">
        <span>Built by Tarakshya Mehrish with Claude · Portfolio product 2</span>
        <Link href="/new">New pitch (owner only)</Link>
      </footer>
    </main>
  );
}
