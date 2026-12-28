// The only bridge between the game and the PC: saves (SQLite database), exports and the saves folder.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('fmDesktop', {
  isDesktop: true,
  readSaveSync: (key) => ipcRenderer.sendSync('fm:read-save-sync', key),
  hasSaveSync: (key) => ipcRenderer.sendSync('fm:has-save-sync', key),
  writeSave: (key, text) => ipcRenderer.invoke('fm:write-save', key, text),
  listSaves: () => ipcRenderer.invoke('fm:list-saves'),
  storage: 'sqlite',
  saveFileDialog: (filename, text) => ipcRenderer.invoke('fm:save-file-dialog', filename, text),
  saveBinaryDialog: (filename, base64) => ipcRenderer.invoke('fm:save-binary-dialog', filename, base64),
  openSavesFolder: () => ipcRenderer.invoke('fm:open-saves-folder'),
  graphicsIndex: () => ipcRenderer.invoke('fm:graphics-index'), // 2.47: your own badges, faces, logos
  openGraphicsFolder: () => ipcRenderer.invoke('fm:open-graphics-folder'),
});
