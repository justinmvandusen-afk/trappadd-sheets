/**
 * Discord → character sheets, entirely offline.
 *
 * Players fill out the group's copy-paste template in Discord. That text can reach the app two ways:
 *  - pasted (copy one or several messages in Discord, paste them in), or
 *  - a channel export file: DiscordChatExporter (JSON / TXT / CSV) or Discord's own
 *    "Request my data" package (messages.csv).
 * Each message is read with the same template parser TrapPadd used; anything that looks like a filled-in
 * character becomes a candidate the user can tick and import.
 */
import { newCharacter, uid, type Character, type FeatRow, type GearRow, type Kind, type StatRow } from "./types";

export interface DiscordMessage { author: string; timestamp: string; content: string }
export interface Candidate { key: string; author: string; timestamp: string; values: Partial<Character>; matched: number }

// ---------------------------------------------------------------- template parser (ported from TrapPadd)

type FKind = "text" | "int" | "resource" | "multiline" | "feats" | "gear";
type TextKey = "name" | "age" | "race" | "gender" | "faction" | "rank" | "location" | "power" | "weakness" | "clothing" | "summary";
type IntKey = "crypto" | "level" | "moves" | "strength" | "attack" | "defense" | "fortitude" | "xp" | "heroPoints";

const FIELDS: Record<string, { id: string; kind: FKind }> = {
  name: { id: "name", kind: "text" }, charactername: { id: "name", kind: "text" },
  age: { id: "age", kind: "text" }, race: { id: "race", kind: "text" }, species: { id: "race", kind: "text" },
  gender: { id: "gender", kind: "text" }, faction: { id: "faction", kind: "text" },
  crypto: { id: "crypto", kind: "int" },
  hitpoints: { id: "hp", kind: "resource" }, hp: { id: "hp", kind: "resource" }, health: { id: "hp", kind: "resource" },
  rank: { id: "rank", kind: "text" },
  lvl: { id: "level", kind: "int" }, level: { id: "level", kind: "int" },
  moves: { id: "moves", kind: "int" }, location: { id: "location", kind: "text" },
  power: { id: "power", kind: "multiline" }, powers: { id: "power", kind: "multiline" },
  weakness: { id: "weakness", kind: "multiline" }, weaknesses: { id: "weakness", kind: "multiline" },
  strength: { id: "strength", kind: "int" }, attack: { id: "attack", kind: "int" },
  defense: { id: "defense", kind: "int" }, defence: { id: "defense", kind: "int" },
  fortitude: { id: "fortitude", kind: "int" },
  feats: { id: "feats", kind: "feats" },
  clothing: { id: "clothing", kind: "multiline" },
  equipmentgear: { id: "gear", kind: "gear" }, equipment: { id: "gear", kind: "gear" }, gear: { id: "gear", kind: "gear" },
  inventory: { id: "gear", kind: "gear" },
  xp: { id: "xp", kind: "int" }, heropoints: { id: "heroPoints", kind: "int" },
  summaryofcharacter: { id: "summary", kind: "multiline" }, summary: { id: "summary", kind: "multiline" },
  backstory: { id: "summary", kind: "multiline" },
  skills: { id: "skills", kind: "multiline" }, // header line only; the skill lines follow
};

const TEMPLATE_PREAMBLE = /here is a template|copy and paste|fill this out/i;

function clean(line: string): string {
  return line
    .replace(/^\s*(>\s*)+/, "")
    .replace(/(\*\*|__|~~|`|\|\|)/g, "")
    .replace(/(^|[\s(])[*_]+|[*_]+(?=$|[\s:),.])/g, "$1")
    .replace(/^\s*[-•·]\s+/, "")
    .trim();
}
const keyOf = (label: string) => label.toLowerCase().replace(/[^a-z]/g, "");
function firstInt(s: string): number | null {
  const m = /-?\d+/.exec(s.replace(/,/g, ""));
  return m ? parseInt(m[0], 10) : null;
}

export function parseCharacterPost(text: string): { values: Partial<Character>; matched: number } {
  const v: Partial<Character> = {};
  const skills: StatRow[] = [];
  const feats: FeatRow[] = [];
  const gear: GearRow[] = [];
  const extra: string[] = [];
  let matched = 0;
  let open: { id: string; kind: FKind } | null = null;

  const appendText = (id: TextKey, s: string) => { v[id] = v[id] ? `${v[id]}\n${s}` : s; };
  const addFeat = (s: string) => {
    const [name, ...rest] = s.split(/\s*:\s+|\s+[-–—]\s+/);
    feats.push({ id: uid(), name: name.trim(), dice: "", notes: rest.join(" - ").trim() });
  };
  const addGear = (s: string) => {
    const m = /^(\d+)\s*x\s+(.+)$/i.exec(s) ?? /^(.+?)\s*[x×]\s*(\d+)$/i.exec(s);
    let name = s, qty = 1;
    if (m) {
      if (/^\d+$/.test(m[1])) { qty = parseInt(m[1], 10); name = m[2]; } else { name = m[1]; qty = parseInt(m[2], 10); }
    }
    gear.push({ id: uid(), name: name.trim(), qty, weight: 0, dice: "", notes: "" });
  };

  for (const raw of text.split(/\r?\n/)) {
    if (TEMPLATE_PREAMBLE.test(raw)) continue;
    const line = clean(raw);
    if (!line) continue;
    const kv = /^([A-Za-z][A-Za-z /&'-]{0,40}?)\s*[:：]\s*(.*)$/.exec(line);
    const field = kv ? FIELDS[keyOf(kv[1])] : undefined;

    if (kv && field) {
      matched++;
      const val = kv[2].trim();
      if (field.id === "skills") { open = null; continue; }
      open = field.kind === "multiline" || field.kind === "feats" || field.kind === "gear" ? field : null;
      if (!val) continue;
      switch (field.kind) {
        case "text": v[field.id as TextKey] = val; break;
        case "int": { const n = firstInt(val); if (n != null) v[field.id as IntKey] = n; break; }
        case "resource": {
          const nums = (val.match(/-?\d+/g) ?? []).map(Number);
          if (nums.length) { v.hpCurrent = nums[0]; v.hpMax = nums[1] ?? nums[0]; }
          break;
        }
        case "multiline": appendText(field.id as TextKey, val); break;
        case "feats": addFeat(val); break;
        case "gear": addGear(val); break;
      }
      continue;
    }
    if (/^skill$/i.test(line)) continue;
    if (open?.kind === "feats") { addFeat(line); continue; }
    if (open?.kind === "gear") { addGear(line); continue; }
    if (kv && firstInt(kv[2]) != null && kv[1].trim().split(/\s+/).length <= 4) {
      if (keyOf(kv[1]) === "skill") continue; // unfilled template slot
      matched++;
      skills.push({ id: uid(), name: kv[1].trim(), value: firstInt(kv[2]) ?? 0, dice: "", notes: "" });
      open = null;
      continue;
    }
    if (open?.kind === "multiline") appendText(open.id as TextKey, line);
    else extra.push(line);
  }
  if (skills.length) v.skills = skills;
  if (feats.length) v.feats = feats;
  if (gear.length) v.gear = gear;
  if (extra.length) v.summary = v.summary ? `${v.summary}\n\n${extra.join("\n")}` : extra.join("\n");
  return { values: v, matched };
}

const isCharacter = (p: { values: Partial<Character>; matched: number }) =>
  typeof p.values.name === "string" && p.values.name.trim().length > 0 && p.matched >= 3;

// ---------------------------------------------------------------- reading messages

/** Header lines that start a new message in pasted text or a TXT export. */
const HEADERS: RegExp[] = [
  /^\[(?<time>[^\]]{6,40})\]\s+(?<author>.{1,60})$/, // DiscordChatExporter TXT: [12/20/2026 3:51 PM] Justin
  /^(?<author>[^\n]{1,60}?)\s+[—–-]\s+(?<time>(?:today|yesterday|\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}).{0,25})$/i, // Discord copy: Justin — Today at 3:51 PM
];

export function splitTextIntoMessages(text: string): DiscordMessage[] {
  const out: DiscordMessage[] = [];
  let cur: DiscordMessage | null = null;
  for (const line of text.split(/\r?\n/)) {
    const t = line.trim();
    const h = HEADERS.map((r) => r.exec(t)).find(Boolean);
    if (h?.groups) {
      if (cur) out.push(cur);
      cur = { author: h.groups.author.trim(), timestamp: h.groups.time.trim(), content: "" };
      continue;
    }
    if (!cur) cur = { author: "", timestamp: "", content: "" };
    cur.content += (cur.content ? "\n" : "") + line;
  }
  if (cur) out.push(cur);
  return out;
}

/** Minimal CSV reader (quoted fields, commas and newlines inside quotes). */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], field = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') q = false;
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field); rows.push(row); row = []; field = "";
    } else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((f) => f.trim()));
}

/** Read a Discord export (JSON, CSV or TXT) or plain pasted text into messages. */
export function readDiscordFile(name: string, text: string): DiscordMessage[] {
  const trimmed = text.trim();
  if (/\.json$/i.test(name) || trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      const data = JSON.parse(trimmed);
      const msgs: unknown[] = Array.isArray(data) ? data : Array.isArray(data.messages) ? data.messages : [];
      return msgs.flatMap((m) => {
        const r = m as Record<string, unknown>;
        const a = (r.author ?? {}) as Record<string, unknown>;
        const content = String(r.content ?? r.Contents ?? "");
        if (!content.trim()) return [];
        // Embeds sometimes carry the post (bots / forwarded templates).
        const embeds = Array.isArray(r.embeds) ? (r.embeds as Record<string, unknown>[]).map((e) => [e.title, e.description].filter(Boolean).join("\n")).join("\n") : "";
        return [{
          author: String(a.nickname ?? a.globalName ?? a.global_name ?? a.name ?? a.username ?? ""),
          timestamp: String(r.timestamp ?? r.Timestamp ?? ""),
          content: embeds ? `${content}\n${embeds}` : content,
        }];
      });
    } catch {
      /* not JSON after all: fall through to text */
    }
  }
  if (/\.csv$/i.test(name)) {
    const rows = parseCsv(text);
    const head = rows[0]?.map((h) => h.trim().toLowerCase()) ?? [];
    const ci = head.findIndex((h) => h === "content" || h === "contents");
    if (ci >= 0) {
      const ai = head.findIndex((h) => h === "author");
      const ti = head.findIndex((h) => h === "date" || h === "timestamp");
      return rows.slice(1).map((r) => ({ author: ai >= 0 ? r[ai] : "", timestamp: ti >= 0 ? r[ti] : "", content: r[ci] ?? "" }));
    }
  }
  // HTML export: keep the readable text.
  if (/\.html?$/i.test(name) || /^<!doctype html|^<html/i.test(trimmed)) {
    const doc = new DOMParser().parseFromString(text, "text/html");
    const groups = [...doc.querySelectorAll(".chatlog__message-group, .chatlog__message-container")];
    if (groups.length) {
      return groups.map((g) => ({
        author: g.querySelector(".chatlog__author, .chatlog__author-name")?.textContent?.trim() ?? "",
        timestamp: g.querySelector(".chatlog__timestamp")?.textContent?.trim() ?? "",
        content: [...g.querySelectorAll(".chatlog__content, .chatlog__markdown")].map((n) => (n as HTMLElement).innerText ?? n.textContent ?? "").join("\n"),
      }));
    }
    return splitTextIntoMessages(doc.body?.innerText ?? doc.body?.textContent ?? "");
  }
  return splitTextIntoMessages(text);
}

/** One message can hold several characters: split it at each "Name:" line. */
function splitAtNames(content: string): string[] {
  const parts: string[] = [];
  let cur: string[] = [];
  for (const line of content.split(/\r?\n/)) {
    if (/^(character\s*)?name\s*[:：]/i.test(clean(line)) && cur.some((l) => clean(l))) {
      parts.push(cur.join("\n"));
      cur = [];
    }
    cur.push(line);
  }
  if (cur.length) parts.push(cur.join("\n"));
  return parts;
}

export function findCharacters(messages: DiscordMessage[]): Candidate[] {
  const out: Candidate[] = [];
  messages.forEach((m, i) => {
    splitAtNames(m.content).forEach((chunk, j) => {
      const p = parseCharacterPost(chunk);
      if (isCharacter(p)) out.push({ key: `${i}-${j}`, author: m.author, timestamp: m.timestamp, ...p });
    });
  });
  return out;
}

export function candidateToCharacter(c: Candidate, gameId: string, kind: Kind): Character {
  const base = newCharacter(gameId, kind);
  const ch: Character = { ...base, ...c.values, id: base.id, gameId, kind };
  if (!ch.player && c.author) ch.player = c.author;
  if (!c.values.skills) ch.skills = base.skills;
  if (ch.hpMax < ch.hpCurrent) ch.hpMax = ch.hpCurrent;
  return ch;
}

/** The blank template players fill out in Discord (matches what the parser reads). */
export const BLANK_TEMPLATE = `Name:
Age:
Race:
Gender:
Faction:
Location:
Hit Points:
Rank:
LvL:
Moves:
Crypto:
Power:
Weakness:
Strength:
Attack:
Defense:
Fortitude:
Skills:
*skill*: 0
*skill*: 0
*skill*: 0
*skill*: 0
Feats:
-
Clothing:
Equipment/Gear:
-
XP:
Hero Points:
Summary of Character:
`;

// ---------------------------------------------------------------- recaps from Discord

/** Light clean-up of Discord formatting for reading: keeps the words and bullet points. */
export function cleanDiscordText(text: string): string {
  return text
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*(>\s*)+/, "").replace(/^#{1,3}\s+/, "").replace(/(\*\*|__|~~|\|\|)/g, "").replace(/^-#\s+/, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Discord timestamps in the forms exports and copy-paste use → YYYY-MM-DD (or "" if unknown). */
export function discordDate(ts: string, now = new Date()): string {
  const fmt = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const t = ts.trim();
  if (!t) return "";
  if (/^today/i.test(t)) return fmt(now);
  if (/^yesterday/i.test(t)) return fmt(new Date(now.getTime() - 86400000));
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  if (iso) {
    const d = new Date(t);
    return isNaN(d.getTime()) ? `${iso[1]}-${iso[2]}-${iso[3]}` : fmt(d);
  }
  const mdy = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/.exec(t);
  if (mdy) {
    const y = mdy[3].length === 2 ? 2000 + Number(mdy[3]) : Number(mdy[3]);
    return `${y}-${mdy[1].padStart(2, "0")}-${mdy[2].padStart(2, "0")}`;
  }
  const d = new Date(t);
  return isNaN(d.getTime()) ? "" : fmt(d);
}

const RECAP_WORDS = /\b(recap|session|last time|previously|summary|this week)\b/i;

export interface RecapCandidate { key: string; author: string; date: string; title: string; body: string; looksLikeRecap: boolean }

/** Each substantial Discord post as a possible recap. Posts that mention recap/session are ticked first. */
export function findRecaps(messages: DiscordMessage[]): RecapCandidate[] {
  return messages.flatMap((m, i) => {
    const text = cleanDiscordText(m.content);
    if (text.length < 40) return []; // "lol", "see you thursday"…
    const lines = text.split("\n");
    const first = lines[0].trim();
    const firstIsTitle = first.length <= 70 && lines.length > 1 && (RECAP_WORDS.test(first) || /[:—-]$/.test(first) || /^session\s*\d+/i.test(first));
    return [{
      key: String(i),
      author: m.author,
      date: discordDate(m.timestamp),
      title: firstIsTitle ? first.replace(/[:—-]+$/, "").trim() : "",
      body: firstIsTitle ? lines.slice(1).join("\n").trim() : text,
      looksLikeRecap: RECAP_WORDS.test(text.slice(0, 200)),
    }];
  });
}

/** The whole conversation as one recap: "Name: message" lines, in order. */
export function combineAsRecap(messages: DiscordMessage[]): { date: string; body: string } {
  const lines = messages
    .map((m) => ({ who: m.author, text: cleanDiscordText(m.content) }))
    .filter((m) => m.text)
    .map((m) => (m.who ? `${m.who}: ${m.text}` : m.text));
  const dates = messages.map((m) => discordDate(m.timestamp)).filter(Boolean).sort();
  return { date: dates[dates.length - 1] ?? "", body: lines.join("\n\n") };
}
