import type { Metadata } from 'next';
import { LogPage } from '@/components/profile/LogPage';

export const metadata: Metadata = { title: 'How things turned out' };
export default function Page() {
  return <LogPage />;
}
