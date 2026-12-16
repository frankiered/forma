import { BRAND } from '@/brand';
import { SubPage } from '@/components/profile/SubPage';

export function HomeScreenHelp() {
  return (
    <SubPage title="Put it on your Home Screen" lead={`${BRAND.name} then opens on its own, without the browser around it.`}>
      <section className="step">
        <h2>On iPhone and iPad</h2>
        <ol className="steps">
          <li>Open {BRAND.name} in Safari.</li>
          <li>Tap Share. It is the square with a line rising out of it.</li>
          <li>Scroll down and choose Add to Home Screen.</li>
          <li>Leave “Open as Web App” on if you see it, then tap Add.</li>
        </ol>
      </section>
      <section className="step">
        <h2>On Android or a computer</h2>
        <p>In Chrome or Edge, open the menu and choose Install, or Add to Home screen. {BRAND.name} then also shows up when you share a link from another app.</p>
      </section>
      <section className="step">
        <h2>Without a connection</h2>
        <p>Your saved pieces can be read offline, with the time they were last updated. You can save, take off and write notes. Forma sends those once you are back online. Signing out removes them from the device.</p>
      </section>
    </SubPage>
  );
}
