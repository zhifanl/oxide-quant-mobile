import { chunkUtf8String, utf8ByteLength } from "./network";

export interface RawSecureDriver {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  deleteItem(key: string): Promise<void>;
}

const DEFAULT_CHUNK_BYTES = 1800;
const MAX_CHUNKS = 32;

export function sanitizeStoreKey(key: string): string {
  return key.replace(/[^A-Za-z0-9._-]/g, "_");
}

/**
 * Crash-safe, UTF-8 byte-bounded, per-key serialized Chunked Storage adapter.
 * Writes new chunks and updates the chunk count BEFORE deleting stale trailing
 * chunks so an interrupted write never destroys an active refresh token.
 */
export function createChunkedStorage(
  driver: RawSecureDriver,
  maxChunkBytes = DEFAULT_CHUNK_BYTES
) {
  const locks = new Map<string, Promise<unknown>>();

  function serialized<T>(safeKey: string, task: () => Promise<T>): Promise<T> {
    const prev = locks.get(safeKey) || Promise.resolve();
    const next = prev.then(task, task);
    const cleanup = next
      .then(
        () => undefined,
        () => undefined
      )
      .finally(() => {
        if (locks.get(safeKey) === cleanup) {
          locks.delete(safeKey);
        }
      });
    locks.set(safeKey, cleanup);
    return next;
  }

  return {
    async getItem(key: string): Promise<string | null> {
      const k = sanitizeStoreKey(key);
      return serialized(k, async () => {
        const countRaw = await driver.getItem(`${k}.__chunks`);
        if (countRaw) {
          const count = Number(countRaw);
          if (!Number.isInteger(count) || count < 1 || count > MAX_CHUNKS) {
            return null;
          }
          const parts: string[] = [];
          for (let i = 0; i < count; i++) {
            const p = await driver.getItem(`${k}.__p${i}`);
            if (p === null) return null;
            parts.push(p);
          }
          return parts.join("");
        }
        return driver.getItem(k);
      });
    },

    async setItem(key: string, value: string): Promise<void> {
      const k = sanitizeStoreKey(key);
      return serialized(k, async () => {
        const prevCountRaw = await driver.getItem(`${k}.__chunks`);
        const prevCount =
          prevCountRaw && Number.isInteger(Number(prevCountRaw))
            ? Math.min(MAX_CHUNKS, Math.max(0, Number(prevCountRaw)))
            : 0;

        if (utf8ByteLength(value) <= maxChunkBytes) {
          // Write direct value first, then clear any legacy or corrupt chunk markers/parts
          await driver.setItem(k, value);
          if (prevCountRaw !== null) {
            await driver.deleteItem(`${k}.__chunks`).catch(() => {});
            for (let i = 0; i < prevCount; i++) {
              await driver.deleteItem(`${k}.__p${i}`).catch(() => {});
            }
          }
          return;
        }

        const chunks = chunkUtf8String(value, maxChunkBytes);
        if (chunks.length > MAX_CHUNKS) {
          throw new Error(`Value exceeds maximum ${MAX_CHUNKS} SecureStore chunks`);
        }

        // Write new chunks first, commit new count, then remove obsolete direct key & trailing chunks
        for (let i = 0; i < chunks.length; i++) {
          await driver.setItem(`${k}.__p${i}`, chunks[i]);
        }
        await driver.setItem(`${k}.__chunks`, String(chunks.length));
        await driver.deleteItem(k).catch(() => {});

        for (let i = chunks.length; i < prevCount; i++) {
          await driver.deleteItem(`${k}.__p${i}`).catch(() => {});
        }
      });
    },

    async removeItem(key: string): Promise<void> {
      const k = sanitizeStoreKey(key);
      return serialized(k, async () => {
        const countRaw = await driver.getItem(`${k}.__chunks`).catch(() => null);
        if (countRaw) {
          const count = Math.min(MAX_CHUNKS, Math.max(0, Number(countRaw) || 0));
          for (let i = 0; i < count; i++) {
            await driver.deleteItem(`${k}.__p${i}`).catch(() => {});
          }
          await driver.deleteItem(`${k}.__chunks`).catch(() => {});
        }
        await driver.deleteItem(k).catch(() => {});
      });
    },
  };
}
