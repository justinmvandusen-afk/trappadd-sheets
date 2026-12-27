import { useCallback, useEffect, useRef, useState } from "react";
import { db } from "./db";
import { readPortrait } from "./backup";
import { formatDate, payloadForRecap } from "./share";
import { ShareDialog } from "./ShareDialog";
import { uid, type Game, type GameMap, type MapPin, type Recap } from "./types";
import { useUI } from "./ui";
import { combineAsRecap, findRecaps, readDiscordFile, splitTextIntoMessages, type DiscordMessage, type RecapCandidate } from "./discord";

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

function pickImage(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.click();
  });
}

// ===================================================================== MAPS

export function MapsPanel({ game, maps, reload }: { game: Game; maps: GameMap[]; reload: () => Promise<void> }) {
  const ui = useUI();
  const [openId, setOpenId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const add = async () => {
    const f = await pickImage();
    if (!f) return;
    const name = await ui.prompt({ title: "Name this map", value: f.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " "), ok: "Add map" });
    if (!name) return;
    setBusy(true);
    try {
      const image = await readPortrait(f, 3000); // big enough to zoom in, small enough to stay quick
      const m: GameMap = { id: uid(), gameId: game.id, name, notes: "", image, pins: [], createdAt: Date.now(), updatedAt: Date.now() };
      await db.putMap(m);
      await reload();
      setOpenId(m.id);
    } catch (e) {
      ui.toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const open = maps.find((m) => m.id === openId);
  const sorted = [...maps].sort((a, b) => a.name.localeCompare(b.name));

  return (
    <>
      <div className="row toolbar">
        <p className="muted sm grow">Map pictures for this game: zoom in, drop labeled pins, keep notes. Only on this device.</p>
        <button className="btn primary" onClick={add} disabled={busy}>{busy ? "Adding…" : "+ Add map"}</button>
      </div>
      {sorted.length === 0 ? (
        <div className="empty">
          <div className="emptyIcon">🗺️</div>
          <p>No maps yet. Add a picture of a map: a scan, a screenshot, or a photo of your battle mat.</p>
        </div>
      ) : (
        <div className="grid">
          {sorted.map((m) => (
            <button key={m.id} className="card mapCard" onClick={() => setOpenId(m.id)}>
              <div className="mapThumb"><img src={m.image} alt="" /></div>
              <div className="mapCardText">
                <div className="charName">{m.name}</div>
                <div className="muted sm">{m.pins.length} pin{m.pins.length === 1 ? "" : "s"}{m.notes ? " · notes" : ""}</div>
              </div>
            </button>
          ))}
        </div>
      )}
      {open && <MapViewer key={open.id} map={open} close={() => { setOpenId(null); reload(); }} reload={reload} />}
    </>
  );
}

const PIN_COLORS = ["#e0452f", "#ff8a2a", "#f5d02a", "#5fd068", "#3d9bff", "#b06bff", "#ffffff"];

function MapViewer({ map, close, reload }: { map: GameMap; close: () => void; reload: () => Promise<void> }) {
  const ui = useUI();
  const [m, setM] = useState(map);
  const [pinMode, setPinMode] = useState(false);
  const [color, setColor] = useState(PIN_COLORS[0]);
  const [selected, setSelected] = useState<string | null>(null);
  const [showNotes, setShowNotes] = useState(false);
  const [view, setView] = useState({ x: 0, y: 0, s: 1 });
  const [nat, setNat] = useState<{ w: number; h: number } | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ moved: number; startDist?: number; startS?: number; startView?: typeof view; mid?: { x: number; y: number } }>({ moved: 0 });
  const saveTimer = useRef<number | undefined>(undefined);
  const latest = useRef(m);
  latest.current = m;

  const save = (patch: Partial<GameMap>) => {
    setM((prev) => ({ ...prev, ...patch, updatedAt: Date.now() }));
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => db.putMap(latest.current), 300);
  };
  useEffect(() => () => { window.clearTimeout(saveTimer.current); if (latest.current.id !== "__deleted__") db.putMap(latest.current); }, []);

  const fit = useCallback(() => {
    if (!nat || !stage.current) return;
    const r = stage.current.getBoundingClientRect();
    const s = Math.min(r.width / nat.w, r.height / nat.h);
    setView({ s, x: (r.width - nat.w * s) / 2, y: (r.height - nat.h * s) / 2 });
  }, [nat]);
  useEffect(() => { fit(); }, [fit]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close]);

  const zoomAt = (factor: number, cx: number, cy: number) => {
    setView((v) => {
      const s = Math.max(0.05, Math.min(12, v.s * factor));
      const k = s / v.s;
      return { s, x: cx - (cx - v.x) * k, y: cy - (cy - v.y) * k };
    });
  };
  const local = (e: { clientX: number; clientY: number }) => {
    const r = stage.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const onDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest(".pin")) return;
    stage.current!.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, local(e));
    gesture.current = { moved: 0, startView: view };
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      gesture.current.startDist = Math.hypot(a.x - b.x, a.y - b.y);
      gesture.current.startS = view.s;
      gesture.current.mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    }
  };
  const onMove = (e: React.PointerEvent) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    const p = local(e);
    pointers.current.set(e.pointerId, p);
    if (pointers.current.size === 1) {
      const dx = p.x - prev.x, dy = p.y - prev.y;
      gesture.current.moved += Math.abs(dx) + Math.abs(dy);
      setView((v) => ({ ...v, x: v.x + dx, y: v.y + dy }));
    } else if (pointers.current.size === 2 && gesture.current.startDist) {
      const [a, b] = [...pointers.current.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const sv = gesture.current.startView!, mid = gesture.current.mid!;
      const s = Math.max(0.05, Math.min(12, gesture.current.startS! * (d / gesture.current.startDist)));
      const k = s / sv.s;
      const nm = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      gesture.current.moved = 999;
      setView({ s, x: nm.x - (mid.x - sv.x) * k, y: nm.y - (mid.y - sv.y) * k });
    }
  };
  const onUp = async (e: React.PointerEvent) => {
    const wasTap = pointers.current.size === 1 && gesture.current.moved < 6;
    pointers.current.delete(e.pointerId);
    if (!wasTap) return;
    setSelected(null);
    if (!pinMode || !nat) return;
    const p = local(e);
    const x = (p.x - view.x) / (nat.w * view.s), y = (p.y - view.y) / (nat.h * view.s);
    if (x < 0 || x > 1 || y < 0 || y > 1) return;
    const label = await ui.prompt({ title: "Label this pin", value: "", ok: "Add pin" });
    if (label === null) return;
    const pin: MapPin = { id: uid(), x, y, label, color };
    save({ pins: [...latest.current.pins, pin] });
    setSelected(pin.id);
  };

  const selPin = m.pins.find((p) => p.id === selected);
  const remove = async () => {
    const ok = await ui.confirm({ title: `Delete the map “${m.name}”?`, body: "Its pins and notes go too. This can't be undone unless you have a backup.", ok: "Delete map", danger: true });
    if (!ok) return;
    window.clearTimeout(saveTimer.current);
    await db.deleteMap(m.id);
    latest.current = { ...latest.current, id: "__deleted__" };
    await reload();
    close();
  };
  const replace = async () => {
    const f = await pickImage();
    if (!f) return;
    save({ image: await readPortrait(f, 3000) });
    setNat(null);
  };
  const rename = async () => {
    const name = await ui.prompt({ title: "Rename map", value: m.name, ok: "Save" });
    if (name) save({ name });
  };

  return (
    <div className="mapViewer">
      <div className="mapBar">
        <button className="btn ghost sm" onClick={close}>← Maps</button>
        <button className="mapTitle" onClick={rename} title="Rename">{m.name}</button>
        <div className="row wrap mapTools">
          <button className={`btn sm ${pinMode ? "primary" : "ghost"}`} onClick={() => setPinMode(!pinMode)}>
            📍 {pinMode ? "Tap the map to place pins" : "Add pins"}
          </button>
          {pinMode && (
            <div className="pinColors">
              {PIN_COLORS.map((c) => (
                <button key={c} className={`pinColor ${c === color ? "on" : ""}`} style={{ background: c }} aria-label="Pin colour" onClick={() => setColor(c)} />
              ))}
            </div>
          )}
          <button className="btn ghost sm" onClick={() => setShowNotes(!showNotes)}>📝 Notes</button>
          <button className="btn ghost sm" onClick={() => zoomAt(1.4, stage.current!.clientWidth / 2, stage.current!.clientHeight / 2)}>＋</button>
          <button className="btn ghost sm" onClick={() => zoomAt(1 / 1.4, stage.current!.clientWidth / 2, stage.current!.clientHeight / 2)}>－</button>
          <button className="btn ghost sm" onClick={fit}>Fit</button>
        </div>
      </div>

      <div
        ref={stage}
        className={`mapStage ${pinMode ? "placing" : ""}`}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={(e) => pointers.current.delete(e.pointerId)}
        onWheel={(e) => { const p = local(e); zoomAt(e.deltaY < 0 ? 1.15 : 1 / 1.15, p.x, p.y); }}
      >
        <div
          className="mapLayer"
          style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.s})`, width: nat?.w, height: nat?.h }}
        >
          <img
            src={m.image}
            alt=""
            draggable={false}
            onLoad={(e) => setNat({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
          />
          {nat && m.pins.map((p) => (
            <button
              key={p.id}
              className={`pin ${p.id === selected ? "sel" : ""}`}
              style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%`, transform: `translate(-50%, -100%) scale(${1 / view.s})` }}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => { e.stopPropagation(); setSelected(p.id === selected ? null : p.id); }}
            >
              <span className="pinHead" style={{ background: p.color }} />
              {p.label && <span className="pinLabel">{p.label}</span>}
            </button>
          ))}
        </div>
      </div>

      {selPin && (
        <div className="pinPanel card">
          <input
            className="input"
            value={selPin.label}
            placeholder="Pin label"
            onChange={(e) => save({ pins: m.pins.map((p) => (p.id === selPin.id ? { ...p, label: e.target.value } : p)) })}
          />
          <div className="pinColors">
            {PIN_COLORS.map((c) => (
              <button key={c} className={`pinColor ${c === selPin.color ? "on" : ""}`} style={{ background: c }} aria-label="Pin colour"
                onClick={() => save({ pins: m.pins.map((p) => (p.id === selPin.id ? { ...p, color: c } : p)) })} />
            ))}
          </div>
          <button className="btn ghost sm dangerText" onClick={() => { save({ pins: m.pins.filter((p) => p.id !== selPin.id) }); setSelected(null); }}>Delete pin</button>
        </div>
      )}

      {showNotes && (
        <div className="mapNotes card">
          <div className="row">
            <strong className="grow">Notes for {m.name}</strong>
            <button className="iconBtn" aria-label="Close notes" onClick={() => setShowNotes(false)}>✕</button>
          </div>
          <textarea className="input" rows={8} placeholder="Secret doors, encounters, loot…" value={m.notes} onChange={(e) => save({ notes: e.target.value })} />
          <div className="row wrap">
            <button className="btn ghost sm" onClick={replace}>Replace picture</button>
            <button className="btn ghost sm dangerText" onClick={remove}>Delete map</button>
          </div>
        </div>
      )}
    </div>
  );
}

// ===================================================================== RECAPS

export function RecapsPanel({ game, recaps, reload }: { game: Game; recaps: Recap[]; reload: () => Promise<void> }) {
  const ui = useUI();
  const [editing, setEditing] = useState<string | null>(null);
  const [sharing, setSharing] = useState<Recap | null>(null);
  const [importing, setImporting] = useState(false);
  const sorted = [...recaps].sort((a, b) => (b.date || "").localeCompare(a.date || "") || b.createdAt - a.createdAt);

  const add = async () => {
    const r: Recap = { id: uid(), gameId: game.id, date: today(), title: `Session ${recaps.length + 1}`, body: "", createdAt: Date.now(), updatedAt: Date.now() };
    await db.putRecap(r);
    await reload();
    setEditing(r.id);
  };
  const remove = async (r: Recap) => {
    const ok = await ui.confirm({ title: `Delete “${r.title || "this recap"}”?`, ok: "Delete", danger: true });
    if (!ok) return;
    await db.deleteRecap(r.id);
    if (editing === r.id) setEditing(null);
    await reload();
  };

  return (
    <>
      <div className="row toolbar">
        <p className="muted sm grow">What happened each session. Newest first.</p>
        <button className="btn ghost" onClick={() => setImporting(true)}>Import from Discord</button>
        <button className="btn primary" onClick={add}>+ New recap</button>
      </div>
      {sorted.length === 0 ? (
        <div className="empty">
          <div className="emptyIcon">📜</div>
          <p>No recaps yet. After a session, jot down what the party did, who they met and what's next.</p>
        </div>
      ) : (
        <div className="recapList">
          {sorted.map((r) =>
            editing === r.id ? (
              <RecapEditor key={r.id} recap={r} done={() => { setEditing(null); reload(); }} share={(x) => setSharing(x)} remove={() => remove(r)} />
            ) : (
              <article key={r.id} className="card recapCard" onClick={() => setEditing(r.id)}>
                <div className="recapHead">
                  <h4>{r.title || "Session recap"}</h4>
                  <span className="muted sm">{r.date ? formatDate(r.date) : ""}</span>
                </div>
                <p className="recapBody">{r.body.trim() || <span className="muted">Tap to write this recap.</span>}</p>
              </article>
            ),
          )}
        </div>
      )}
      {sharing && <ShareDialog payload={payloadForRecap(game, sharing)} close={() => setSharing(null)} />}
      {importing && (
        <RecapImport
          game={game}
          nextNumber={recaps.length + 1}
          close={() => setImporting(false)}
          done={async (n) => {
            setImporting(false);
            await reload();
            ui.toast(n ? `Imported ${n} recap${n === 1 ? "" : "s"} from Discord` : "Nothing imported");
          }}
        />
      )}
    </>
  );
}

/** Discord → recaps: paste posts or open a channel export. Each recap post becomes a recap, or combine the whole chat into one. */
function RecapImport({ game, nextNumber, close, done }: { game: Game; nextNumber: number; close: () => void; done: (n: number) => void }) {
  const ui = useUI();
  const [src, setSrc] = useState<"paste" | "file">("paste");
  const [text, setText] = useState("");
  const [msgs, setMsgs] = useState<DiscordMessage[] | null>(null);
  const [fileName, setFileName] = useState("");
  const [mode, setMode] = useState<"each" | "one">("each");
  const [cands, setCands] = useState<RecapCandidate[]>([]);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);

  const use = (m: DiscordMessage[]) => {
    const found = findRecaps(m);
    setMsgs(m);
    setCands(found);
    const likely = found.filter((c) => c.looksLikeRecap);
    setPicked(new Set((likely.length ? likely : found).map((c) => c.key)));
    // A pasted chat with no clear recap posts reads best as one combined recap.
    setMode(likely.length === 0 && m.length > 2 ? "one" : "each");
  };
  const pick = () => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json,.txt,.csv,.html,.htm,application/json,text/plain,text/csv,text/html";
    input.onchange = async () => {
      const f = input.files?.[0];
      if (!f) return;
      try { setFileName(f.name); use(readDiscordFile(f.name, await f.text())); } catch { ui.toast("Couldn't read that file"); }
    };
    input.click();
  };
  const toggle = (k: string) => setPicked((p) => { const n = new Set(p); if (n.has(k)) n.delete(k); else n.add(k); return n; });

  const run = async () => {
    if (!msgs) return;
    setBusy(true);
    const now = Date.now();
    let n = 0;
    if (mode === "one") {
      const c = combineAsRecap(msgs);
      await db.putRecap({ id: uid(), gameId: game.id, date: c.date || today(), title: `Session ${nextNumber}`, body: c.body, createdAt: now, updatedAt: now });
      n = 1;
    } else {
      const chosen = cands.filter((c) => picked.has(c.key)).sort((a, b) => a.date.localeCompare(b.date));
      for (const c of chosen) {
        const body = c.author ? `${c.body}\n\n(Posted by ${c.author} on Discord)` : c.body;
        await db.putRecap({ id: uid(), gameId: game.id, date: c.date || today(), title: c.title || `Session ${nextNumber + n}`, body, createdAt: now + n, updatedAt: now + n });
        n++;
      }
    }
    setBusy(false);
    done(n);
  };

  return (
    <div className="overlay" onClick={() => !busy && close()}>
      <div className="modal wide" onClick={(e) => e.stopPropagation()}>
        <button className="closeX" aria-label="Close" onClick={close}>×</button>
        <h3>Import recaps from Discord</h3>
        <p className="muted sm">Session write-ups or chat from Discord become recaps in <strong>{game.name}</strong>. Works without internet.</p>
        <div className="tabs slim">
          <button className={`tab ${src === "paste" ? "on" : ""}`} onClick={() => { setSrc("paste"); setMsgs(null); }}>Paste posts</button>
          <button className={`tab ${src === "file" ? "on" : ""}`} onClick={() => { setSrc("file"); setMsgs(null); }}>Channel export file</button>
        </div>
        {src === "paste" ? (
          <>
            <p className="muted sm">In Discord, copy the recap post (or a stretch of the chat) and paste it here.</p>
            <textarea className="input mono" rows={8} value={text} placeholder={"Session 4 recap:\nThe party reached the waterfall…"}
              onChange={(e) => { setText(e.target.value); setMsgs(null); }} />
            <div className="row wrap" style={{ marginTop: 10 }}>
              <button className="btn primary" disabled={!text.trim()} onClick={() => use(splitTextIntoMessages(text))}>Read posts</button>
            </div>
          </>
        ) : (
          <>
            <p className="muted sm">A file saved from a whole channel: <strong>DiscordChatExporter</strong> (JSON, TXT, CSV or HTML) or <strong>messages.csv</strong> from Discord's "Request my data".</p>
            <div className="row wrap">
              <button className="btn primary" onClick={pick}>Choose export file…</button>
              {fileName && <span className="muted sm">{fileName}</span>}
            </div>
          </>
        )}

        {msgs && (
          <div className="importResults">
            <p className="sm">{msgs.length} message{msgs.length === 1 ? "" : "s"} read.</p>
            <div className="seg">
              <button className={mode === "each" ? "on" : ""} onClick={() => setMode("each")}>Each post is a recap</button>
              <button className={mode === "one" ? "on" : ""} onClick={() => setMode("one")}>Combine into one recap</button>
            </div>
            {mode === "each" ? (
              cands.length === 0 ? (
                <p className="muted sm">No posts long enough to be a recap. Try “Combine into one recap”.</p>
              ) : (
                <ul className="candList">
                  {cands.map((c) => (
                    <li key={c.key}>
                      <label className="cand">
                        <input type="checkbox" checked={picked.has(c.key)} onChange={() => toggle(c.key)} />
                        <span className="candText">
                          <span className="candName">{c.title || c.body.split("\n")[0].slice(0, 70)}</span>
                          <span className="muted sm">
                            {[c.author && `by ${c.author}`, c.date && formatDate(c.date), `${c.body.length} characters`].filter(Boolean).join(" · ")}
                          </span>
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              )
            ) : (
              <p className="muted sm">All {msgs.length} messages go into one recap, “Session {nextNumber}”, written as <em>Name: message</em> in order.</p>
            )}
          </div>
        )}

        <div className="row end">
          <button className="btn ghost" disabled={busy} onClick={close}>Cancel</button>
          <button className="btn primary" disabled={busy || !msgs || (mode === "each" && picked.size === 0)} onClick={run}>
            {busy ? "Importing…" : mode === "one" ? "Import as 1 recap" : `Import ${picked.size} recap${picked.size === 1 ? "" : "s"}`}
          </button>
        </div>
      </div>
    </div>
  );
}

function RecapEditor({ recap, done, share, remove }: { recap: Recap; done: () => void; share: (r: Recap) => void; remove: () => void }) {
  const [r, setR] = useState(recap);
  const latest = useRef(r);
  latest.current = r;
  const timer = useRef<number | undefined>(undefined);
  const set = (patch: Partial<Recap>) => {
    setR((p) => ({ ...p, ...patch, updatedAt: Date.now() }));
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => db.putRecap(latest.current), 400);
  };
  useEffect(() => () => { window.clearTimeout(timer.current); db.putRecap(latest.current); }, []);

  return (
    <article className="card recapCard editing">
      <div className="row wrap">
        <input className="input grow recapTitleIn" value={r.title} placeholder="Session title" onChange={(e) => set({ title: e.target.value })} />
        <input className="input recapDate" type="date" value={r.date} onChange={(e) => set({ date: e.target.value })} />
      </div>
      <textarea
        className="input"
        rows={10}
        autoFocus
        placeholder={"What happened this session?\n\n• Where the party went\n• Who they met\n• Loot and XP\n• Cliffhanger / next time"}
        value={r.body}
        onChange={(e) => set({ body: e.target.value })}
      />
      <div className="row wrap">
        <button className="btn primary sm" onClick={done}>Done</button>
        <button className="btn ghost sm" onClick={async () => { await db.putRecap(latest.current); share(latest.current); }}>Share / Email</button>
        <button className="btn ghost sm dangerText" onClick={remove}>Delete</button>
      </div>
    </article>
  );
}
