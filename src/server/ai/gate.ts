import type { z } from 'zod';
import type { aiProvider } from '@/contract/v1';
import { CHAT_URL, type Provider } from './handoff';

interface Proof { document: string; checkedAt: string }
/** What has to be on record before anything is sent automatically: use that is free, and a spending limit of zero that cannot be passed. */
export interface Entitlement { provider: Provider; free: Proof; zeroLimit: Proof }

/** Empty on 2026-12-16. No such entitlement exists, so nothing is sent, and no key is asked for. Adding a record is the owner's decision. */
export const ENTITLEMENTS: readonly Entitlement[] = [];

const OFFICIAL: Record<Provider, RegExp> = { anthropic: /(^|\.)(anthropic|claude)\.(com|ai)$/, openai: /(^|\.)openai\.com$/ };
const CLOSED: Record<Provider, string> = {
  anthropic: 'Off. Anthropic lets an app like this use Claude only with an API key that is billed to its owner. It does not let an app sign in with a Claude plan. Forma never spends money, so you open the chat yourself.',
  openai: 'Off. OpenAI offers “Sign in with ChatGPT” to apps that run on your own computer, open-source apps and some private apps. An app that is hosted online has to join a waitlist. A key would be billed, so you open the chat yourself.',
};
/** Read on 2026-12-16. */
const READ_MORE: Record<Provider, string> = { anthropic: 'https://code.claude.com/docs/en/legal-and-compliance', openai: 'https://developers.openai.com/siwc/token-sharing-open-source' };

function proven(provider: Provider, proof: Proof | undefined): boolean {
  if (!proof || !/^\d{4}-\d{2}-\d{2}$/.test(proof.checkedAt) || !URL.canParse(proof.document)) return false;
  const url = new URL(proof.document);
  return url.protocol === 'https:' && OFFICIAL[provider].test(url.hostname);
}

/** Whether a provider may be called. Both proofs are needed, and one without the other is a no. */
export function automaticAllowed(provider: Provider, records: readonly Entitlement[] = ENTITLEMENTS): { allowed: boolean; reason: string } {
  const allowed = records.some((r) => r?.provider === provider && proven(provider, r.free) && proven(provider, r.zeroLimit));
  return { allowed, reason: allowed ? 'On. Free use and a spending limit of zero are both on record.' : CLOSED[provider] };
}

export const listProviders = (records: readonly Entitlement[] = ENTITLEMENTS): z.infer<typeof aiProvider>[] => (['anthropic', 'openai'] as const).map((id) => {
  const { allowed, reason } = automaticAllowed(id, records);
  return { id, name: id === 'anthropic' ? 'Claude' : 'ChatGPT', manual: { label: 'Open chat and paste', openUrl: CHAT_URL[id] }, automatic: { available: allowed, reason, readMore: READ_MORE[id] } };
});
