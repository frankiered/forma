interface Props { rows: { label: string; mine: string; newer: string }[]; busy?: boolean; onMine: () => void; onNewer: () => void }

/** Two versions of one thing, side by side. Nothing is overwritten until someone chooses. */
export function Clash({ rows, busy, onMine, onNewer }: Props) {
  const differ = rows.filter((r) => r.mine !== r.newer);
  return (
    <section className="clash stack" role="alert" aria-label="Two versions">
      <h3>This changed somewhere else</h3>
      <p className="small">Someone, or another of your devices, saved a newer version while you were editing.</p>
      <dl className="versions">{(differ.length ? differ : rows.slice(0, 1)).map((r) => (
        <div key={r.label}><dt>{r.label}</dt><dd><span className="small soft">Yours</span>{r.mine || 'Empty'}</dd><dd><span className="small soft">Newer</span>{r.newer || 'Empty'}</dd></div>
      ))}</dl>
      <div className="row">
        <button type="button" className="button" disabled={busy} onClick={onMine}>Keep yours</button>
        <button type="button" className="button quiet" disabled={busy} onClick={onNewer}>Keep the newer one</button>
      </div>
    </section>
  );
}
