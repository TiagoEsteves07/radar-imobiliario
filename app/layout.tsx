import type { Metadata } from 'next';
import { GeistSans } from 'geist/font/sans';
import { cookies } from 'next/headers';
import 'leaflet/dist/leaflet.css';
import './globals.css';
export const metadata: Metadata = {
  title: 'Radar Imobiliário',
  description: 'O vosso espaço privado para procurar e comparar imóveis.',
  robots: { index: false, follow: false },
};
export default async function Layout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const theme = (await cookies()).get('radar_theme')?.value;
  return (
    <html
      className={GeistSans.variable}
      lang="pt-PT"
      data-theme={theme === 'dark' ? 'dark' : 'light'}
    >
      <body>{children}</body>
    </html>
  );
}
