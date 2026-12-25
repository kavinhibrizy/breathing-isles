import type { Metadata } from 'next';
import { Libre_Caslon_Display, Public_Sans } from 'next/font/google';
import './globals.css';

const displayFont = Libre_Caslon_Display({
  weight: '400',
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
  title: 'The Breathing Isles — UK Climate Co-Benefits Atlas',
  description:
    'Interactive 3D data artwork exploring the modelled co-benefits and co-costs of UK climate action across 46,428 communities, 2025–2050.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en-GB" className={`${displayFont.variable} ${sansFont.variable}`}>
      <body className="bg-sea text-chalk font-sans antialiased selection:bg-chalk/20">
        {children}
      </body>
    </html>
  );
}
