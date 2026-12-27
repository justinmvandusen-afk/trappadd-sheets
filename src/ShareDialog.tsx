import { useState } from "react";
import { canShareFile, emailWith, fileText, shareFile, type Mailer, type SharePayload } from "./share";
import { saveFile } from "./backup";
import { useUI } from "./ui";
import { Capacitor } from "@capacitor/core";

const MAILERS: { id: Mailer; label: string; color: string }[] = [
  { id: "gmail", label: "Gmail", color: "#ea4335" },
  { id: "yahoo", label: "Yahoo Mail", color: "#6001d2" },
  { id: "outlook", label: "Outlook", color: "#0a64c9" },
  { id: "mail", label: "Email app", color: "#7a6a62" },
];

/** Share a sheet or a game: the device's share menu with the file attached, or a new Gmail / Yahoo / Outlook email. */
export function ShareDialog({ payload, close }: { payload: SharePayload; close: () => void }) {
  const ui = useUI();
  const [sent, setSent] = useState<Mailer | null>(null);
  const canShare = canShareFile();
  const native = Capacitor.isNativePlatform();

  const share = async () => {
    const r = await shareFile(payload);
    if (r === "shared") close();
  };
  const email = async (m: Mailer) => {
    await emailWith(m, payload);
    setSent(m);
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(payload.readable);
      ui.toast("Copied. Paste it anywhere, like Discord or a text.");
    } catch {
      ui.toast("Couldn't copy on this device");
    }
  };

  return (
    <div className="overlay" onClick={close}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <button className="closeX" aria-label="Close" onClick={close}>×</button>
        <h3>Share “{payload.title}”</h3>
        <p className="muted sm">
          The file <strong>{payload.filename}</strong> has the sheet written out, and whoever gets it can open it in
          TrapPadd Sheets with <strong>Restore backup</strong>.
        </p>

        {canShare && (
          <button className="btn primary shareMain" onClick={share}>
            Share with file attached…
            <span className="shareSub">Gmail, Yahoo Mail, Outlook, Mail, Messages, AirDrop…</span>
          </button>
        )}

        <p className="fieldLabel" style={{ marginTop: 16 }}>{canShare ? "Or write a new email in" : "Write a new email in"}</p>
        <div className="mailGrid">
          {MAILERS.map((m) => (
            <button key={m.id} className="btn ghost mailBtn" onClick={() => email(m.id)}>
              <span className="mailDot" style={{ background: m.color }} />
              {m.label}
            </button>
          ))}
        </div>
        {sent && !native && (
          <p className="sm shareNote">
            The email opened in {MAILERS.find((m) => m.id === sent)!.label} with the sheet in the message, and
            <strong> {payload.filename}</strong> was saved to your Downloads. Drag it into the email (or click the
            📎 paperclip) to attach it.
          </p>
        )}
        {sent && native && (
          <p className="sm shareNote">
            The email has the sheet written in the message. To attach the file too, use <strong>Share with file attached</strong>.
          </p>
        )}

        <div className="row wrap" style={{ marginTop: 14 }}>
          <button className="btn ghost sm" onClick={copy}>Copy as text</button>
          {!native && (
            <button className="btn ghost sm" onClick={() => saveFile(payload.filename, fileText(payload))}>Save file only</button>
          )}
        </div>
      </div>
    </div>
  );
}
