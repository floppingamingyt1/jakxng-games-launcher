// What the pre-screen page can do: receive what to show, and tell the launcher what the player chose. Nothing else.
const { contextBridge, ipcRenderer } = require('electron');
const on = ch => cb => { ipcRenderer.on(ch, (_e, v) => cb(v)); };
contextBridge.exposeInMainWorld('jglPre', {
  onInit: on('jgl:pre:init'), onState: on('jgl:pre:state'), onProblem: on('jgl:pre:problem'),
  ready: () => ipcRenderer.send('jgl:pre:ready'),
  choose: c => ipcRenderer.send('jgl:pre:choose', String(c)),
  cancel: () => ipcRenderer.send('jgl:pre:cancel')
});
