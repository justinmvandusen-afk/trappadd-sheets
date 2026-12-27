import { Capacitor } from "@capacitor/core";
import { Directory, Encoding, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import { db } from "./db";
import { DATA_MARKER } from "./shareMarker";
import { normalizeCharacter, uid, type Backup, type Character, type Game, type GameMap, type Recap } from "./types";

export async function makeBackup(gameId?: string): Promise<Backup> {
  const games = (await db.allGames()).filter((g) => !gameId || g.id === gameId);
  const characters = (await db.allCharacters()).filter((c) => !gameId || c.gameId === gameId);
  const maps = (await db.allMaps()).filter((m) => !gameId || m.gameId === gameId);
  const recaps = (await db.allRecaps()).filter((r) => !gameId || r.gameId === gameId);
  return { app: "trappadd-sheets", version: 1, exportedAt: new Date().toISOString(), games, characters, maps, recaps };
}

/** Save a file the user can keep: a download on Windows/desktop, the share sheet on phones. */
export async function saveFile(filename: string, text: string) {
  if (Capacitor.isNativePlatform()) {
    const res = await Filesystem.writeFile({ path: filename, data: text, directory: Directory.Cache, encoding: Encoding.UTF8 });
    await Share.share({ title: filename, url: res.uri, dialogTitle: "Save your backup" });
    return;
  }
  const blob = new Blob([text], { type: filename.endsWith(".txt") ? "text/plain" : "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export interface ImportSummary { games: number; characters: number; maps: number; recaps: number }

/**
 * Merge a backup into this device. Records with the same id are replaced only if the backup's copy is
 * newer, so restoring an old backup never overwrites newer edits. Nothing here is deleted.
 */
export async function importBackup(text: string): Promise<ImportSummary> {
  let data: Partial<Backup>;
  try {
    // Shared .txt files have the sheet written out first, then the data after a marker line.
    const at = text.indexOf(DATA_MARKER);
    data = JSON.parse(at >= 0 ? text.slice(at + DATA_MARKER.length) : text);
  } catch {
    throw new Error("That file isn't a TrapPadd Sheets backup.");
  }
  if (!data || !Array.isArray(data.games) || !Array.isArray(data.characters)) {
    throw new Error("That file isn't a TrapPadd Sheets backup.");
  }
  const existingGames = new Map((await db.allGames()).map((g) => [g.id, g]));
  const existingChars = new Map((await db.allCharacters()).map((c) => [c.id, c]));
  let g = 0, c = 0;
  for (const raw of data.games as Partial<Game>[]) {
    if (!raw || typeof raw.name !== "string") continue;
    const game = { notes: "", createdAt: Date.now(), updatedAt: Date.now(), ...raw, id: raw.id || uid() } as Game;
    const cur = existingGames.get(game.id);
    if (cur && cur.updatedAt >= game.updatedAt) continue;
    await db.putGame(game);
    g++;
  }
  const gameIds = new Set([...existingGames.keys(), ...(data.games as Partial<Game>[]).map((x) => x.id as string)]);
  for (const raw of data.characters as Character[]) {
    if (!raw || !raw.gameId || !gameIds.has(raw.gameId)) continue;
    const ch = normalizeCharacter(raw);
    const cur = existingChars.get(ch.id);
    if (cur && cur.updatedAt >= ch.updatedAt) continue;
    await db.putCharacter(ch);
    c++;
  }
  let m = 0, r = 0;
  const existingMaps = new Map((await db.allMaps()).map((x) => [x.id, x]));
  for (const raw of (Array.isArray(data.maps) ? data.maps : []) as Partial<GameMap>[]) {
    if (!raw?.id || !raw.gameId || !gameIds.has(raw.gameId) || typeof raw.image !== "string") continue;
    const cur = existingMaps.get(raw.id);
    if (cur && cur.updatedAt >= (raw.updatedAt ?? 0)) continue;
    await db.putMap({ name: "Map", notes: "", pins: [], createdAt: Date.now(), updatedAt: Date.now(), ...raw } as GameMap);
    m++;
  }
  const existingRecaps = new Map((await db.allRecaps()).map((x) => [x.id, x]));
  for (const raw of (Array.isArray(data.recaps) ? data.recaps : []) as Partial<Recap>[]) {
    if (!raw?.id || !raw.gameId || !gameIds.has(raw.gameId)) continue;
    const cur = existingRecaps.get(raw.id);
    if (cur && cur.updatedAt >= (raw.updatedAt ?? 0)) continue;
    await db.putRecap({ date: "", title: "", body: "", createdAt: Date.now(), updatedAt: Date.now(), ...raw } as Recap);
    r++;
  }
  return { games: g, characters: c, maps: m, recaps: r };
}

export function pickFile(): Promise<string | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json,.txt,application/json,text/plain";
    input.onchange = async () => {
      const f = input.files?.[0];
      resolve(f ? await f.text() : null);
    };
    input.click();
  });
}

/** Shrink a picked photo so sheets stay small and fast. */
export function readPortrait(file: File, max = 480): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL("image/jpeg", 0.85));
    };
    img.onerror = () => reject(new Error("Couldn't read that picture."));
    img.src = url;
  });
}
