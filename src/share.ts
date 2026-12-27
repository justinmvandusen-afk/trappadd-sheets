import { Capacitor } from "@capacitor/core";
import { Directory, Encoding, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import { saveFile } from "./backup";
import type { Backup, Character, Game, Recap } from "./types";

/**
 * Sharing a sheet or a game, e.g. by email.
 *
 * The shared file is a .txt that a person can read (the sheet written out) with the app's data at the
 * bottom, so the same file can be opened with "Restore backup" to get the sheet back. (A .txt goes
 * through every share sheet and email app; some refuse .json attachments.)
 */
import { DATA_MARKER } from "./shareMarker";
export { DATA_MARKER };

const n = (v: number | undefined) => String(v ?? 0);
const line = (label: string, v: string | number | undefined) => (v === undefined || v === "" ? "" : `${label}: ${v}\n`);

export function sheetToText(c: Character): string {
  let t = `${c.name || "Unnamed"}${c.kind === "pnpc" ? " (Playable NPC)" : ""}\n`;
  t += "=".repeat(Math.min(40, Math.max(8, (c.name || "Unnamed").length))) + "\n";
  t += line("Player", c.player) + line("Age", c.age) + line("Race", c.race) + line("Gender", c.gender);
  t += line("Faction", c.faction) + line("Location", c.location) + line("Rank", c.rank);
  t += `Hit Points: ${n(c.hpCurrent)}/${n(c.hpMax)}\nLvL: ${n(c.level)}   Moves: ${n(c.moves)}   Crypto: ${n(c.crypto)}\n`;
  t += `Strength: ${n(c.strength)}   Attack: ${n(c.attack)}   Defense: ${n(c.defense)}   Fortitude: ${n(c.fortitude)}\n`;
  t += line("Power", c.power) + line("Weakness", c.weakness);
  const skills = (c.skills ?? []).filter((s) => s.name.trim());
  if (skills.length) t += `Skills:\n${skills.map((s) => `  - ${s.name}: ${s.value}${s.dice ? ` (${s.dice})` : ""}`).join("\n")}\n`;
  const feats = (c.feats ?? []).filter((f) => f.name.trim());
  if (feats.length) t += `Feats:\n${feats.map((f) => `  - ${f.name}${f.notes ? ` - ${f.notes}` : ""}${f.dice ? ` (${f.dice})` : ""}`).join("\n")}\n`;
  t += line("Clothing", c.clothing);
  const gear = (c.gear ?? []).filter((g) => g.name.trim());
  if (gear.length) t += `Equipment/Gear:\n${gear.map((g) => `  - ${g.qty > 1 ? `${g.qty}x ` : ""}${g.name}${g.dice ? ` (${g.dice})` : ""}`).join("\n")}\n`;
  const sliders = (c.sliders ?? []).filter((s) => s.title.trim() || s.value !== 0);
  if (sliders.length) t += sliders.map((s) => `${s.title || "Slider"}: ${s.value === 0 ? "Centre" : `${s.value < 0 ? "Red" : "Blue"} ${Math.abs(s.value)}`}`).join("\n") + "\n";
  t += `XP: ${n(c.xp)}   Hero Points: ${n(c.heroPoints)}\n`;
  t += line("Summary of Character", c.summary);
  return t;
}

export interface SharePayload {
  title: string; // e.g. "Kael Voss" or "Star Trek Vengeance"
  filename: string; // ends in .txt
  readable: string; // the sheet(s) written out
  data: Backup;
}

export function payloadForCharacter(game: Game, c: Character): SharePayload {
  return {
    title: c.name || "Character sheet",
    filename: `${safe(c.name || "character")} - TrapPadd sheet.txt`,
    readable: `Game: ${game.name}\n\n${sheetToText(c)}`,
    data: { app: "trappadd-sheets", version: 1, exportedAt: new Date().toISOString(), games: [game], characters: [c] },
  };
}

export function recapToText(r: Recap): string {
  const head = `${r.title || "Session recap"}${r.date ? ` (${formatDate(r.date)})` : ""}`;
  return `${head}\n${"-".repeat(Math.min(50, head.length))}\n${r.body.trim()}\n`;
}
export const formatDate = (d: string) => {
  const t = new Date(`${d}T12:00:00`);
  return isNaN(t.getTime()) ? d : t.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" });
};
const byNewest = (a: Recap, b: Recap) => (b.date || "").localeCompare(a.date || "") || b.createdAt - a.createdAt;

/** A whole game: every sheet and recap (maps stay out: pictures are too big for most emails). */
export function payloadForGame(game: Game, chars: Character[], recaps: Recap[] = []): SharePayload {
  const sorted = [...chars].sort((a, b) => (a.name || "~").localeCompare(b.name || "~"));
  const rs = [...recaps].sort(byNewest);
  let readable = `Game: ${game.name}\n${sorted.length} sheet${sorted.length === 1 ? "" : "s"}${rs.length ? `, ${rs.length} recap${rs.length === 1 ? "" : "s"}` : ""}\n\n${sorted.map(sheetToText).join("\n")}`;
  if (rs.length) readable += `\nSESSION RECAPS\n\n${rs.map(recapToText).join("\n")}`;
  return {
    title: game.name,
    filename: `${safe(game.name)} - TrapPadd game.txt`,
    readable,
    data: { app: "trappadd-sheets", version: 1, exportedAt: new Date().toISOString(), games: [game], characters: sorted, recaps: rs },
  };
}

/** One recap, e.g. for the GM to email the party after a session. */
export function payloadForRecap(game: Game, r: Recap): SharePayload {
  return {
    title: `${game.name}: ${r.title || "Session recap"}`,
    filename: `${safe(game.name)} - ${safe(r.title || "Recap")}.txt`,
    readable: `Game: ${game.name}\n\n${recapToText(r)}`,
    data: { app: "trappadd-sheets", version: 1, exportedAt: new Date().toISOString(), games: [game], characters: [], recaps: [r] },
  };
}

const safe = (s: string) => s.replace(/[\\/:*?"<>|]+/g, "").trim().slice(0, 60) || "TrapPadd";

export function fileText(p: SharePayload) {
  return `${p.readable}\n\n${DATA_MARKER}\n${JSON.stringify(p.data)}\n`;
}

// --------------------------------------------------------------- attach-and-share (phones, iPad, some PCs)

const IS_NATIVE = Capacitor.isNativePlatform();

export function canShareFile(): boolean {
  if (IS_NATIVE) return true;
  try {
    const f = new File(["x"], "x.txt", { type: "text/plain" });
    return typeof navigator.share === "function" && !!navigator.canShare?.({ files: [f] });
  } catch {
    return false;
  }
}

/** Opens the device's share menu (Gmail, Yahoo Mail, Outlook, Mail, Messages…) with the file attached. */
export async function shareFile(p: SharePayload): Promise<"shared" | "cancelled"> {
  const text = fileText(p);
  const subject = `TrapPadd: ${p.title}`;
  if (IS_NATIVE) {
    const res = await Filesystem.writeFile({ path: p.filename, data: text, directory: Directory.Cache, encoding: Encoding.UTF8 });
    try {
      await Share.share({ title: subject, text: `${p.title} from TrapPadd Sheets`, files: [res.uri], dialogTitle: "Share" });
      return "shared";
    } catch {
      return "cancelled";
    }
  }
  const file = new File([text], p.filename, { type: "text/plain" });
  try {
    await navigator.share({ title: subject, text: `${p.title} from TrapPadd Sheets`, files: [file] });
    return "shared";
  } catch {
    return "cancelled";
  }
}

// --------------------------------------------------------------- email compose links

export type Mailer = "gmail" | "yahoo" | "outlook" | "mail";

export function composeUrl(m: Mailer, subject: string, body: string): string {
  // Keep links a sensible length: mail apps and browsers cut very long ones.
  const max = m === "mail" ? 1800 : 6000;
  const b = body.length > max ? `${body.slice(0, max)}\n…(the rest is in the attached file)` : body;
  const s = encodeURIComponent(subject), e = encodeURIComponent(b);
  switch (m) {
    case "gmail": return `https://mail.google.com/mail/?view=cm&fs=1&su=${s}&body=${e}`;
    case "yahoo": return `https://compose.mail.yahoo.com/?subject=${s}&body=${e}`;
    case "outlook": return `https://outlook.live.com/mail/0/deeplink/compose?subject=${s}&body=${e}`;
    default: return `mailto:?subject=${s}&body=${e}`;
  }
}

export function emailBody(p: SharePayload) {
  return `${p.readable}\nAttached: ${p.filename}. Open it in TrapPadd Sheets with Restore backup to get this into your app.\n`;
}

/** Save the file (so it can be attached), then open a new email in the chosen service. */
export async function emailWith(m: Mailer, p: SharePayload) {
  if (!IS_NATIVE) await saveFile(p.filename, fileText(p)); // on phones the share menu is the way to attach
  const url = composeUrl(m, `TrapPadd: ${p.title}`, emailBody(p));
  if (m === "mail") window.location.href = url;
  else window.open(url, "_blank", "noopener");
}
