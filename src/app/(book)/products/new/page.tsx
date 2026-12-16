import type { Metadata } from 'next';
import { NewProduct } from '@/components/product/NewProduct';

export const metadata: Metadata = { title: 'Type in a piece' };
export default function Page() {
  return <NewProduct />;
}
