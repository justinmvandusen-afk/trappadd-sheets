import { Capacitor } from "@capacitor/core";

/** The published TrapPadd Sheets site; its version.json says which version is newest. */
export const SITE = "https://justinmvandusen-afk.github.io/trappadd-sheets/";
const RELEASES = "https://github.com/justinmvandusen-afk/trappadd-sheets/releases/latest/download/";

export const APP_VERSION: string = __APP_VERSION__;

export type Platform = "web" | "android" | "ios" | "windows";
export function platform(): Platform {
  const p = Capacitor.getPlatform();
  if (p === "android" || p === "ios") return p;
  if (/Electron/i.test(navigator.userAgent)) return "windows";
  return "web";
}

/** 1 if a is newer than b, -1 if older, 0 if the same. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split(".").map((n) => parseInt(n, 10) || 0), pb = b.split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) > (pb[i] ?? 0) ? 1 : -1;
  }
  return 0;
}

export interface UpdateCheck { current: string; latest: string; newer: boolean; published?: string }

/** Asks the TrapPadd site for the newest version. The only time the app goes online, and only when asked. */
export async function checkForUpdates(): Promise<UpdateCheck> {
  const onSite = platform() === "web" && location.href.startsWith(SITE);
  const url = `${onSite ? "./" : SITE}version.json?t=${Date.now()}`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12000);
  let res: Response;
  try {
    res = await fetch(url, { cache: "no-store", signal: ctrl.signal });
  } catch {
    throw new Error("Couldn't reach the TrapPadd site. Check that this device is online, then try again.");
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) throw new Error("The TrapPadd site didn't answer. Try again in a bit.");
  const j = (await res.json()) as { version?: string; published?: string };
  const latest = String(j.version ?? "0");
  return { current: APP_VERSION, latest, newer: compareVersions(latest, APP_VERSION) > 0, published: j.published };
}

/** Web / home-screen app: fetch the new version into the offline cache, then reload into it. */
export async function updateWebApp(): Promise<void> {
  const reg = await navigator.serviceWorker?.getRegistration?.();
  if (reg) {
    await reg.update().catch(() => {});
    const next = reg.installing ?? reg.waiting;
    if (next) {
      await new Promise<void>((resolve) => {
        const done = () => resolve();
        navigator.serviceWorker.addEventListener("controllerchange", done, { once: true });
        next.addEventListener("statechange", () => { if (next.state === "activated") done(); });
        setTimeout(done, 15000);
      });
    }
  }
  location.reload();
}

export const downloads = {
  android: `${RELEASES}TrapPadd-Sheets.apk`,
  windows: `${RELEASES}TrapPadd-Sheets-Windows.zip`,
  page: `${SITE}download.html`,
};

/** Open a link outside the app: the phone apps hand it to the system browser, the PC app to the default browser. */
export function openExternal(url: string) {
  if (Capacitor.isNativePlatform()) location.href = url;
  else window.open(url, "_blank", "noopener");
}
