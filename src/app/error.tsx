'use client';

import Link from 'next/link';
import { State } from '@/components/ui/State';

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="page">
      <h1 className="hidden">Something broke</h1>
      <State alert title="This page broke" actions={<><button type="button" className="button" onClick={reset}>Try again</button><Link className="plain" href="/">Go to search</Link></>}>Nothing you saved is lost. If it breaks again, open it from the beginning.</State>
    </div>
  );
}
