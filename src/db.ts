import type { Character, Game, GameMap, Recap } from "./types";

/** Everything lives in IndexedDB on this device. Nothing is ever sent anywhere. */
const DB_NAME = "trappadd-sheets";
const VERSION = 2; // 2: maps + recaps

let dbPromise: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains("games")) db.createObjectStore("games", { keyPath: "id" });
        if (!db.objectStoreNames.contains("characters")) {
          const s = db.createObjectStore("characters", { keyPath: "id" });
          s.createIndex("gameId", "gameId");
        }
        for (const name of ["maps", "recaps"]) {
          if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: "id" }).createIndex("gameId", "gameId");
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    // Ask the browser/webview not to evict our data under storage pressure.
    navigator.storage?.persist?.().catch(() => {});
  }
  return dbPromise;
}

type Store = "games" | "characters" | "maps" | "recaps";
function tx<T>(store: Store, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(store, mode);
        const r = fn(t.objectStore(store));
        t.oncomplete = () => resolve(r ? (r.result as T) : (undefined as T));
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error);
      }),
  );
}

export const db = {
  allGames: () => tx<Game[]>("games", "readonly", (s) => s.getAll()),
  allCharacters: () => tx<Character[]>("characters", "readonly", (s) => s.getAll()),
  putGame: (g: Game) => tx<IDBValidKey>("games", "readwrite", (s) => s.put(g)),
  putCharacter: (c: Character) => tx<IDBValidKey>("characters", "readwrite", (s) => s.put(c)),
  deleteCharacter: (id: string) => tx<undefined>("characters", "readwrite", (s) => s.delete(id)),
  allMaps: () => tx<GameMap[]>("maps", "readonly", (s) => s.getAll()),
  putMap: (m: GameMap) => tx<IDBValidKey>("maps", "readwrite", (s) => s.put(m)),
  deleteMap: (id: string) => tx<undefined>("maps", "readwrite", (s) => s.delete(id)),
  allRecaps: () => tx<Recap[]>("recaps", "readonly", (s) => s.getAll()),
  putRecap: (r: Recap) => tx<IDBValidKey>("recaps", "readwrite", (s) => s.put(r)),
  deleteRecap: (id: string) => tx<undefined>("recaps", "readwrite", (s) => s.delete(id)),
  async deleteGame(id: string) {
    const chars = await db.allCharacters();
    await Promise.all(chars.filter((c) => c.gameId === id).map((c) => db.deleteCharacter(c.id)));
    await Promise.all((await db.allMaps()).filter((m) => m.gameId === id).map((m) => db.deleteMap(m.id)));
    await Promise.all((await db.allRecaps()).filter((r) => r.gameId === id).map((r) => db.deleteRecap(r.id)));
    await tx<undefined>("games", "readwrite", (s) => s.delete(id));
  },
};
