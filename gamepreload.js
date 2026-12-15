// What a game running inside the launcher can see: that it is in the launcher, and who is playing.
const { contextBridge, ipcRenderer } = require('electron');
const id = (process.argv.find(a => a.startsWith('--jgl-game=')) || '').slice(11);
contextBridge.exposeInMainWorld('jakxngGame', {
  inLauncher: true,                                        // load the HD assets when this is true
  gameId: id,
  offline: process.argv.includes('--jgl-offline=1'),     // true when the player chose to play without the update: the game has no internet
  getAuth: () => ipcRenderer.invoke('jgl:game:getauth'),   // { userId, username, accessToken } or null
  onAuth: cb => { const f = (_e, a) => cb(a); ipcRenderer.on('jgl:game:auth', f); return () => ipcRenderer.removeListener('jgl:game:auth', f); },
});
