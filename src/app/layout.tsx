import '@fontsource-variable/bodoni-moda/opsz.css';
import '@fontsource-variable/instrument-sans/index.css';
import '@/styles/tokens.css';
import '@/styles/base.css';
import '@/styles/controls.css';
import '@/styles/shell.css';
import '@/styles/lookbook.css';
import '@/styles/search.css';
import '@/styles/product.css';
import '@/styles/tape.css';
import '@/styles/compare.css';
import '@/styles/wardrobe.css';
import '@/styles/profile.css';
import '@/styles/entry.css';
import type { Metadata, Viewport } from 'next';
import { headers } from 'next/headers';
import type { ReactNode } from 'react';
import { BRAND } from '@/brand';
import { ServiceWorker } from '@/components/shell/ServiceWorker';

export const metadata: Metadata = {
  title: { default: BRAND.name, template: `%s, ${BRAND.name}` }, description: BRAND.line, applicationName: BRAND.name, robots: { index: false, follow: false }, referrer: 'no-referrer',
  appleWebApp: { capable: true, title: BRAND.name, statusBarStyle: 'default' }, icons: { icon: [{ url: '/icons/f.svg', type: 'image/svg+xml' }, { url: '/icons/f-192.png', sizes: '192x192' }], apple: '/icons/f-180.png' }, formatDetection: { telephone: false },
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#f7f2e8' };

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Reading the request makes every page render fresh, so Next can put the request's own nonce on its scripts.
  await headers();
  return (
    <html lang="en">
      <body>{children}<ServiceWorker /></body>
    </html>
  );
}
