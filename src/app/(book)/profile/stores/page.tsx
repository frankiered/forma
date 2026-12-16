import type { Metadata } from 'next';
import { StoresPage } from '@/components/profile/StoresPage';

export const metadata: Metadata = { title: 'Stores' };
export default function Page() {
  return <StoresPage />;
}
