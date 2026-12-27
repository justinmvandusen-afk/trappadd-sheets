// TrapPadd Sheets desktop shell. Loads the app from the files bundled with it and blocks every
// network request, so nothing ever leaves this PC.
const { app, BrowserWindow, session, Menu, protocol, net, shell } = require("electron");
const path = require("path");
const { pathToFileURL } = require("url");

// The app is served from its own bundled files under app://sheets/ (a fixed address, so the sheets
// saved on this PC are always found again). This is local only: no network involved.
protocol.registerSchemesAsPrivileged([
  { scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } },
]);
const DIST = path.join(__dirname, "..", "dist");

app.setName("TrapPadd Sheets");
app.commandLine.appendSwitch("disable-component-update");
app.commandLine.appendSwitch("disable-background-networking");

function createWindow() {
  const win = new BrowserWindow({
    width: 1180,
    height: 860,
    minWidth: 380,
    minHeight: 500,
    backgroundColor: "#0c0908",
    title: "TrapPadd Sheets",
    icon: path.join(__dirname, "icon.png"),
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false },
  });
  // "Email with Gmail / Yahoo / Outlook" and mailto: open in the PC's own browser or mail app; the app itself stays offline.
  const external = (url) => /^(https:\/\/(mail\.google\.com|compose\.mail\.yahoo\.com|outlook\.live\.com|github\.com|[\w-]+\.github\.io)\/|mailto:)/.test(url);
  win.webContents.setWindowOpenHandler(({ url }) => { if (external(url)) shell.openExternal(url); return { action: "deny" }; });
  win.webContents.on("will-navigate", (e, url) => {
    if (url.startsWith("app://")) return;
    e.preventDefault();
    if (external(url)) shell.openExternal(url);
  });
  win.loadURL("app://sheets/index.html");
}

app.whenReady().then(() => {
  protocol.handle("app", (req) => {
    const rel = decodeURIComponent(new URL(req.url).pathname).replace(/^\/+/, "") || "index.html";
    const file = path.normalize(path.join(DIST, rel));
    if (!file.startsWith(DIST)) return new Response("Not found", { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });
  // Offline by design: only the app's own files may load.
  session.defaultSession.webRequest.onBeforeRequest((details, cb) => {
    // Only exception: "Check for updates" (when the user taps it) may read the version file on the TrapPadd site.
    const ok = /^(app|file|data|blob|devtools|chrome-extension):/.test(details.url) ||
      details.url.startsWith("https://justinmvandusen-afk.github.io/trappadd-sheets/version.json");
    cb({ cancel: !ok });
  });
  Menu.setApplicationMenu(null);
  createWindow();
  app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
