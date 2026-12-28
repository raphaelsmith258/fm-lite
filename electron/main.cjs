// FM-Lite desktop shell: one window, saves in a SQLite database in Documents\FM-Lite\Saves, remembered window size.
const { app, BrowserWindow, Menu, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const { SaveStore } = require('./storage.cjs');

if (!app.requestSingleInstanceLock()) app.quit();

const savesDir = () => path.join(app.getPath('documents'), 'FM-Lite', 'Saves');
const exportsDir = () => path.join(app.getPath('documents'), 'FM-Lite');
const SAVE_FILES = { 'fm-lite:autosave': 'autosave.json', 'fm-lite:manual': 'manual-save.json' };
const fileFor = (key) => path.join(savesDir(), SAVE_FILES[key] || `${String(key).replace(/[^a-z0-9-]/gi, '_')}.json`);
const windowStateFile = () => path.join(app.getPath('userData'), 'window.json');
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
    title: 'FM-Lite',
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
      { label: 'About FM-Lite', click: () => dialog.showMessageBox(win, { type: 'info', title: 'FM-Lite', message: `FM-Lite ${app.getVersion()}`, detail: `Your saves are in:\n${dbFile()}\n\nTip: press Alt to show this menu, F11 for full screen.` }) },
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
ipcMain.handle('fm:save-file-dialog', async (e, filename, text) => {
  ensureDir(exportsDir());
  const win = BrowserWindow.fromWebContents(e.sender);
  const r = await dialog.showSaveDialog(win, { defaultPath: path.join(exportsDir(), filename), filters: [{ name: 'FM-Lite file', extensions: ['json'] }] });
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
      title: 'FM-Lite update',
      message: `FM-Lite ${info.version} is ready`,
      detail: 'Restart now to use the new version, or it will be installed the next time you close FM-Lite. Your saves are kept.',
    });
    if (response === 0) setImmediate(() => autoUpdater.quitAndInstall());
  });
  autoUpdater.on('error', () => {}); // offline or GitHub unreachable: try again later
  const check = () => autoUpdater.checkForUpdates().catch(() => {});
  check();
  setInterval(check, 3 * 60 * 60 * 1000);
}

app.whenReady().then(() => {
  createWindow();
  startAutoUpdates();
});
app.on('window-all-closed', () => app.quit());
app.on('will-quit', () => { if (store) store.close(); });
