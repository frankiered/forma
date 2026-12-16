import type { Metadata } from 'next';
import { RangesPage } from '@/components/profile/RangesPage';

export const metadata: Metadata = { title: 'Trial ranges' };
export default function Page() {
  return <RangesPage />;
}
