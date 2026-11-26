import type { Metadata, Viewport } from 'next';
import '@fontsource/cormorant-garamond/latin-500.css';
import '@fontsource/cormorant-garamond/latin-500-italic.css';
import '@fontsource/cormorant-garamond/latin-600.css';
import '@fontsource/jost/latin-400.css';
import '@fontsource/jost/latin-500.css';
import './globals.css';
import { Analytics } from '@vercel/analytics/next';

export const metadata: Metadata = {
  title: 'Thesis — presales pitches from public evidence',
  description: 'Give it a company and a seller; it researches, tests hypotheses and writes a six-slide executive pitch where every number has a source.',
  robots: { index: false },
};

export const viewport: Viewport = { themeColor: '#F4F0E8', width: 'device-width', initialScale: 1, viewportFit: 'cover' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        {children}
        {/* Anonymous visit counts in the Vercel dashboard (no cookies, no personal data). */}
        <Analytics />
      </body>
    </html>
  );
}
