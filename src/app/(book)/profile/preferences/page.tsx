import type { Metadata } from 'next';
import { PreferencesPage } from '@/components/profile/PreferencesPage';

export const metadata: Metadata = { title: 'Preferences' };
export default function Page() {
  return <PreferencesPage />;
}
