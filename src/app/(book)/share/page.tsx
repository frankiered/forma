import type { Metadata } from 'next';
import { SharePage } from '@/components/entry/SharePage';

export const metadata: Metadata = { title: 'Shared link' };
export default function Page() {
  return <SharePage />;
}
