import type { Metadata } from 'next';
import { AssistantsPage } from '@/components/profile/AssistantsPage';

export const metadata: Metadata = { title: 'AI connections' };
export default function Page() {
  return <AssistantsPage />;
}
