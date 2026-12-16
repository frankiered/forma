import type { Metadata } from 'next';
import Link from 'next/link';
import { BRAND } from '@/brand';
import { State } from '@/components/ui/State';

export const metadata: Metadata = { title: 'Not found' };
export default function NotFound() {
  return (
    <main id="main" className="page">
      <h1 className="hidden">Not found</h1>
      <Link className="wordmark" href="/">{BRAND.name}</Link>
      <State title="There is no such page" actions={<><Link className="button" href="/">Go to search</Link><Link className="plain" href="/saved">Open your saved pieces</Link></>}>The address may be mistyped, or the piece may have been removed.</State>
    </main>
  );
}
