'use client';

import { useEffect, useRef, useState } from 'react';
import { BRAND } from '@/brand';
import { SubPage } from '@/components/profile/SubPage';
import { Copy } from '@/components/ui/Copy';
import { bookmarklet } from '@/lib/bookmarklet';

export function SharingHelp() {
  const [code, setCode] = useState('');
  const mark = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    const made = bookmarklet(location.origin);
    setCode(made);
    // React refuses addresses that hold a script, and this one has to.
    mark.current?.setAttribute('href', made);
  }, []);
  return (
    <SubPage title="Send a page yourself" lead="Some shops only open for real browsers. You open the page as usual and hand it to Forma. Nothing is read behind the shop’s back.">
      <section className="step">
        <h2>From your iPhone</h2>
        <div className="stack">
          <ol className="steps">
            <li>Open the piece in Safari. Open its size guide too, if it has one.</li>
            <li>Tap Share, then choose {BRAND.name}. If you do not see it, tap More and turn it on.</li>
            <li>{BRAND.name} shows which page it received, and asks before it keeps anything.</li>
          </ol>
          <p className="small soft">This needs the {BRAND.name} app. Without it, tap Copy in the same sheet and paste the link into Search, or use the bookmark below.</p>
        </div>
      </section>
      <section className="step">
        <h2>With a bookmark</h2>
        <div className="stack">
          <p>On a computer, show your bookmarks bar and drag this button onto it.</p>
          <p><a ref={mark} className="button quiet grab" draggable onClick={(e) => e.preventDefault()}>Send to {BRAND.name}</a></p>
          <p>Then open a piece at a shop and press the bookmark. A {BRAND.name} window opens, shows what it received, and waits for your answer.</p>
        </div>
      </section>
      <section className="step">
        <h2>The bookmark in Safari on iPhone</h2>
        <div className="stack">
          <ol className="steps">
            <li>Copy the bookmark’s address with the button below.</li>
            <li>Bookmark any page, then open your bookmarks and edit that one.</li>
            <li>Name it {BRAND.name}, and replace its address with the one you copied.</li>
            <li>At a shop, open your bookmarks and tap it. Allow the new window if Safari asks.</li>
          </ol>
          <div className="row"><Copy text={code}>Copy the bookmark’s address</Copy></div>
        </div>
      </section>
      <section className="step">
        <h2>What it sends</h2>
        <p>The address of the page and the page as you see it, to your own {BRAND.name} and to nobody else. If you are signed in at the shop, the page may show your name.</p>
      </section>
    </SubPage>
  );
}
