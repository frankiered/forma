import type { Metadata } from 'next';
import { ProductPage } from '@/components/product/ProductPage';

export const metadata: Metadata = { title: 'Piece' };
export default function Page() {
  return <ProductPage />;
}
