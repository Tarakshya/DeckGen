import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { SAMPLES, sampleById } from '@/lib/samples';
import { plain } from '@/lib/pitch';
import { PitchView } from '@/components/PitchView';
import { Top } from '@/components/Top';

export const dynamicParams = false;
export const generateStaticParams = () => SAMPLES.map(s => ({ id: s.id }));

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const p = sampleById((await params).id);
  return { title: p ? `${p.seller.name} × ${p.target.name} — ${plain(p.slides.cover.headline)}` : 'Thesis' };
}

export default async function SamplePage({ params }: { params: Promise<{ id: string }> }) {
  const pitch = sampleById((await params).id);
  if (!pitch) notFound();
  return (
    <main className="wrap">
      <Top />
      <PitchView pitch={pitch} />
    </main>
  );
}
