import type { Metadata } from 'next';
import { DataPage } from '@/components/profile/DataPage';

export const metadata: Metadata = { title: 'Your data' };
export default function Page() {
  return <DataPage />;
}
