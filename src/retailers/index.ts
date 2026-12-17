import type { StoreAdapter, StoreManifest } from './contract';
import { generic } from './generic';
import { STORE_ADAPTERS, STORE_MANIFESTS } from './registry.generated';

/** The store a host belongs to. `zara.com.evil.example` and `notzara.com` belong to nobody. */
export function storeFor(url: URL): StoreManifest | undefined {
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  return STORE_MANIFESTS.find((m) => m.hosts.some((h) => host === h || host.endsWith(`.${h}`)));
}
export const storeById = (id: string): StoreManifest | undefined => STORE_MANIFESTS.find((m) => m.id === id);

/**
 * A store without its own adapter is still read as a standard product page, under its own name.
 * The store's record decides whether it may be asked for anything. Without `http` there is nothing to call.
 */
export function adapterFor(url: URL): StoreAdapter {
  const store = storeFor(url);
  if (!store) return generic;
  const adapter = readerOf(store);
  const open = store.retrieval.includes('http') ? adapter : { ...adapter, read: undefined, lists: undefined };
  return store.retrieval.includes('browser') ? open : { ...open, windowLists: undefined };
}
/** The reader without that check. Only for the live checker, which is how a new store earns its record. */
export const readerOf = (store: StoreManifest): StoreAdapter => STORE_ADAPTERS.find((a) => a.id === store.id) ?? standard(store);

function standard(store: StoreManifest): StoreAdapter {
  return {
    ...generic, id: store.id, label: store.name,
    parse: (sources, address, at) => {
      const product = generic.parse(sources, address, at);
      return product.retailer ? { ...product, retailer: store.id } : product;
    },
  };
}
export { STORE_ADAPTERS, STORE_MANIFESTS, generic };
