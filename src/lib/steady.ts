/** The API puts better matches first each time it answers. On the page, what someone is looking at stays put and newcomers join at the end. */
export function steady<T extends { url: string }>(before: string[], now: T[]): T[] {
  const there = before.flatMap((url) => now.find((h) => h.url === url) ?? []);
  return [...there, ...now.filter((h) => !before.includes(h.url))];
}
