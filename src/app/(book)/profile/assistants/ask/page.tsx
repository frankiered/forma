import type { Metadata } from 'next';
import { HandoffPage } from '@/components/profile/HandoffPage';

export const metadata: Metadata = { title: 'Ask a chat' };
export default function Page() {
  return <HandoffPage />;
}
