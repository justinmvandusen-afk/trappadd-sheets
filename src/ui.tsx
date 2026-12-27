import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

type Toast = { id: number; text: string; big?: string };
type ConfirmReq = { title: string; body?: string; ok: string; danger?: boolean; resolve: (v: boolean) => void };
type PromptReq = { title: string; value: string; ok: string; resolve: (v: string | null) => void };

const Ctx = createContext<{
  toast: (text: string, big?: string) => void;
  confirm: (o: Omit<ConfirmReq, "resolve">) => Promise<boolean>;
  prompt: (o: Omit<PromptReq, "resolve">) => Promise<string | null>;
  popup: (emoji: string, text: string) => void;
} | null>(null);

export const useUI = () => useContext(Ctx)!;

export function UIProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [conf, setConf] = useState<ConfirmReq | null>(null);
  const [prm, setPrm] = useState<PromptReq | null>(null);
  const [pop, setPop] = useState<{ emoji: string; text: string } | null>(null);

  const toast = useCallback((text: string, big?: string) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-2), { id, text, big }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), big ? 4500 : 2600);
  }, []);
  const confirm = useCallback((o: Omit<ConfirmReq, "resolve">) => new Promise<boolean>((resolve) => setConf({ ...o, resolve })), []);
  const prompt = useCallback((o: Omit<PromptReq, "resolve">) => new Promise<string | null>((resolve) => setPrm({ ...o, resolve })), []);
  const popup = useCallback((emoji: string, text: string) => setPop({ emoji, text }), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (pop) setPop(null);
      if (conf) { conf.resolve(false); setConf(null); }
      if (prm) { prm.resolve(null); setPrm(null); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pop, conf, prm]);

  return (
    <Ctx.Provider value={{ toast, confirm, prompt, popup }}>
      {children}
      <div className="toasts">
        {toasts.map((t) => (
          <div key={t.id} className="toast">
            {t.big && <div className="toastBig">{t.big}</div>}
            <div>{t.text}</div>
          </div>
        ))}
      </div>
      {conf && (
        <div className="overlay" onClick={() => { conf.resolve(false); setConf(null); }}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3>{conf.title}</h3>
            {conf.body && <p className="muted">{conf.body}</p>}
            <div className="row end">
              <button className="btn ghost" onClick={() => { conf.resolve(false); setConf(null); }}>Cancel</button>
              <button className={`btn ${conf.danger ? "danger" : "primary"}`} onClick={() => { conf.resolve(true); setConf(null); }}>{conf.ok}</button>
            </div>
          </div>
        </div>
      )}
      {prm && <PromptModal req={prm} close={() => setPrm(null)} />}
      {pop && (
        <div className="overlay" onClick={() => setPop(null)}>
          <div className="modal center" onClick={(e) => e.stopPropagation()}>
            <button className="closeX" aria-label="Close" onClick={() => setPop(null)}>×</button>
            <div className="popEmoji">{pop.emoji}</div>
            <h2>{pop.text}</h2>
          </div>
        </div>
      )}
    </Ctx.Provider>
  );
}

function PromptModal({ req, close }: { req: PromptReq; close: () => void }) {
  const [v, setV] = useState(req.value);
  const done = (val: string | null) => { req.resolve(val); close(); };
  return (
    <div className="overlay" onClick={() => done(null)}>
      <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); if (v.trim()) done(v.trim()); }}>
        <h3>{req.title}</h3>
        <input className="input" autoFocus value={v} onChange={(e) => setV(e.target.value)} maxLength={120} />
        <div className="row end">
          <button type="button" className="btn ghost" onClick={() => done(null)}>Cancel</button>
          <button type="submit" className="btn primary" disabled={!v.trim()}>{req.ok}</button>
        </div>
      </form>
    </div>
  );
}
