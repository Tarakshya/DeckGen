import Link from 'next/link';
import { plain, type Pitch } from '@/lib/pitch';

const month = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });

export function PitchCard({ p, href }: { p: Pitch; href: string }) {
  return (
    <Link className="card" href={href}>
      <span className={`tag ${p.origin === 'by-hand' ? 'quiet' : ''}`}>{p.origin === 'by-hand' ? 'Made by hand · the benchmark' : 'Made by Thesis'}</span>
      <div className="caps">{p.seller.name} × {p.target.name} · {p.func}</div>
      <h3>{plain(p.slides.cover.headline)}</h3>
      <div className="meta">
        <span>{p.sources.length} sources · {p.calcs.length} calculations</span>
        <span>{month(p.createdAt)}</span>
      </div>
    </Link>
  );
}

