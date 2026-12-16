const part = (s: string, max: number, base: 10 | 16): number => ((base === 10 ? /^\d{1,3}$/ : /^[0-9a-f]{1,4}$/i).test(s) && parseInt(s, base) <= max ? parseInt(s, base) : NaN);

/** Ranges that are not on the open internet, as [first address, prefix length]. The same list as src/server/net/addresses.ts, which needs Node. */
const CLOSED: [string, number][] = [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16],
  ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
];
const number = (address: string): number => address.split('.').reduce((n, p) => n * 256 + part(p, 255, 10), 0);

function publicV4(address: string): boolean {
  const n = number(address);
  return address.split('.').length === 4 && !Number.isNaN(n) && !CLOSED.some(([first, length]) => Math.floor(n / 2 ** (32 - length)) === Math.floor(number(first) / 2 ** (32 - length)));
}

/** True only for addresses on the open internet. Anything that cannot be read counts as private. */
export function isPublicAddress(address: string): boolean {
  if (!address.includes(':')) return publicV4(address);
  const halves = address.split('::');
  const groups = halves.map((h) => (h ? h.split(':').map((g) => part(g, 0xffff, 16)) : []));
  const given = groups.flat();
  // An IPv4 address written inside an IPv6 one fails here, and has no honest use.
  if (halves.length > 2 || given.some(Number.isNaN) || (halves.length === 1 ? given.length !== 8 : given.length > 7)) return false;
  const [a = 0, b = 0] = halves.length === 1 ? given : [...groups[0]!, ...Array<number>(8 - given.length).fill(0), ...groups[1]!];
  // Only 2000::/3 is handed out. Inside it, these are tunnels and examples.
  return a >= 0x2000 && a < 0x4000 && !(a === 0x2001 && (b < 0x200 || b === 0xdb8)) && a !== 0x2002 && !(a === 0x3fff && b < 0x1000);
}
