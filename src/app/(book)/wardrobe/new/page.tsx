import type { Metadata } from 'next';
import { NewPiece } from '@/components/wardrobe/NewPiece';

export const metadata: Metadata = { title: 'Add a piece' };
export default function Page() {
  return <NewPiece />;
}
