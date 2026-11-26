import Link from 'next/link';

export function Top({ right }: { right?: React.ReactNode }) {
  return (
    <header className="top">
      <Link href="/" className="brand" aria-label="Thesis, home">Thesis<b>.</b></Link>
      <div style={{ display: 'flex', gap: 8 }}>{right}</div>
    </header>
  );
}
