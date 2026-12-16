'use client';

import { BRAND } from '@/brand';

/** The last resort, when even the frame of the page broke. It relies on no styles and no data. */
export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <html lang="en">
      <body>
        <main>
          <h1>{BRAND.name} broke</h1>
          <p>Nothing you saved is lost. Try once more, or come back in a few minutes.</p>
          <button type="button" onClick={reset}>Try again</button>
        </main>
      </body>
    </html>
  );
}
