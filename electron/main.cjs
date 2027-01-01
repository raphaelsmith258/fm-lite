// FM-Lite desktop shell: one window, saves in a SQLite database in Documents\FM-Lite\Saves, remembered window size.
const { app, BrowserWindow, Menu, ipcMain, dialog, shell, protocol, net } = require('electron');
const { pathToFileURL } = require('url');
const path = require('path');
const fs = require('fs');
const { SaveStore } = require('./storage.cjs');

// 3.2 rename to Gaffer: files and settings stay where they were, so nothing is lost.
app.setPath('userData', path.join(app.getPath('appData'), 'FM-Lite'));
if (!app.requestSingleInstanceLock()) app.quit();

const savesDir = () => path.join(app.getPath('documents'), 'FM-Lite', 'Saves');
const exportsDir = () => path.join(app.getPath('documents'), 'FM-Lite');
const SAVE_FILES = { 'fm-lite:autosave': 'autosave.json', 'fm-lite:manual': 'manual-save.json' };
const fileFor = (key) => path.join(savesDir(), SAVE_FILES[key] || `${String(key).replace(/[^a-z0-9-]/gi, '_')}.json`);
const windowStateFile = () => path.join(app.getPath('userData'), 'window.json');

// 2.47: your own graphics (badges, faces, competition logos) from Documents\FM-Lite\Graphics. The game only reads
// them; nothing ships with FM-Lite. Served to the page through the read-only fmgfx:// scheme.
const graphicsDir = () => path.join(app.getPath('documents'), 'FM-Lite', 'Graphics');
const GFX_KINDS = { badges: 'Badges', faces: 'Faces', competitions: 'Competitions' };
const GFX_EXT = /\.(png|jpe?g|webp|gif|svg)$/i;
const GFX_README = `Gaffer graphics folder
=======================

Put your own images here and Gaffer shows them in the game. Name each file after what it shows:

  Badges\\Manchester United.png        club badges, by club name (as in the game)
  Faces\\Marcus Rashford.png           player faces, by player name
  Competitions\\Premier League.png     competition logos, by competition name (FA Cup.png, Champions League.png...)

PNG, JPG, WEBP, GIF or SVG. Subfolders are fine (graphics packs often use them). Accents and capitals don't matter.
If two players share a name, add the club: "Danilo (Juventus).png".

After adding files, use Game menu > Graphics > Reload, or restart Gaffer.
These images stay on your PC: they are not part of the game and are never uploaded anywhere.
`;
function ensureGraphicsDir() {
  try {
    Object.values(GFX_KINDS).forEach((sub) => ensureDir(path.join(graphicsDir(), sub)));
    const readme = path.join(graphicsDir(), 'README.txt');
    if (!fs.existsSync(readme)) fs.writeFileSync(readme, GFX_README);
  } catch (e) { /* read-only Documents: graphics simply stay off */ }
}
/** Every image under each graphics subfolder (relative paths), up to 30,000 per kind. */
function scanGraphics() {
  const out = { dir: graphicsDir() };
  Object.entries(GFX_KINDS).forEach(([kind, sub]) => {
    const root = path.join(graphicsDir(), sub);
    const files = [];
    const walk = (dir, rel, depth) => {
      if (depth > 4 || files.length >= 30000) return;
      let entries = [];
      try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return; }
      entries.forEach((en) => {
        if (en.isDirectory()) walk(path.join(dir, en.name), rel ? `${rel}/${en.name}` : en.name, depth + 1);
        else if (GFX_EXT.test(en.name)) files.push(rel ? `${rel}/${en.name}` : en.name);
      });
    };
    walk(root, '', 0);
    out[kind] = files;
  });
  return out;
}
protocol.registerSchemesAsPrivileged([{ scheme: 'fmgfx', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
const dbFile = () => path.join(savesDir(), 'fm-lite-saves.db');
let store = null;
/** Opened on first use; older JSON save files are imported automatically. */
const saves = () => store || (store = new SaveStore(dbFile(), fileFor));

function ensureDir(dir) { fs.mkdirSync(dir, { recursive: true }); }

/** Writes atomically. The autosave also keeps a backup copy at most every 10 minutes. */
function writeSave(key, text) {
  ensureDir(savesDir());
  const file = fileFor(key);
  try {
    if (key === 'fm-lite:autosave' && fs.existsSync(file)) {
      const bak = path.join(savesDir(), 'autosave-backup.json');
      const bakAge = fs.existsSync(bak) ? Date.now() - fs.statSync(bak).mtimeMs : Infinity;
      if (bakAge > 10 * 60 * 1000) fs.copyFileSync(file, bak);
    }
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, text, 'utf8');
    fs.renameSync(tmp, file);
    return true;
  } catch (e) {
    return false;
  }
}

function readWindowState() {
  try { return JSON.parse(fs.readFileSync(windowStateFile(), 'utf8')); } catch (e) { return { width: 1440, height: 900, maximized: true }; }
}

function createWindow() {
  const st = readWindowState();
  const win = new BrowserWindow({
    width: st.width || 1440,
    height: st.height || 900,
    x: st.x,
    y: st.y,
    minWidth: 1100,
    minHeight: 680,
    title: 'Gaffer',
    backgroundColor: '#020617',
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });
  if (st.maximized) win.maximize();
  win.once('ready-to-show', () => win.show());
  win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));

  // Never navigate away from the game or open popups; links go to the normal browser.
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e) => e.preventDefault());

  const saveState = () => {
    try {
      const b = win.getNormalBounds();
      fs.writeFileSync(windowStateFile(), JSON.stringify({ ...b, maximized: win.isMaximized() }));
    } catch (e) { /* not critical */ }
  };
  win.on('close', saveState);

  const menu = Menu.buildFromTemplate([
    { label: 'File', submenu: [
      { label: 'Open Saves Folder', click: () => { ensureDir(savesDir()); shell.openPath(savesDir()); } },
      { label: 'Open Graphics Folder', click: () => { ensureGraphicsDir(); shell.openPath(graphicsDir()); } },
      { type: 'separator' },
      { role: 'quit', label: 'Exit' },
    ] },
    { label: 'View', submenu: [
      { role: 'togglefullscreen', label: 'Full Screen' },
      { type: 'separator' },
      { role: 'zoomIn', label: 'Bigger Text' },
      { role: 'zoomOut', label: 'Smaller Text' },
      { role: 'resetZoom', label: 'Normal Size' },
      { type: 'separator' },
      { role: 'reload', label: 'Reload' },
    ] },
    { label: 'Help', submenu: [
      { label: 'About Gaffer', click: () => dialog.showMessageBox(win, { type: 'info', title: 'Gaffer', message: `Gaffer ${app.getVersion()}`, detail: `Your saves are in:\n${dbFile()}\n\nTip: press Alt to show this menu, F11 for full screen.` }) },
    ] },
  ]);
  Menu.setApplicationMenu(menu);
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
  });
  return win;
}

ipcMain.on('fm:read-save-sync', (e, key) => {
  try { e.returnValue = saves().get(key); } catch (err) { e.returnValue = null; }
});
ipcMain.on('fm:has-save-sync', (e, key) => { try { e.returnValue = saves().has(key); } catch (err) { e.returnValue = false; } });
ipcMain.handle('fm:write-save', (e, key, text) => { try { return saves().set(key, text); } catch (err) { return writeSave(key, text); } });
ipcMain.handle('fm:list-saves', () => { try { return saves().list(); } catch (err) { return []; } });
ipcMain.handle('fm:open-saves-folder', () => { ensureDir(savesDir()); return shell.openPath(savesDir()); });
ipcMain.handle('fm:graphics-index', () => { ensureGraphicsDir(); return scanGraphics(); });
ipcMain.handle('fm:open-graphics-folder', () => { ensureGraphicsDir(); return shell.openPath(graphicsDir()); });
ipcMain.handle('fm:save-file-dialog', async (e, filename, text) => {
  ensureDir(exportsDir());
  const win = BrowserWindow.fromWebContents(e.sender);
  const r = await dialog.showSaveDialog(win, { defaultPath: path.join(exportsDir(), filename), filters: [{ name: 'Gaffer file', extensions: ['json'] }] });
  if (r.canceled || !r.filePath) return 'declined';
  try { fs.writeFileSync(r.filePath, text, 'utf8'); return 'saved'; } catch (err) { return 'failed'; }
});

ipcMain.handle('fm:save-binary-dialog', async (e, filename, base64) => {
  ensureDir(exportsDir());
  const win = BrowserWindow.fromWebContents(e.sender);
  const ext = path.extname(filename).replace('.', '') || 'xlsx';
  const r = await dialog.showSaveDialog(win, { defaultPath: path.join(exportsDir(), filename), filters: [{ name: ext === 'xlsx' ? 'Excel workbook' : 'File', extensions: [ext] }] });
  if (r.canceled || !r.filePath) return 'declined';
  try { fs.writeFileSync(r.filePath, Buffer.from(String(base64), 'base64')); return 'saved'; } catch (err) { return 'failed'; }
});

app.on('second-instance', () => {
  const [win] = BrowserWindow.getAllWindows();
  if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
});
// 2.46: automatic updates. The installed app checks GitHub Releases (raphaelsmith258/fm-lite) when it starts and
// every 3 hours, downloads a new version in the background and offers to restart. Saves live in Documents, so an
// update never touches them. Skipped when running from source (npm run start).
function startAutoUpdates() {
  if (!app.isPackaged) return;
  let autoUpdater;
  try { ({ autoUpdater } = require('electron-updater')); } catch (e) { return; }
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true; // "Later" still installs it the next time you close the game
  autoUpdater.on('update-downloaded', async (info) => {
    const win = BrowserWindow.getAllWindows()[0];
    const { response } = await dialog.showMessageBox(win, {
      type: 'info',
      buttons: ['Restart and update', 'Later'],
      defaultId: 0,
      cancelId: 1,
      title: 'Gaffer update',
      message: `Gaffer ${info.version} is ready`,
      detail: 'Restart now to use the new version, or it will be installed the next time you close Gaffer. Your saves are kept.',
    });
    if (response === 0) setImmediate(() => autoUpdater.quitAndInstall());
  });
  autoUpdater.on('error', () => {}); // offline or GitHub unreachable: try again later
  const check = () => autoUpdater.checkForUpdates().catch(() => {});
  check();
  setInterval(check, 3 * 60 * 60 * 1000);
}

app.whenReady().then(() => {
  ensureGraphicsDir();
  // fmgfx://<badges|faces|competitions>/<relative path>: images inside the graphics folder only.
  protocol.handle('fmgfx', (req) => {
    try {
      const u = new URL(req.url);
      const sub = GFX_KINDS[u.hostname];
      const rel = decodeURIComponent(u.pathname).replace(/^\/+/, '');
      if (!sub || !GFX_EXT.test(rel)) return new Response('', { status: 404 });
      const root = path.join(graphicsDir(), sub);
      const full = path.resolve(root, rel);
      if (!full.startsWith(root + path.sep)) return new Response('', { status: 403 });
      return net.fetch(pathToFileURL(full).toString());
    } catch (e) { return new Response('', { status: 404 }); }
  });
  createWindow();
  startAutoUpdates();
});
app.on('window-all-closed', () => app.quit());
app.on('will-quit', () => { if (store) store.close(); });
