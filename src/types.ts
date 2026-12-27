export type Kind = "character" | "pnpc";

export interface Game {
  id: string;
  name: string;
  notes: string;
  createdAt: number;
  updatedAt: number;
}

export interface StatRow { id: string; name: string; value: number; dice: string; notes: string }
export interface FeatRow { id: string; name: string; dice: string; notes: string }
export interface SliderRow { id: string; title: string; value: number } // value -5 (red 5) … 0 … +5 (blue 5)
export interface GearRow { id: string; name: string; qty: number; weight: number; dice: string; notes: string }

export interface Character {
  id: string;
  gameId: string;
  kind: Kind;
  player: string;
  name: string;
  age: string;
  race: string;
  gender: string;
  faction: string;
  location: string;
  hpCurrent: number;
  hpMax: number;
  rank: string;
  level: number;
  moves: number;
  crypto: number;
  power: string;
  weakness: string;
  strength: number;
  attack: number;
  defense: number;
  fortitude: number;
  skills: StatRow[];
  feats: FeatRow[];
  clothing: string;
  gear: GearRow[];
  sliders: SliderRow[];
  xp: number;
  heroPoints: number;
  portrait: string; // data URL, "" when none
  summary: string;
  createdAt: number;
  updatedAt: number;
}

export interface MapPin { id: string; x: number; y: number; label: string; color: string } // x,y = 0..1 across the image
export interface GameMap { id: string; gameId: string; name: string; notes: string; image: string; pins: MapPin[]; createdAt: number; updatedAt: number }
export interface Recap { id: string; gameId: string; date: string; title: string; body: string; createdAt: number; updatedAt: number }

export interface Backup {
  app: "trappadd-sheets";
  version: 1;
  exportedAt: string;
  games: Game[];
  characters: Character[];
  maps?: GameMap[];
  recaps?: Recap[];
}

export const uid = () =>
  Date.now().toString(36) + Math.random().toString(36).slice(2, 9);

export function newCharacter(gameId: string, kind: Kind): Character {
  const now = Date.now();
  return {
    id: uid(), gameId, kind, player: "", name: "", age: "", race: "", gender: "",
    faction: "", location: "", hpCurrent: 10, hpMax: 10, rank: "", level: 2, moves: 2,
    crypto: 0, power: "", weakness: "", strength: 0, attack: 0, defense: 0, fortitude: 0,
    skills: Array.from({ length: 4 }, () => ({ id: uid(), name: "", value: 0, dice: "", notes: "" })),
    feats: [], clothing: "", gear: [], sliders: [{ id: uid(), title: "", value: 0 }], xp: 0, heroPoints: 0, portrait: "", summary: "",
    createdAt: now, updatedAt: now,
  };
}

/** Fill in anything missing (older backups, hand-edited files). */
export function normalizeCharacter(c: Partial<Character> & { gameId: string }): Character {
  const base = newCharacter(c.gameId, c.kind === "pnpc" ? "pnpc" : "character");
  const out = { ...base, ...c } as Character;
  if (!out.id) out.id = uid();
  out.skills = Array.isArray(out.skills) ? out.skills.map((s) => ({ ...{ id: uid(), name: "", value: 0, dice: "", notes: "" }, ...s })) : base.skills;
  out.feats = Array.isArray(out.feats) ? out.feats.map((s) => ({ ...{ id: uid(), name: "", dice: "", notes: "" }, ...s })) : [];
  out.sliders = Array.isArray(out.sliders) ? out.sliders.map((s) => ({ ...{ id: uid(), title: "", value: 0 }, ...s })) : base.sliders;
  out.gear = Array.isArray(out.gear) ? out.gear.map((s) => ({ ...{ id: uid(), name: "", qty: 1, weight: 0, dice: "", notes: "" }, ...s })) : [];
  return out;
}
