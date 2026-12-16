import type { Metadata } from 'next';
import { HomeScreenHelp } from '@/components/entry/HomeScreenHelp';

export const metadata: Metadata = { title: 'Keep it on your Home Screen' };
export default function Page() {
  return <HomeScreenHelp />;
}
