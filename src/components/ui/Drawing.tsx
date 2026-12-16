import type { CategoryId } from '@/domain/categories';

export interface Cut { category?: CategoryId; chest?: number | null; waist?: number | null; hem?: number | null; length?: number | null; sleeve?: number | null }

const line = { fill: 'none', stroke: 'var(--soft)', strokeWidth: 1.4, strokeLinejoin: 'round', strokeLinecap: 'round' } as const;

/** A flat drawing, as in a pattern book. Its widths follow the measurements when they are known. */
export function Drawing({ cut = {} }: { cut?: Cut }) {
  const legs = cut.category === 'trousers' || cut.category === 'jeans' || cut.category === 'shorts';
  if (legs) {
    const foot = cut.category === 'shorts' ? 120 : 226;
    return (
      <svg className="drawing" viewBox="0 0 200 250" aria-hidden="true" {...line}>
        <path d={`M62 20H138L148 ${foot}H108L100 92L92 ${foot}H52Z`} />
        <path d="M61 32H139M100 32V92M74 32L71 60M126 32L129 60" />
      </svg>
    );
  }
  const PER_CM = 1.7;
  const half = (cm: number | null | undefined, usual: number) => ((cm ?? usual) * PER_CM) / 2;
  const [chest, waist, hem] = [half(cut.chest, 52), half(cut.waist, 49), half(cut.hem, 50)];
  const bottom = 40 + (cut.length ?? 67) * 2.7;
  const long = cut.category !== undefined && !['tshirt', 'polo'].includes(cut.category);
  const reach = long ? 150 : (cut.sleeve ?? 21) * 2.1;
  const side = (s: 1 | -1) => {
    const x = (n: number) => 100 + s * n;
    return `M${x(17)} 30L${x(40)} 40L${x(long ? 58 : 68)} ${44 + reach}L${x(long ? 44 : 50)} ${52 + reach}L${x(chest)} 84Q${x(waist - 1)} ${bottom * 0.55} ${x(waist)} ${bottom * 0.66}L${x(hem)} ${bottom}`;
  };
  return (
    <svg className="drawing" viewBox="0 0 200 250" aria-hidden="true" {...line}>
      <path d={`${side(1)}${side(-1)}M${100 - hem} ${bottom}Q100 ${bottom + 4} ${100 + hem} ${bottom}M83 30Q100 54 117 30Q100 38 83 30`} />
      <path d={`M${100 - hem} ${bottom - 5}Q100 ${bottom - 1} ${100 + hem} ${bottom - 5}M60 40Q58 62 ${100 - chest} 84M140 40Q142 62 ${100 + chest} 84`} strokeDasharray="2.5 2.5" strokeWidth={1} />
    </svg>
  );
}
