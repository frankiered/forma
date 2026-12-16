/** The API takes at most this many characters of page. */
export const HTML_CAP = 3_500_000;

/**
 * A bookmark that opens Forma and hands it the page the person is looking at.
 * It waits for Forma to say it is ready, and both sides check the other's origin.
 */
export function bookmarklet(forma: string): string {
  const code = `(()=>{const F='${forma}',p=location.href,w=open(F+'/import#from='+encodeURIComponent(location.origin)+'&url='+encodeURIComponent(p));`
    + `if(!w)return alert('Your browser stopped the new window. Allow it for this shop, then use the bookmark again.');`
    + `addEventListener('message',e=>{if(e.origin!==F||e.source!==w||!e.data||e.data.forma!=='ready')return;`
    + `w.postMessage({forma:'page',nonce:e.data.nonce,url:p,html:document.documentElement.outerHTML.slice(0,${HTML_CAP})},F)})})()`;
  return `javascript:${encodeURIComponent(code).replace(/'/g, '%27')}`;
}

const originOf = (text: unknown): string | null => {
  try {
    const u = new URL(String(text));
    return /^https?:$/.test(u.protocol) ? u.origin : null;
  } catch {
    return null;
  }
};

/** The shop named in the address the bookmark opened. */
export function readAddress(hash: string): { origin: string; url: string } | null {
  const q = new URLSearchParams(hash.replace(/^#/, ''));
  const [from, url] = [q.get('from'), q.get('url')];
  const origin = originOf(from);
  return origin && url && originOf(url) === origin ? { origin, url } : null;
}

export interface Offer { url: string; html: string }
type Message = Pick<MessageEvent<unknown>, 'origin' | 'source' | 'data'>;

/** Null for anything that is not the page we asked that very window for. */
export function readOffer(message: Message | { origin: string; source: unknown; data: unknown }, expected: { origin: string; opener: unknown; nonce: string }): Offer | null {
  if (message.origin !== expected.origin || message.source !== expected.opener || !expected.opener) return null;
  const d = message.data as { forma?: unknown; nonce?: unknown; url?: unknown; html?: unknown } | null;
  if (typeof d !== 'object' || !d || d.forma !== 'page' || d.nonce !== expected.nonce) return null;
  if (typeof d.html !== 'string' || d.html.length < 50 || d.html.length > HTML_CAP || originOf(d.url) !== expected.origin) return null;
  return { url: String(d.url), html: d.html };
}
