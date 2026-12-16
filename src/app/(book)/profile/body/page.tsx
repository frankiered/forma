import type { Metadata } from 'next';
import { BodyPage } from '@/components/profile/BodyPage';

export const metadata: Metadata = { title: 'Body' };
export default function Page() {
  return <BodyPage />;
}
