// Launcher settings that live on this computer (not in the account). Pure Node so it can be tested on its own.
const fs = require('fs'), path = require('path');

const DEFAULTS = Object.freeze({
  startOnLogin: false,     // start the launcher when Windows starts (hidden in the tray)
  closeToTray: true,       // the window's X hides it to the tray instead of quitting
  notifyDone: true,        // desktop notification when a download finishes and the window is not in front
  trayHintShown: false     // the one-time "still running in the tray" note has been shown
});

const bool = (v, d) => (typeof v === 'boolean' ? v : d);
function normalize(o) {
  o = o && typeof o === 'object' ? o : {};
  const out = {}; for (const k of Object.keys(DEFAULTS)) out[k] = bool(o[k], DEFAULTS[k]);
  return out;
}
function load(file) {
  try { return normalize(JSON.parse(fs.readFileSync(file, 'utf8'))); } catch { return normalize(null); }   // missing or damaged: defaults
}
function save(file, s) {
  const tmp = file + '.tmp';
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(tmp, JSON.stringify(normalize(s), null, 2)); fs.renameSync(tmp, file);   // never leaves half a file
}
// Only known keys with real true/false values are accepted from the page.
function merge(cur, patch) {
  const out = { ...normalize(cur) };
  if (patch && typeof patch === 'object') for (const k of Object.keys(DEFAULTS)) if (typeof patch[k] === 'boolean') out[k] = patch[k];
  return out;
}
// Should the window's X hide it instead of closing? (false while the app is really quitting)
const shouldHideOnClose = ({ settings, quitting, hasTray }) => !!(hasTray && !quitting && settings && settings.closeToTray);
// Started by Windows at login (or with --hidden): stay in the tray and do not open the window.
const startsHidden = argv => Array.isArray(argv) && argv.includes('--hidden');

module.exports = { DEFAULTS, normalize, load, save, merge, shouldHideOnClose, startsHidden };
