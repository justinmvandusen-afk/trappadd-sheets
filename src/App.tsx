import { useCallback, useEffect, useMemo, useState } from "react";
import { db } from "./db";
import { importBackup, makeBackup, pickFile, saveFile } from "./backup";
import { newCharacter, normalizeCharacter, uid, type Character, type Game, type GameMap, type Kind, type Recap } from "./types";
import { useUI } from "./ui";
import { Sheet } from "./Sheet";
import { DiscordImport } from "./DiscordImport";
import { ShareDialog } from "./ShareDialog";
import { MapsPanel, RecapsPanel } from "./GmTools";
import { UpdateDialog } from "./UpdateDialog";
import { APP_VERSION } from "./updates";
import { payloadForGame } from "./share";
import { Capacitor } from "@capacitor/core";

const IS_WEB = !Capacitor.isNativePlatform() && location.protocol.startsWith("http");

type View = { name: "home" } | { name: "game"; gameId: string } | { name: "sheet"; gameId: string; charId: string };

// Picking light mode: a jab (just the question, no "…Alright").
const JABS = [
  "Are you a psycho?",
  "Who hurt you?",
  "Do you also eat cereal with a fork?",
  "Did a lich curse you?",
  "Are you trying to blind the whole party?",
  "Is this a cry for help?",
  "You must be fun at parties.",
  "Did you lose a bet?",
  "Do your eyes have no feelings?",
  "Seriously? The sun?",
  "Are you a paladin or a psychopath?",
  "You chose violence. Against your own eyes.",
  "Did the DM put you up to this?",
];

// Picking dark mode: approval from the shadows.
const DARK_PRAISE = [
  "Yes… give in to the Dark side…",
  "Excellent. Your eyes thank you.",
  "Welcome back to the shadows.",
  "A wise choice, adventurer.",
  "The darkness suits you.",
  "Now we can see the dice glow.",
  "Your night vision has been restored.",
  "The Sith Lords approve.",
  "Ahh, much better. Roll for initiative.",
  "Even the rogues are proud of you.",
  "The dungeon feels like home again.",
  "You have chosen… wisely.",
];

const pick = (list: string[]) => list[Math.floor(Math.random() * list.length)];

const today = () => new Date().toISOString().slice(0, 10);

export default function App() {
  const ui = useUI();
  const [games, setGames] = useState<Game[] | null>(null);
  const [chars, setChars] = useState<Character[]>([]);
  const [maps, setMaps] = useState<GameMap[]>([]);
  const [recaps, setRecaps] = useState<Recap[]>([]);
  const [view, setView] = useState<View>({ name: "home" });
  const [light, setLight] = useState(() => localStorage.getItem("tps-theme") === "light");

  const reload = useCallback(async () => {
    const [g, c, m, r] = await Promise.all([db.allGames(), db.allCharacters(), db.allMaps(), db.allRecaps()]);
    setMaps(m);
    setRecaps(r);
    setGames(g.sort((a, b) => b.updatedAt - a.updatedAt));
    setChars(c.map((x) => normalizeCharacter(x)));
  }, []);
  useEffect(() => { reload(); }, [reload]);

  useEffect(() => {
    document.documentElement.classList.toggle("light", light);
    localStorage.setItem("tps-theme", light ? "light" : "dark");
  }, [light]);

  // Android back button / browser back walks up one level.
  useEffect(() => {
    if (view.name !== "home") history.pushState({}, "");
    const onPop = () =>
      setView((v) => (v.name === "sheet" ? { name: "game", gameId: v.gameId } : { name: "home" }));
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [view.name]);

  const toggleTheme = () => {
    if (!light) ui.popup("🔆", pick(JABS));
    else ui.popup("🌙", pick(DARK_PRAISE));
    setLight(!light);
  };

  const addGame = async () => {
    const name = await ui.prompt({ title: "Name your game", value: "", ok: "Create" });
    if (!name) return;
    const g: Game = { id: uid(), name, notes: "", createdAt: Date.now(), updatedAt: Date.now() };
    await db.putGame(g);
    await reload();
    setView({ name: "game", gameId: g.id });
  };

  const backupAll = async () => {
    const b = await makeBackup();
    await saveFile(`trappadd-sheets-backup-${today()}.json`, JSON.stringify(b, null, 1));
    ui.toast("Backup saved");
  };

  const restore = async () => {
    const text = await pickFile();
    if (!text) return;
    try {
      const r = await importBackup(text);
      await reload();
      const parts = [r.games && `${r.games} game(s)`, r.characters && `${r.characters} sheet(s)`, r.maps && `${r.maps} map(s)`, r.recaps && `${r.recaps} recap(s)`].filter(Boolean);
      ui.toast(parts.length ? `Restored ${parts.join(", ")}` : "Nothing new in that backup");
    } catch (e) {
      ui.toast((e as Error).message);
    }
  };

  const game = view.name !== "home" ? games?.find((g) => g.id === view.gameId) : undefined;
  const char = view.name === "sheet" ? chars.find((c) => c.id === view.charId) : undefined;

  return (
    <div className="app">
      <header className="topbar">
        <button className="brand" onClick={() => setView({ name: "home" })}>
          <span className="logo">⚔</span> TrapPadd <span className="brandSub">Sheets</span>
        </button>
        <div className="row">
          <span className="offline" title="Everything stays on this device">● Offline</span>
          <button className="btn ghost sm" onClick={toggleTheme} aria-label="Switch light or dark">
            {light ? "☾ Dark" : "☀ Light"}
          </button>
        </div>
      </header>

      <main className="main">
        {games === null ? null : view.name === "home" ? (
          <Home games={games} chars={chars} open={(id) => setView({ name: "game", gameId: id })} add={addGame} backup={backupAll} restore={restore} />
        ) : view.name === "game" && game ? (
          <GameView
            game={game}
            chars={chars.filter((c) => c.gameId === game.id)}
            maps={maps.filter((m) => m.gameId === game.id)}
            recaps={recaps.filter((r) => r.gameId === game.id)}
            back={() => setView({ name: "home" })}
            open={(id) => setView({ name: "sheet", gameId: game.id, charId: id })}
            reload={reload}
          />
        ) : view.name === "sheet" && game && char ? (
          <Sheet
            key={char.id}
            game={game}
            initial={char}
            back={() => { reload(); setView({ name: "game", gameId: game.id }); }}
            onDeleted={() => { reload(); setView({ name: "game", gameId: game.id }); }}
          />
        ) : (
          <div className="empty">
            <p>That page is gone.</p>
            <button className="btn primary" onClick={() => setView({ name: "home" })}>Back to games</button>
          </div>
        )}
      </main>
    </div>
  );
}

function Home(p: { games: Game[]; chars: Character[]; open: (id: string) => void; add: () => void; backup: () => void; restore: () => void }) {
  const [checking, setChecking] = useState(false);
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    p.chars.forEach((c) => m.set(c.gameId, (m.get(c.gameId) ?? 0) + 1));
    return m;
  }, [p.chars]);
  return (
    <>
      <div className="pageHead">
        <div>
          <h1>Your games</h1>
          <p className="muted">Character sheets for each game, saved only on this device.</p>
        </div>
        <button className="btn primary" onClick={p.add}>+ New game</button>
      </div>
      {p.games.length === 0 ? (
        <div className="empty">
          <div className="emptyIcon">🎲</div>
          <p>No games yet. Make one, then add character sheets to it.</p>
          <div className="row center">
            <button className="btn primary" onClick={p.add}>+ New game</button>
            <button className="btn ghost" onClick={p.restore}>Restore a backup</button>
          </div>
        </div>
      ) : (
        <div className="grid">
          {p.games.map((g) => (
            <button key={g.id} className="card gameCard" onClick={() => p.open(g.id)}>
              <div className="gameName">{g.name}</div>
              <div className="muted sm">{counts.get(g.id) ?? 0} sheet{counts.get(g.id) === 1 ? "" : "s"}</div>
            </button>
          ))}
        </div>
      )}
      <section className="backupBox">
        <div>
          <strong>Backups</strong>
          <p className="muted sm">
            Sheets never leave this device on their own. Save a backup now and then, and use it to move
            sheets to another phone or PC.
          </p>
        </div>
        <div className="row wrap">
          <button className="btn ghost" onClick={p.backup} disabled={p.games.length === 0}>Save backup</button>
          <button className="btn ghost" onClick={p.restore}>Restore backup</button>
        </div>
      </section>
      {IS_WEB && (
        <p className="muted sm getApp">
          Install on your phone, iPad or PC: <a href="./download.html">Get TrapPadd Sheets</a>
        </p>
      )}
      <div className="versionLine">
        <span className="muted sm">TrapPadd Sheets {APP_VERSION}</span>
        <button className="btn ghost sm" onClick={() => setChecking(true)}>Check for updates</button>
      </div>
      {checking && <UpdateDialog close={() => setChecking(false)} />}
    </>
  );
}

function GameView(p: { game: Game; chars: Character[]; maps: GameMap[]; recaps: Recap[]; back: () => void; open: (id: string) => void; reload: () => Promise<void> }) {
  const ui = useUI();
  const [tab, setTab] = useState<Kind | "maps" | "recaps">("character");
  const [lastKind, setLastKind] = useState<Kind>("character");
  const kind: Kind = tab === "character" || tab === "pnpc" ? tab : lastKind;
  useEffect(() => { if (tab === "character" || tab === "pnpc") setLastKind(tab); }, [tab]);
  const [q, setQ] = useState("");
  const [discord, setDiscord] = useState(false);
  const [sharing, setSharing] = useState(false);
  const list = p.chars
    .filter((c) => c.kind === kind)
    .filter((c) => !q || `${c.name} ${c.player} ${c.race} ${c.faction}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => (a.name || "~").localeCompare(b.name || "~"));

  const add = async () => {
    const c = newCharacter(p.game.id, kind);
    await db.putCharacter(c);
    await db.putGame({ ...p.game, updatedAt: Date.now() });
    await p.reload();
    p.open(c.id);
  };
  const rename = async () => {
    const name = await ui.prompt({ title: "Rename game", value: p.game.name, ok: "Save" });
    if (!name) return;
    await db.putGame({ ...p.game, name, updatedAt: Date.now() });
    await p.reload();
  };
  const remove = async () => {
    const ok = await ui.confirm({
      title: `Delete “${p.game.name}”?`,
      body: `This deletes the game and its ${p.chars.length} sheet(s) from this device. Save a backup first if you might want them back.`,
      ok: "Delete game",
      danger: true,
    });
    if (!ok) return;
    await db.deleteGame(p.game.id);
    await p.reload();
    p.back();
  };
  const backupGame = async () => {
    const b = await makeBackup(p.game.id);
    await saveFile(`${p.game.name.replace(/[^\w-]+/g, "_")}-${today()}.json`, JSON.stringify(b, null, 1));
    ui.toast("Game backup saved");
  };

  return (
    <>
      <button className="back" onClick={p.back}>← All games</button>
      <div className="pageHead">
        <h1>{p.game.name}</h1>
        <div className="row wrap">
          <button className="btn ghost sm" onClick={() => setDiscord(true)}>Import from Discord</button>
          <button className="btn ghost sm" onClick={rename}>Rename</button>
          <button className="btn ghost sm" onClick={() => setSharing(true)} disabled={p.chars.length + p.recaps.length === 0}>Share / Email game</button>
          <button className="btn ghost sm" onClick={backupGame}>Back up this game</button>
          <button className="btn ghost sm dangerText" onClick={remove}>Delete</button>
        </div>
      </div>
      <div className="tabs">
        {(["character", "pnpc"] as Kind[]).map((k) => (
          <button key={k} className={`tab ${tab === k ? "on" : ""}`} onClick={() => setTab(k)}>
            {k === "character" ? "Characters" : "Playable NPCs"}
            <span className="count">{p.chars.filter((c) => c.kind === k).length}</span>
          </button>
        ))}
        <span className="tabSep" title="GM tools">GM</span>
        <button className={`tab ${tab === "maps" ? "on" : ""}`} onClick={() => setTab("maps")}>
          Maps<span className="count">{p.maps.length}</span>
        </button>
        <button className={`tab ${tab === "recaps" ? "on" : ""}`} onClick={() => setTab("recaps")}>
          Recaps<span className="count">{p.recaps.length}</span>
        </button>
      </div>
      {tab === "maps" ? (
        <MapsPanel game={p.game} maps={p.maps} reload={p.reload} />
      ) : tab === "recaps" ? (
        <RecapsPanel game={p.game} recaps={p.recaps} reload={p.reload} />
      ) : (<>
      <div className="row toolbar">
        <input className="input" placeholder="Search name, player, race…" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="btn primary" onClick={add}>+ New {kind === "character" ? "character" : "NPC"}</button>
      </div>
      {list.length === 0 ? (
        <div className="empty">
          <p>{q ? "No sheets match." : `No ${kind === "character" ? "characters" : "playable NPCs"} yet.`}</p>
          {!q && (
            <div className="row center">
              <button className="btn ghost" onClick={() => setDiscord(true)}>Import from Discord</button>
            </div>
          )}
        </div>
      ) : (
        <div className="grid">
          {list.map((c) => (
            <button key={c.id} className="card charCard" onClick={() => p.open(c.id)}>
              <div className="avatar">{c.portrait ? <img src={c.portrait} alt="" /> : <span>{(c.name || "?").slice(0, 1).toUpperCase()}</span>}</div>
              <div className="charInfo">
                <div className="charName">{c.name || "Unnamed"}</div>
                <div className="muted sm">
                  {[c.player && `Player: ${c.player}`, c.race, `Lvl ${c.level}`].filter(Boolean).join(" · ")}
                </div>
                <div className="hpBar"><div style={{ width: `${c.hpMax > 0 ? Math.max(0, Math.min(100, (c.hpCurrent / c.hpMax) * 100)) : 0}%` }} /></div>
              </div>
            </button>
          ))}
        </div>
      )}
      </>)}
      {sharing && <ShareDialog payload={payloadForGame(p.game, p.chars, p.recaps)} close={() => setSharing(false)} />}
      {discord && (
        <DiscordImport
          game={p.game}
          defaultKind={kind}
          close={() => setDiscord(false)}
          done={async (n) => {
            setDiscord(false);
            await p.reload();
            ui.toast(n ? `Imported ${n} sheet${n === 1 ? "" : "s"} from Discord` : "Nothing imported");
          }}
        />
      )}
    </>
  );
}
