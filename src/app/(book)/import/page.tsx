import type { Metadata } from 'next';
import { ImportPage } from '@/components/entry/ImportPage';

export const metadata: Metadata = { title: 'Page from a shop' };
export default function Page() {
  return <ImportPage />;
}
