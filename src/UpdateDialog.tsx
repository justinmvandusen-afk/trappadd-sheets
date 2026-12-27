import { useEffect, useState } from "react";
import { APP_VERSION, checkForUpdates, downloads, openExternal, platform, updateWebApp, type UpdateCheck } from "./updates";

/** "Check for updates": looks up the newest version and says what to do on this device. */
export function UpdateDialog({ close }: { close: () => void }) {
  const [state, setState] = useState<"checking" | "done" | "error" | "updating">("checking");
  const [result, setResult] = useState<UpdateCheck | null>(null);
  const [error, setError] = useState("");
  const plat = platform();

  const run = () => {
    setState("checking");
    checkForUpdates()
      .then((r) => { setResult(r); setState("done"); })
      .catch((e: Error) => { setError(e.message); setState("error"); });
  };
  useEffect(run, []);

  const update = async () => {
    if (plat === "web") {
      setState("updating");
      await updateWebApp();
    } else if (plat === "android") openExternal(downloads.android);
    else if (plat === "windows") openExternal(downloads.windows);
  };

  return (
    <div className="overlay" onClick={close}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <button className="closeX" aria-label="Close" onClick={close}>×</button>
        <h3>Check for updates</h3>
        <p className="muted sm">This version: <strong>{APP_VERSION}</strong></p>

        {state === "checking" && <p className="updState">Checking the TrapPadd site…</p>}
        {state === "updating" && <p className="updState">Updating… the app will reopen by itself.</p>}
        {state === "error" && (
          <>
            <p className="updState bad">{error}</p>
            <div className="row end"><button className="btn primary" onClick={run}>Try again</button></div>
          </>
        )}

        {state === "done" && result && !result.newer && (
          <p className="updState good">✓ You have the latest version ({result.current}).</p>
        )}

        {state === "done" && result && result.newer && (
          <>
            <p className="updState new">
              Version <strong>{result.latest}</strong> is available
              {result.published ? ` (published ${new Date(result.published).toLocaleDateString()})` : ""}.
            </p>
            {plat === "web" && (
              <>
                <p className="muted sm">Your sheets stay where they are. The app downloads the new version and reopens.</p>
                <div className="row end"><button className="btn primary" onClick={update}>Update now</button></div>
              </>
            )}
            {plat === "android" && (
              <>
                <p className="muted sm">
                  Tap <strong>Download update</strong>, open the file when it finishes and tap <strong>Update</strong>.
                  It installs over this one and keeps all your sheets.
                </p>
                <div className="row end"><button className="btn primary" onClick={update}>Download update</button></div>
              </>
            )}
            {plat === "windows" && (
              <>
                <p className="muted sm">
                  Download the new zip, close TrapPadd Sheets, and unzip it over the old folder (or anywhere, then use the
                  new <strong>TrapPadd Sheets.exe</strong>). Your sheets are kept: they're stored on this PC, not in the folder.
                </p>
                <div className="row end"><button className="btn primary" onClick={update}>Download update</button></div>
              </>
            )}
            {plat === "ios" && (
              <p className="muted sm">
                This copy was installed from the Mac. To update it, plug the iPad into the Mac mini and double-click
                <strong> ios-install.command</strong> in Documents → TrapPadd-Sheets. Your sheets are kept. (The home-screen
                web version from <strong>{downloads.page.replace("https://", "").replace("download.html", "")}</strong> updates itself.)
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
