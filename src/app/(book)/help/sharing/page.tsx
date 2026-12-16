import type { Metadata } from 'next';
import { SharingHelp } from '@/components/entry/SharingHelp';

export const metadata: Metadata = { title: 'Send a page to Forma' };
export default function Page() {
  return <SharingHelp />;
}
