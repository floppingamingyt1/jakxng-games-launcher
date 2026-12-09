// The only things the page is allowed to ask the app to do.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('jakxngApp', {
  isApp: true,
  info: () => ipcRenderer.invoke('jgl:info'),
  openFolder: which => ipcRenderer.invoke('jgl:openFolder', which),   // 'root' | 'games' | 'captures'
  installed: () => ipcRenderer.invoke('jgl:installed'),
  games: {
    install: o => ipcRenderer.invoke('jgl:games:install', o),          // {id,title,version,entry,builds:[{kind,name,size,sha256}],token}
    cancel: id => ipcRenderer.invoke('jgl:games:cancel', id),
    play: o => ipcRenderer.invoke('jgl:games:play', o),                // {id, auth:{userId,username,accessToken}}
    running: () => ipcRenderer.invoke('jgl:games:running'),
    setAuth: a => ipcRenderer.invoke('jgl:games:auth', a),
    onClosed: cb => { const f = (_e, p) => cb(p); ipcRenderer.on('jgl:games:closed', f); return () => ipcRenderer.removeListener('jgl:games:closed', f); },
    uninstall: id => ipcRenderer.invoke('jgl:games:uninstall', id),
    onProgress: cb => { const f = (_e, p) => cb(p); ipcRenderer.on('jgl:games:progress', f); return () => ipcRenderer.removeListener('jgl:games:progress', f); }
  },
  auth: {
    verified: user => ipcRenderer.invoke('jgl:auth:verified', user),   // {uid, name} after the server confirmed the login
    cleared: () => ipcRenderer.invoke('jgl:auth:cleared'),
    status: online => ipcRenderer.invoke('jgl:auth:status', !!online)
  },
  toggleFullscreen: () => ipcRenderer.invoke('jgl:fullscreen')
});
