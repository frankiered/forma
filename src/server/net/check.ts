import { FetchProblem } from './problem';

/** A short page whose only content is a check for robots. A real product page is never short and bare like that. */
export function looksLikeBotCheck(html: string): boolean {
  if (/application\/ld\+json/i.test(html)) return false;
  // Ordinary long pages can carry the same scripts, so a long one counts only when it has almost nothing to read.
  if (html.length > 60_000 && html.replace(/<(script|style|noscript)\b[\s\S]*?<\/\1>/gi, '').replace(/<[^>]*>/g, '').trim().length > 600) return false;
  return /bm-verify|_Incapsula_|cf-challenge|challenge-platform|captcha-delivery|px-captcha|<title>\s*(Access Denied|Just a moment|Client Challenge)|window\[['"]istlWasHere|isBotPage\s*=\s*(true|!0)|Pardon Our Interruption|verify (that )?you are (a )?human/i.test(html);
}

/** Refuses anything that is not an ordinary public web address. */
export function checkAddress(raw: string, allowHosts: string[] = []): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new FetchProblem('unsafe_url', 'That is not a full web address.');
  }
  if (allowHosts.includes(url.host)) return url;
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  const bad =
    (url.protocol !== 'https:' && url.protocol !== 'http:') || url.username || url.password || url.port || /^\[|^[\d.]+$|^0x/i.test(host) || !host.includes('.') ||
    /(^|\.)(localhost|local|internal|intranet|lan|home|corp|arpa|test|invalid|onion)$/.test(host);
  if (bad) throw new FetchProblem('unsafe_url', 'That address is not a public shop page, so it was not opened.');
  return url;
}
