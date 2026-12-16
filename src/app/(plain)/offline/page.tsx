import type { Metadata } from 'next';
import { OfflinePage } from '@/components/entry/OfflinePage';

export const metadata: Metadata = { title: 'Offline' };
export default function Page() {
  return <OfflinePage />;
}
