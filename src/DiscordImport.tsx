import { useMemo, useState } from "react";
import { db } from "./db";
import { BLANK_TEMPLATE, candidateToCharacter, findCharacters, readDiscordFile, splitTextIntoMessages, type Candidate } from "./discord";
import type { Game, Kind } from "./types";
import { useUI } from "./ui";

/** Turn Discord character posts (pasted, or from a channel export file) into sheets. No internet needed. */
export function DiscordImport({ game, defaultKind, close, done }: { game: Game; defaultKind: Kind; close: () => void; done: (n: number) => void }) {
  const ui = useUI();
  const [mode, setMode] = useState<"paste" | "file">("paste");
  const [text, setText] = useState("");
  const [fileInfo, setFileInfo] = useState<{ name: string; messages: number } | null>(null);
  const [cands, setCands] = useState<Candidate[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [kind, setKind] = useState<Kind>(defaultKind);
  const [busy, setBusy] = useState(false);

  const useFound = (found: Candidate[]) => {
    setCands(found);
    setPicked(new Set(found.map((c) => c.key)));
  };

  const readPaste = () => useFound(findCharacters(splitTextIntoMessages(text)));

  const pickExport = () => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json,.txt,.csv,.html,.htm,application/json,text/plain,text/csv,text/html";
    input.onchange = async () => {
      const f = input.files?.[0];
      if (!f) return;
      try {
        const msgs = readDiscordFile(f.name, await f.text());
        setFileInfo({ name: f.name, messages: msgs.length });
        useFound(findCharacters(msgs));
      } catch {
        ui.toast("Couldn't read that file");
      }
    };
    input.click();
  };

  const copyTemplate = async () => {
    try {
      await navigator.clipboard.writeText(BLANK_TEMPLATE);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = BLANK_TEMPLATE;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    ui.toast("Blank template copied. Paste it in Discord for your players.");
  };

  const runImport = async () => {
    if (!cands) return;
    setBusy(true);
    let n = 0;
    for (const c of cands.filter((c) => picked.has(c.key))) {
      await db.putCharacter(candidateToCharacter(c, game.id, kind));
      n++;
    }
    await db.putGame({ ...game, updatedAt: Date.now() });
    setBusy(false);
    done(n);
  };

  const toggle = (k: string) =>
    setPicked((p) => {
      const s = new Set(p);
      if (s.has(k)) s.delete(k); else s.add(k);
      return s;
    });

  const summary = useMemo(() => {
    if (!cands) return "";
    const src = mode === "file" && fileInfo ? `${fileInfo.messages} message${fileInfo.messages === 1 ? "" : "s"} read. ` : "";
    return `${src}${cands.length} character${cands.length === 1 ? "" : "s"} found.`;
  }, [cands, fileInfo, mode]);

  return (
    <div className="overlay" onClick={() => !busy && close()}>
      <div className="modal wide" onClick={(e) => e.stopPropagation()}>
        <button className="closeX" aria-label="Close" onClick={close}>×</button>
        <h3>Import from Discord</h3>
        <p className="muted sm">
          Character posts filled out with your group's template become sheets in <strong>{game.name}</strong>. Works without internet.
        </p>

        <div className="tabs slim">
          <button className={`tab ${mode === "paste" ? "on" : ""}`} onClick={() => { setMode("paste"); setCands(null); }}>Paste posts</button>
          <button className={`tab ${mode === "file" ? "on" : ""}`} onClick={() => { setMode("file"); setCands(null); }}>Channel export file</button>
        </div>

        {mode === "paste" ? (
          <>
            <p className="muted sm">
              In Discord, copy a character post (or several: drag-select them, or tap and hold → Copy Text on a phone) and paste it here.
            </p>
            <textarea
              className="input mono"
              rows={9}
              placeholder={"Name: Kael\nRace: Human\nHit Points: 18/20\nStrength: 3\nStealth: 2\nFeats:\n- Quick Draw - always acts first"}
              value={text}
              onChange={(e) => { setText(e.target.value); setCands(null); }}
            />
            <div className="row wrap" style={{ marginTop: 10 }}>
              <button className="btn primary" disabled={!text.trim()} onClick={readPaste}>Find characters</button>
              <button className="btn ghost sm" onClick={copyTemplate}>Copy blank template</button>
            </div>
          </>
        ) : (
          <>
            <p className="muted sm">
              Open a file saved from a whole channel: <strong>DiscordChatExporter</strong> (JSON, TXT, CSV or HTML), or
              <strong> messages.csv</strong> from Discord's "Request my data" download.
            </p>
            <div className="row wrap">
              <button className="btn primary" onClick={pickExport}>Choose export file…</button>
              {fileInfo && <span className="muted sm">{fileInfo.name}</span>}
            </div>
          </>
        )}

        {cands && (
          <div className="importResults">
            <p className="sm">{summary}</p>
            {cands.length === 0 ? (
              <p className="muted sm">
                Nothing looked like a filled-in character. A post needs a <em>Name:</em> line and a few other template lines
                (Race:, Hit Points:, Strength:…).
              </p>
            ) : (
              <>
                <ul className="candList">
                  {cands.map((c) => (
                    <li key={c.key}>
                      <label className="cand">
                        <input type="checkbox" checked={picked.has(c.key)} onChange={() => toggle(c.key)} />
                        <span className="candText">
                          <span className="candName">{c.values.name}</span>
                          <span className="muted sm">
                            {[c.author && `by ${c.author}`, c.values.race, c.values.faction, c.values.level != null && `Lvl ${c.values.level}`]
                              .filter(Boolean).join(" · ")}
                            {` · ${c.matched} fields`}
                          </span>
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
                <div className="row wrap">
                  <span className="sm muted">Import as</span>
                  <div className="seg">
                    <button className={kind === "character" ? "on" : ""} onClick={() => setKind("character")}>Characters</button>
                    <button className={kind === "pnpc" ? "on" : ""} onClick={() => setKind("pnpc")}>Playable NPCs</button>
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        <div className="row end">
          <button className="btn ghost" disabled={busy} onClick={close}>Cancel</button>
          <button className="btn primary" disabled={busy || !cands || picked.size === 0} onClick={runImport}>
            {busy ? "Importing…" : `Import${picked.size && cands ? ` ${picked.size} sheet${picked.size === 1 ? "" : "s"}` : ""}`}
          </button>
        </div>
      </div>
    </div>
  );
}
