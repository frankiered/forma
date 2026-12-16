import type { Metadata } from 'next';
import { PiecePage } from '@/components/wardrobe/PiecePage';

export const metadata: Metadata = { title: 'Owned piece' };
export default function Page() {
  return <PiecePage />;
}
