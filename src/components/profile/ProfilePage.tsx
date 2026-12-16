'use client';

import Link from 'next/link';
import { day } from '@/domain/words';
import { useApi, usePreferences } from '@/lib/data';

/** The contents page of everything Forma knows about you. */
export function ProfilePage() {
  const { data: me } = useApi('GET /me', {}, {});
  const { data: body } = useApi('GET /body', {}, {});
  const { data: log } = useApi('GET /outcomes', {}, {});
  const { data: fit } = useApi('GET /fit', {}, {});
  const { data: stores } = useApi('GET /stores', {}, {});
  const p = usePreferences();
  const last = body?.items[0];
  const waiting = fit?.suggestions.length ?? 0;
  const lines: [string, string, string][] = [
    ['/profile/body', 'Your measurements', !body ? '' : last ? `${last.label}, ${day(last.measuredOn)}` : 'Not measured yet'],
    ['/profile/ranges', 'Trial ranges', !fit ? '' : waiting ? `${waiting === 1 ? 'One change' : `${waiting} changes`} suggested by what you wore` : `Version ${fit.current.version}`],
    ['/profile/log', 'What you bought and tried', !log ? '' : log.items.length ? `${log.items.length} noted, last on ${day(log.items[0]!.happenedOn)}` : 'Nothing noted yet'],
    ['/profile/preferences', 'Preferences', !p ? '' : [p.unit === 'cm' ? 'Centimeters' : 'Inches', p.currency, p.usualSize && `usually ${p.usualSize}`, p.priceCap && `up to ${p.priceCap}`].filter(Boolean).join(', ')],
    ['/profile/stores', 'Stores', stores ? `What ${stores.items.length} shops allow` : ''],
    ['/profile/assistants', 'AI connections', 'Ask Claude or ChatGPT by hand'],
    ['/help/sharing', 'Share from a shop', 'From Safari, or with a bookmark'],
    ['/help/home-screen', 'Put it on your Home Screen', 'Opens like an app'],
    ['/profile/data', 'Your data', 'Take it out, put it back, sign out, or delete it all'],
  ];
  return (
    <div className="page">
      <div className="page-head"><h1>Profile</h1>{me && <p className="lead">Signed in as {me.email}</p>}</div>
      <nav aria-label="Profile"><ul className="contents">{lines.map(([href, name, about]) => (
        <li key={href}><Link href={href}><span className="serif">{name}</span><span className="small soft">{about}</span></Link></li>
      ))}</ul></nav>
    </div>
  );
}
