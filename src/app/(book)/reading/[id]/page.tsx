import type { Metadata } from 'next';
import { ReadingPage } from '@/components/search/ReadingPage';

export const metadata: Metadata = { title: 'Reading' };
export default function Page() {
  return <ReadingPage />;
}
