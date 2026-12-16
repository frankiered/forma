import type { SavedItem } from '@/contract/v1';
import type { Edit } from './edits';

/** What may stay on this device: the saved list, and edits that have not been sent. Wiped at sign-out. */
interface Kept { owner: string; saved: { items: SavedItem[]; at: number }; edits: Edit[] }
const NAME = 'forma';
const TABLE = 'kept';

function open(): Promise<IDBDatabase> {
  return new Promise((done, fail) => {
    const r = indexedDB.open(NAME, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(TABLE);
    r.onsuccess = () => done(r.result);
    r.onerror = () => fail(r.error);
  });
}
async function table<T>(mode: IDBTransactionMode, work: (t: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  // Private windows may refuse storage. Forma then simply keeps nothing on the device.
  try {
    const db = await open();
    try {
      return await new Promise<T>((done, fail) => {
        const r = work(db.transaction(TABLE, mode).objectStore(TABLE));
        r.onsuccess = () => done(r.result);
        r.onerror = () => fail(r.error);
      });
    } finally {
      db.close();
    }
  } catch {
    return undefined;
  }
}
export const getKept = <K extends keyof Kept>(key: K) => table<Kept[K]>('readonly', (t) => t.get(key) as IDBRequest<Kept[K]>);
export const keep = <K extends keyof Kept>(key: K, value: Kept[K]) => table('readwrite', (t) => t.put(value, key));
export const wipe = () => table('readwrite', (t) => t.clear());
