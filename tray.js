// What the tray icon shows: the menu and the hover text. Pure functions, so they can be tested without Electron.
const fmtSpeed = b => (b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB/s' : b >= 1024 ? Math.round(b / 1024) + ' KB/s' : '');
const pct = i => (i.total ? Math.min(100, Math.floor(i.done * 100 / i.total)) : 0);

/** @param items public download items ({title,status,done,total,speed,phase}) */
function tooltip(items, name = 'Jakxng Games Launcher') {
  const active = (items || []).find(i => i.status === 'active'), queued = (items || []).filter(i => i.status === 'queued').length;
  if (!active) return queued ? `${name}\n${queued} waiting to download` : name;
  const verb = active.phase === 'unpack' || active.phase === 'finish' ? 'Installing' : active.phase === 'verify' ? 'Checking' : active.phase === 'plan' ? 'Checking updates for' : 'Downloading';
  const sp = active.phase === 'download' || active.phase === 'delta' ? fmtSpeed(active.speed || 0) : '';
  const line = `${verb} ${active.title} ${active.phase === 'download' || active.phase === 'delta' ? pct(active) + '%' : ''}${sp ? ' · ' + sp : ''}`.replace(/\s+/g, ' ').trim();
  return `${name}\n${line}${queued ? `\n+${queued} waiting` : ''}`.slice(0, 127);   // Windows cuts tooltips at 127 characters
}

/** Electron menu template. `a` holds the actions: open, downloads, toggleStart, toggleTray, quit. */
function menuTemplate({ settings, items, loginSupported }, a) {
  const live = (items || []).filter(i => ['active', 'queued', 'paused'].includes(i.status));
  const dl = live.length ? `Downloads (${live.length})` : 'Downloads';
  return [
    { label: 'Open Jakxng Games Launcher', click: a.open },
    { label: dl, click: a.downloads },
    { type: 'separator' },
    { label: 'Start with Windows', type: 'checkbox', checked: !!settings.startOnLogin, enabled: !!loginSupported, click: a.toggleStart },
    { label: 'Keep running in the tray when closed', type: 'checkbox', checked: !!settings.closeToTray, click: a.toggleTray },
    { type: 'separator' },
    { label: 'Quit', click: a.quit }
  ];
}
module.exports = { tooltip, menuTemplate, fmtSpeed };
