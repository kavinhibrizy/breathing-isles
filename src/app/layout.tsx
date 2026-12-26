import type { Metadata } from 'next';
import { Newsreader, Public_Sans } from 'next/font/google';
import './globals.css';

const displayFont = Newsreader({
  weight: ['400', '500'],
  subsets: ['latin'],
  variable: '--font-display',
  display: 'swap',
});

const sansFont = Public_Sans({
  subsets: ['latin'],
  variable: '--font-sans',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'The Breathing Isles — UK & England Climate Action Atlas',
  description:
    'Interactive decision atlas combining current local conditions in England with modelled 2025–2050 UK climate action benefits and costs.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en-GB" className={`${displayFont.variable} ${sansFont.variable}`}>
      <body className="bg-ground text-ink font-sans antialiased selection:bg-action/15">
        {children}
      </body>
    </html>
  );
}
