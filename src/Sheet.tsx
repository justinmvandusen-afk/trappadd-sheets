import { useEffect, useRef, useState, type ReactNode } from "react";
import { db } from "./db";
import { roll } from "./dice";
import { readPortrait } from "./backup";
import { uid, type Character, type Game } from "./types";
import { useUI } from "./ui";
import { SliderBar } from "./Slider";
import { ShareDialog } from "./ShareDialog";
import { payloadForCharacter } from "./share";

type Num = "level" | "moves" | "crypto" | "strength" | "attack" | "defense" | "fortitude" | "xp" | "heroPoints" | "hpCurrent" | "hpMax";
type Txt = "player" | "name" | "age" | "race" | "gender" | "faction" | "location" | "rank" | "power" | "weakness" | "clothing" | "summary";

export function Sheet({ game, initial, back, onDeleted }: { game: Game; initial: Character; back: () => void; onDeleted: () => void }) {
  const ui = useUI();
  const [c, setC] = useState(initial);
  const [saved, setSaved] = useState(true);
  const [sharing, setSharing] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const latest = useRef(c);
  latest.current = c;

  // Autosave shortly after each change, and right away when leaving.
  const update = (patch: Partial<Character>) => {
    setC((prev) => ({ ...prev, ...patch, updatedAt: Date.now() }));
    setSaved(false);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      db.putCharacter(latest.current).then(() => setSaved(true));
    }, 400);
  };
  useEffect(() => () => {
    window.clearTimeout(timer.current);
    if (latest.current.id !== "__deleted__") db.putCharacter(latest.current);
  }, []);

  const doRoll = (label: string, expr: string, value = 0) => {
    const r = roll(expr || "1d20 + value", value);
    if (!r) return ui.toast(`“${expr}” isn't a roll I understand (try 1d20 + value)`);
    ui.toast(`${label}: ${r.detail}`, String(r.total));
  };

  const T = (k: Txt, label: string, multiline = false) => (
    <Field label={label}>
      {multiline ? (
        <textarea className="input" rows={3} value={c[k]} onChange={(e) => update({ [k]: e.target.value })} />
      ) : (
        <input className="input" value={c[k]} onChange={(e) => update({ [k]: e.target.value })} />
      )}
    </Field>
  );
  const N = (k: Num, label: string, rollable = false) => (
    <Field label={label}>
      <div className="numRow">
        <NumInput value={c[k]} onChange={(v) => update({ [k]: v })} />
        {rollable && <button className="dieBtn" title={`Roll 1d20 + ${label}`} onClick={() => doRoll(label, "1d20 + value", c[k])}>🎲</button>}
      </div>
    </Field>
  );

  const remove = async () => {
    const ok = await ui.confirm({ title: `Delete ${c.name || "this sheet"}?`, body: "This can't be undone unless you have a backup.", ok: "Delete", danger: true });
    if (!ok) return;
    window.clearTimeout(timer.current);
    await db.deleteCharacter(c.id);
    latest.current = { ...latest.current, id: "__deleted__" };
    onDeleted();
  };
  const duplicate = async () => {
    const copy: Character = { ...latest.current, id: uid(), name: `${c.name || "Unnamed"} (copy)`, createdAt: Date.now(), updatedAt: Date.now() };
    await db.putCharacter(copy);
    ui.toast("Copy made");
  };
  const exportOne = async () => {
    await db.putCharacter(latest.current);
    setSharing(true);
  };

  const pickPortrait = () => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.onchange = async () => {
      const f = input.files?.[0];
      if (!f) return;
      try { update({ portrait: await readPortrait(f) }); } catch (e) { ui.toast((e as Error).message); }
    };
    input.click();
  };

  return (
    <div className="sheet">
      <div className="sheetTop">
        <button className="back" onClick={back}>← {game.name}</button>
        <div className="row">
          <span className={`saveState ${saved ? "" : "pending"}`}>{saved ? "Saved" : "Saving…"}</span>
          <button className="btn ghost sm" onClick={exportOne}>Share</button>
        </div>
      </div>

      <div className="sheetHero card">
        <button className="portrait" onClick={pickPortrait} title="Change picture">
          {c.portrait ? <img src={c.portrait} alt="" /> : <span>+ Picture</span>}
        </button>
        <div className="heroFields">
          <input className="heroName" placeholder="Character name" value={c.name} onChange={(e) => update({ name: e.target.value })} />
          <label className="playerLine">
            Player <input className="input slim" placeholder="who plays this sheet" value={c.player} onChange={(e) => update({ player: e.target.value })} />
          </label>
          <div className="hp">
            <span className="hpLabel">Hit Points</span>
            <button className="btn ghost sm" onClick={() => update({ hpCurrent: c.hpCurrent - 1 })}>−</button>
            <NumInput value={c.hpCurrent} onChange={(v) => update({ hpCurrent: v })} />
            <span className="muted">/</span>
            <NumInput value={c.hpMax} onChange={(v) => update({ hpMax: v })} />
            <button className="btn ghost sm" onClick={() => update({ hpCurrent: c.hpCurrent + 1 })}>+</button>
          </div>
          <div className="hpBar big"><div style={{ width: `${c.hpMax > 0 ? Math.max(0, Math.min(100, (c.hpCurrent / c.hpMax) * 100)) : 0}%` }} /></div>
        </div>
      </div>

      <Section title="Identity" cols={3}>
        {T("age", "Age")}{T("race", "Race")}{T("gender", "Gender")}{T("faction", "Faction")}{T("location", "Location")}{T("rank", "Rank")}
      </Section>
      <Section title="Status" cols={3}>
        {N("level", "LvL")}{N("moves", "Moves")}{N("crypto", "Crypto")}
      </Section>
      <Section title="Power & Weakness" cols={2}>
        {T("power", "Power", true)}{T("weakness", "Weakness", true)}
      </Section>
      <Section title="Stats" cols={4}>
        {N("strength", "Strength", true)}{N("attack", "Attack", true)}{N("defense", "Defense", true)}{N("fortitude", "Fortitude", true)}
      </Section>

      <Section title="Sliders">
        <div className="sliderList">
          {c.sliders.map((r) => (
            <SliderBar
              key={r.id}
              row={r}
              canRemove={c.sliders.length > 1}
              onChange={(patch) => update({ sliders: c.sliders.map((x) => (x.id === r.id ? { ...x, ...patch } : x)) })}
              onRemove={() => update({ sliders: c.sliders.filter((x) => x.id !== r.id) })}
            />
          ))}
          <button className="btn ghost sm" onClick={() => update({ sliders: [...c.sliders, { id: uid(), title: "", value: 0 }] })}>+ Slider</button>
        </div>
      </Section>

      <Section title="Skills">
        <RowList
          rows={c.skills}
          onChange={(skills) => update({ skills })}
          make={() => ({ id: uid(), name: "", value: 0, dice: "", notes: "" })}
          addLabel="+ Skill"
          render={(r, set) => (
            <>
              <input className="input grow" placeholder="Skill" value={r.name} onChange={(e) => set({ name: e.target.value })} />
              <NumInput value={r.value} onChange={(v) => set({ value: v })} />
              <input className="input dice" placeholder="1d20 + value" value={r.dice} onChange={(e) => set({ dice: e.target.value })} />
              <button className="dieBtn" onClick={() => doRoll(r.name || "Skill", r.dice, r.value)}>🎲</button>
            </>
          )}
        />
      </Section>

      <Section title="Feats">
        <RowList
          rows={c.feats}
          onChange={(feats) => update({ feats })}
          make={() => ({ id: uid(), name: "", dice: "", notes: "" })}
          addLabel="+ Feat"
          render={(r, set) => (
            <div className="stack grow">
              <div className="row">
                <input className="input grow" placeholder="Feat" value={r.name} onChange={(e) => set({ name: e.target.value })} />
                <input className="input dice" placeholder="Roll (optional)" value={r.dice} onChange={(e) => set({ dice: e.target.value })} />
                {r.dice && <button className="dieBtn" onClick={() => doRoll(r.name || "Feat", r.dice)}>🎲</button>}
              </div>
              <textarea className="input" rows={2} placeholder="Description" value={r.notes} onChange={(e) => set({ notes: e.target.value })} />
            </div>
          )}
        />
      </Section>

      <Section title="Clothing">{T("clothing", "Clothing", true)}</Section>

      <Section title="Equipment / Gear">
        <RowList
          rows={c.gear}
          onChange={(gear) => update({ gear })}
          make={() => ({ id: uid(), name: "", qty: 1, weight: 0, dice: "", notes: "" })}
          addLabel="+ Item"
          render={(r, set) => (
            <>
              <input className="input grow" placeholder="Item" value={r.name} onChange={(e) => set({ name: e.target.value })} />
              <label className="tiny">Qty <NumInput value={r.qty} onChange={(v) => set({ qty: v })} /></label>
              <input className="input dice" placeholder="Roll" value={r.dice} onChange={(e) => set({ dice: e.target.value })} />
              {r.dice && <button className="dieBtn" onClick={() => doRoll(r.name || "Item", r.dice)}>🎲</button>}
            </>
          )}
        />
      </Section>

      <Section title="Progress" cols={2}>
        {N("xp", "XP")}{N("heroPoints", "Hero Points")}
      </Section>
      <Section title="Summary of Character">{T("summary", "Summary", true)}</Section>

      <QuickRoller onRoll={(e) => doRoll("Roll", e)} />

      <div className="row wrap sheetActions">
        <button className="btn ghost" onClick={duplicate}>Duplicate</button>
        <button className="btn primary" onClick={exportOne}>Share / Email</button>
        {c.portrait && <button className="btn ghost" onClick={() => update({ portrait: "" })}>Remove picture</button>}
        <button className="btn ghost dangerText" onClick={remove}>Delete sheet</button>
      </div>
      {sharing && <ShareDialog payload={payloadForCharacter(game, latest.current)} close={() => setSharing(false)} />}
    </div>
  );
}

function Section({ title, cols, children }: { title: string; cols?: number; children: ReactNode }) {
  return (
    <section className="card section">
      <h2>{title}</h2>
      <div className={cols ? "fields" : ""} style={cols ? ({ "--cols": cols } as React.CSSProperties) : undefined}>{children}</div>
    </section>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="field">
      <span className="fieldLabel">{label}</span>
      {children}
    </label>
  );
}

/** A number box that lets you clear it while typing. */
function NumInput({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const [text, setText] = useState(String(value));
  useEffect(() => { if (Number(text) !== value) setText(String(value)); }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <input
      className="input num"
      inputMode="numeric"
      value={text}
      onChange={(e) => {
        const t = e.target.value.replace(/[^\d-]/g, "");
        setText(t);
        const n = parseInt(t, 10);
        if (!isNaN(n)) onChange(n);
      }}
      onBlur={() => { if (isNaN(parseInt(text, 10))) { setText("0"); onChange(0); } }}
    />
  );
}

function RowList<R extends { id: string }>(p: {
  rows: R[];
  onChange: (rows: R[]) => void;
  make: () => R;
  addLabel: string;
  render: (row: R, set: (patch: Partial<R>) => void) => ReactNode;
}) {
  return (
    <div className="rowList">
      {p.rows.map((r, i) => (
        <div key={r.id} className="listRow">
          {p.render(r, (patch) => p.onChange(p.rows.map((x) => (x.id === r.id ? { ...x, ...patch } : x))))}
          <div className="rowBtns">
            <button className="iconBtn" disabled={i === 0} aria-label="Move up" onClick={() => {
              const a = [...p.rows]; [a[i - 1], a[i]] = [a[i], a[i - 1]]; p.onChange(a);
            }}>↑</button>
            <button className="iconBtn" aria-label="Remove" onClick={() => p.onChange(p.rows.filter((x) => x.id !== r.id))}>✕</button>
          </div>
        </div>
      ))}
      <button className="btn ghost sm" onClick={() => p.onChange([...p.rows, p.make()])}>{p.addLabel}</button>
    </div>
  );
}

function QuickRoller({ onRoll }: { onRoll: (expr: string) => void }) {
  const [expr, setExpr] = useState("1d20");
  return (
    <section className="card section">
      <h2>Dice</h2>
      <div className="row wrap">
        {["d4", "d6", "d8", "d10", "d12", "d20", "d100"].map((d) => (
          <button key={d} className="btn ghost sm" onClick={() => onRoll(`1${d}`)}>{d}</button>
        ))}
      </div>
      <form className="row" onSubmit={(e) => { e.preventDefault(); onRoll(expr); }}>
        <input className="input grow" value={expr} onChange={(e) => setExpr(e.target.value)} placeholder="2d6 + 3" />
        <button className="btn primary">Roll</button>
      </form>
    </section>
  );
}
