/** The saved mark. `fresh` lays it into the page once, just after saving. */
export const Ribbon = ({ fresh }: { fresh?: boolean }) => (
  <svg className={`ribbon${fresh ? ' fresh' : ''}`} viewBox="0 0 16 56" aria-hidden="true"><path d="M0 0H16V56L8 49L0 56Z" /></svg>
);
