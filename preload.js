// The only things the page is allowed to ask the app to do.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('jakxngApp', {
  isApp: true,
  info: () => ipcRenderer.invoke('jgl:info'),
  openFolder: which => ipcRenderer.invoke('jgl:openFolder', which),   // 'root' | 'games' | 'captures'
  installed: () => ipcRenderer.invoke('jgl:installed'),
  games: {
    play: o => ipcRenderer.invoke('jgl:games:play', o),                // {id, auth:{userId,username,accessToken}}
    running: () => ipcRenderer.invoke('jgl:games:running'),
    setAuth: a => ipcRenderer.invoke('jgl:games:auth', a),
    onClosed: cb => { const f = (_e, p) => cb(p); ipcRenderer.on('jgl:games:closed', f); return () => ipcRenderer.removeListener('jgl:games:closed', f); },
    uninstall: id => ipcRenderer.invoke('jgl:games:uninstall', id),
    openFolder: id => ipcRenderer.invoke('jgl:games:openFolder', id),
    shortcut: o => ipcRenderer.invoke('jgl:games:shortcut', o),
    pendingPlay: () => ipcRenderer.invoke('jgl:pendingPlay'),
    onPlayReq: cb => { const f = (_e, p) => cb(p); ipcRenderer.on('jgl:playReq', f); return () => ipcRenderer.removeListener('jgl:playReq', f); },
    verify: id => ipcRenderer.invoke('jgl:games:verify', id)                  // check the installed files against the saved list: {ok, clean, badCount, bad}
  },
  web: { play: o => ipcRenderer.invoke('jgl:web:play', o) },          // {id, title, url | html}: a web game in its own window
  libdirs: {                                                            // where games can be installed
    info: () => ipcRenderer.invoke('jgl:libdirs:info'),                // {default, dirs, free}
    choose: () => ipcRenderer.invoke('jgl:libdirs:choose'),            // folder picker -> {ok, dir, free}
    space: dir => ipcRenderer.invoke('jgl:libdirs:space', dir)
  },
  downloads: {                                                          // the download queue (one game at a time)
    add: o => ipcRenderer.invoke('jgl:downloads:add', o),              // {id,title,version,entry,builds:[{kind,name,size,sha256}],token,update}
    pause: id => ipcRenderer.invoke('jgl:downloads:pause', id),
    resume: id => ipcRenderer.invoke('jgl:downloads:resume', id),
    cancel: id => ipcRenderer.invoke('jgl:downloads:cancel', id),
    top: id => ipcRenderer.invoke('jgl:downloads:top', id),            // "download next"
    pauseAll: () => ipcRenderer.invoke('jgl:downloads:pauseAll'),
    resumeAll: () => ipcRenderer.invoke('jgl:downloads:resumeAll'),
    clearFinished: () => ipcRenderer.invoke('jgl:downloads:clearFinished'),
    retryOffline: () => ipcRenderer.invoke('jgl:downloads:retryOffline'),
    list: () => ipcRenderer.invoke('jgl:downloads:list'),
    onState: cb => { const f = (_e, p) => cb(p); ipcRenderer.on('jgl:downloads:state', f); return () => ipcRenderer.removeListener('jgl:downloads:state', f); },
    onDone: cb => { const f = (_e, p) => cb(p); ipcRenderer.on('jgl:downloads:done', f); return () => ipcRenderer.removeListener('jgl:downloads:done', f); }
  },
  settings: {                                                           // {startOnLogin, closeToTray, notifyDone, loginSupported, trayAvailable}
    get: () => ipcRenderer.invoke('jgl:settings:get'),
    set: patch => ipcRenderer.invoke('jgl:settings:set', patch),
    onChange: cb => { const f = (_e, p) => cb(p); ipcRenderer.on('jgl:settings:changed', f); return () => ipcRenderer.removeListener('jgl:settings:changed', f); }
  },
  onNav: cb => { const f = (_e, v) => cb(v); ipcRenderer.on('jgl:nav', f); return () => ipcRenderer.removeListener('jgl:nav', f); },   // the tray asks the page to open a view
  auth: {
    verified: user => ipcRenderer.invoke('jgl:auth:verified', user),   // {uid, name} after the server confirmed the login
    cleared: () => ipcRenderer.invoke('jgl:auth:cleared'),
    status: online => ipcRenderer.invoke('jgl:auth:status', !!online)
  },
  captures: {
    list: () => ipcRenderer.invoke('jgl:captures:list'),
    remove: (game, file) => ipcRenderer.invoke('jgl:captures:remove', game, file),
    reveal: (game, file) => ipcRenderer.invoke('jgl:captures:reveal', game, file),
    onAdded: cb => { const f = (_e, p) => cb(p); ipcRenderer.on('jgl:captures:added', f); return () => ipcRenderer.removeListener('jgl:captures:added', f); }
  },
  update: {
    state: () => ipcRenderer.invoke('jgl:update:state'),               // {state, current, version?, percent?} state: unsupported|idle|checking|downloading|ready|none|error
    check: () => ipcRenderer.invoke('jgl:update:check'),
    install: () => ipcRenderer.invoke('jgl:update:install'),           // {ok} or {ok:false, code:'game_running'|'not_ready'}
    onState: cb => { const f = (_e, p) => cb(p); ipcRenderer.on('jgl:update:state', f); return () => ipcRenderer.removeListener('jgl:update:state', f); }
  },
  prescreen: { preview: o => ipcRenderer.invoke('jgl:pre:preview', o) },   // admin testing: {art, title, seconds?, problem?} opens the pre-screen without launching
  perf: () => ipcRenderer.invoke('jgl:perf'),                           // admin readout: {readyMs, shownMs, memMB, procs}
  toggleFullscreen: () => ipcRenderer.invoke('jgl:fullscreen')
});
