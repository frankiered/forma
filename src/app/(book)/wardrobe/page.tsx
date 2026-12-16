import type { Metadata } from 'next';
import { WardrobePage } from '@/components/wardrobe/WardrobePage';

export const metadata: Metadata = { title: 'Wardrobe' };
export default function Page() {
  return <WardrobePage />;
}
