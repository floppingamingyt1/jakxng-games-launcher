// Launcher settings that live on this computer (not in the account). Pure Node so it can be tested on its own.
const fs = require('fs'), path = require('path');

const DEFAULTS = Object.freeze({
  startOnLogin: false,     // start the launcher when Windows starts (hidden in the tray)
  closeToTray: true,       // the window's X hides it to the tray instead of quitting
  autoUpdateGames: false,  // when the launcher opens, update installed games that have a newer version
  notifyDone: true,        // desktop notification when a download finishes and the window is not in front
  trayHintShown: false,    // the one-time "still running in the tray" note has been shown
  prescreenSeconds: 0      // admin testing: the least time the launch pre-screen stays up, in seconds (0 = as long as the launch takes)
});
const MAX_PRESCREEN_SECONDS = 30;

const bool = (v, d) => (typeof v === 'boolean' ? v : d);
/** A whole number of seconds from 0 to 30. Anything else (text, NaN, a missing value) keeps the fallback. */
function seconds(v, d) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return d;
  return Math.max(0, Math.min(MAX_PRESCREEN_SECONDS, Math.round(v)));
}
const kind = k => (typeof DEFAULTS[k] === 'number' ? seconds : bool);
function normalize(o) {
  o = o && typeof o === 'object' ? o : {};
  const out = {}; for (const k of Object.keys(DEFAULTS)) out[k] = kind(k)(o[k], DEFAULTS[k]);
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
// Only known keys with a value of the right kind are accepted from the page (true/false, or a number for the pre-screen time).
function merge(cur, patch) {
  const out = { ...normalize(cur) };
  if (patch && typeof patch === 'object') for (const k of Object.keys(DEFAULTS)) {
    if (typeof DEFAULTS[k] === 'number') { if (typeof patch[k] === 'number' && Number.isFinite(patch[k])) out[k] = seconds(patch[k], out[k]); }
    else if (typeof patch[k] === 'boolean') out[k] = patch[k];
  }
  return out;
}
// Should the window's X hide it instead of closing? (false while the app is really quitting)
const shouldHideOnClose = ({ settings, quitting, hasTray }) => !!(hasTray && !quitting && settings && settings.closeToTray);
// Started by Windows at login (or with --hidden): stay in the tray and do not open the window.
const startsHidden = argv => Array.isArray(argv) && argv.includes('--hidden');

module.exports = { DEFAULTS, MAX_PRESCREEN_SECONDS, seconds, normalize, load, save, merge, shouldHideOnClose, startsHidden };
