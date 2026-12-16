import type { Metadata } from 'next';
import { SearchHome } from '@/components/search/SearchHome';

export const metadata: Metadata = { title: 'Search' };
export default function Page() {
  return <SearchHome />;
}
