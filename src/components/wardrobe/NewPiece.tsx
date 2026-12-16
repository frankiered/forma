'use client';

import { useRouter } from 'next/navigation';
import { Loading } from '@/components/ui/State';
import { usePreferences } from '@/lib/data';
import { GarmentForm } from './GarmentForm';

export function NewPiece() {
  const router = useRouter();
  const preferences = usePreferences();
  return (
    <div className="page">
      <button type="button" className="back plain" onClick={() => router.back()}>Back</button>
      <div className="page-head"><h1>Measure a piece</h1><p className="lead">Lay it flat, smooth it without pulling, and use a tape. Leave out what you do not know.</p></div>
      {preferences ? <GarmentForm unit={preferences.unit} onDone={(g) => router.push(`/wardrobe/${g.id}`)} /> : <Loading what="Reading your unit" />}
    </div>
  );
}
