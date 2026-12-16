import { adapterFor } from '@/retailers';
import { checkAddress } from '../net/check';

const ABOUT_A_PERSON = /^(e-?mail|user|uid|customer|account|acct|member|login|token|session|sess|sid|auth|sig|signature|api_?key|profile|name|phone)/i;

/** The public address of a product, without anything that points at a person. Null when there is none. */
export function productAddress(raw: string | null): string | null {
  if (!raw) return null;
  try {
    const url = new URL(adapterFor(checkAddress(raw)).canonical(checkAddress(raw)));
    for (const [key, value] of [...url.searchParams]) if (ABOUT_A_PERSON.test(key) || value.includes('@')) url.searchParams.delete(key);
    url.hash = '';
    const address = url.href.replace(/`/g, '%60');
    return address.length > 2000 || /@|%40/.test(address) ? null : address;
  } catch {
    return null;
  }
}

/** The same page can be written with or without www, https and a last slash. */
export function samePage(a: string, b: string, { query = true } = {}): boolean {
  const key = (address: string) => {
    const url = new URL(address);
    url.searchParams.sort();
    return `${url.hostname.replace(/^www\./, '')}${url.pathname.replace(/\/+$/, '')}${query ? url.search : ''}`;
  };
  return key(a) === key(b);
}

const NOT_A_SOURCE = /(^|\.)(google\.[a-z.]{2,6}|bing\.com|duckduckgo\.com|yahoo\.com|perplexity\.ai|chatgpt\.com|openai\.com|claude\.ai|anthropic\.com|copilot\.microsoft\.com)$/;
/** A page somebody else can open and check. A search page or a chat is not one. */
export function sourceAddress(raw: string): string | null {
  try {
    const url = checkAddress(raw);
    return NOT_A_SOURCE.test(url.hostname) ? null : url.href.replace(/`/g, '%60');
  } catch {
    return null;
  }
}
