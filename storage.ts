// Local worker discovery and read-only snapshots. The server sees only lazy session readers.
import { DatabaseSync } from "node:sqlite";
import { lstatSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import type { SessionId } from "@earendil-works/pi-roam/v1";
import type { SessionUsage } from "./usage.ts";
import { readDurableV3 } from "./durable-v3.ts";
export { UnsupportedStore } from "./durable-v3.ts";

export type SessionSource = { session: SessionId; read: () => SessionUsage };
export function localStores() {
  const load = reader();
  return async (dataDir: string): Promise<SessionSource[]> => {
    const root = join(dataDir, "workers");
    const dirs = await readdir(root, { withFileTypes: true }).catch((e) => {
      if (e.code === "ENOENT") return [];
      throw e;
    });
    const paths = new Set<string>();
    const sources = dirs
      .filter(
        (d) =>
          d.isDirectory() &&
          /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(d.name),
      )
      .map((d) => {
        const path = join(root, d.name, "store.sqlite");
        paths.add(path);
        return { session: d.name as SessionId, read: () => load(path) };
      });
    load.prune(paths);
    return sources;
  };
}
function signature(path: string) {
  return [path, path + "-wal"]
    .map((p) => {
      const s = lstatSync(p, { bigint: true, throwIfNoEntry: false });
      if (!s) return "-";
      if (!s.isFile()) throw Error("Not a file");
      return `${s.ino}:${s.size}:${s.mtimeNs}:${s.ctimeNs}`;
    })
    .join("/");
}
export function reader() {
  const cache = new Map<string, { stamp: string; value: SessionUsage }>();
  // Every refresh scans the same stores. A fixed-size FIFO would evict
  // the next store in the scan, turning the entire pass into cache misses.
  load.prune = (paths: ReadonlySet<string>) => {
    for (const path of cache.keys()) if (!paths.has(path)) cache.delete(path);
  };
  function load(path: string) {
    const stamp = signature(path),
      old = cache.get(path);
    if (old && old.stamp === stamp) return old.value;
    const db = new DatabaseSync(path, { readOnly: true });
    try {
      db.exec("PRAGMA query_only=ON; BEGIN");
      const value = readDurableV3(db);
      if (signature(path) === stamp) {
        cache.set(path, { stamp, value });
      }
      return value;
    } finally {
      db.close();
    }
  }
  return load;
}
