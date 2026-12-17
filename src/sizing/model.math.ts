/** Solves A·x = b for a symmetric, positive matrix, for several b one after the other. */
export function solver(a: readonly (readonly number[])[]): (b: readonly number[]) => number[] {
  const n = a.length;
  const l = a.map((row) => row.slice(0, n));
  for (let j = 0; j < n; j++) {
    let d = l[j]![j]!;
    for (let k = 0; k < j; k++) d -= l[j]![k]! ** 2;
    const root = Math.sqrt(Math.max(d, 1e-9));
    l[j]![j] = root;
    for (let i = j + 1; i < n; i++) {
      let s = l[i]![j]!;
      for (let k = 0; k < j; k++) s -= l[i]![k]! * l[j]![k]!;
      l[i]![j] = s / root;
    }
  }
  return (b) => {
    const x = b.slice();
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < i; k++) x[i]! -= l[i]![k]! * x[k]!;
      x[i]! /= l[i]![i]!;
    }
    for (let i = n - 1; i >= 0; i--) {
      for (let k = i + 1; k < n; k++) x[i]! -= l[k]![i]! * x[k]!;
      x[i]! /= l[i]![i]!;
    }
    return x;
  };
}
/** Whether these correlations can all be true at once. */
export function possible(r: readonly (readonly number[])[]): boolean {
  const l = r.map((row) => row.slice());
  for (let j = 0; j < r.length; j++) {
    let d = l[j]![j]!;
    for (let k = 0; k < j; k++) d -= l[j]![k]! ** 2;
    if (d <= 0.03) return false;
    const root = Math.sqrt(d);
    l[j]![j] = root;
    for (let i = j + 1; i < r.length; i++) {
      let s = l[i]![j]!;
      for (let k = 0; k < j; k++) s -= l[i]![k]! * l[j]![k]!;
      l[i]![j] = s / root;
    }
  }
  return true;
}
export const sum = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0);
export const mean = (xs: readonly number[]): number => (xs.length ? sum(xs) / xs.length : 0);
/** The value that a share `p` of all others stays below. */
export function quantile(xs: readonly number[], p: number): number {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const at = (s.length - 1) * p;
  const low = Math.floor(at);
  return s[low]! + (s[Math.min(low + 1, s.length - 1)]! - s[low]!) * (at - low);
}
export const median = (xs: readonly number[]): number => quantile(xs, 0.5);
