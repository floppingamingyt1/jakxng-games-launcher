// What happens on the pre-screen between pressing Play and the game window opening.
// Pure Node: main.js gives it the real window and the real file check, the tests give it fakes.
//
//   mode 'screen'  Initializing, Starting game
//   mode 'files'   Initializing, Checking game files (real progress), Starting game; a problem stops here and asks
//
// runLaunch() returns { action: 'start' } to open the game, { action: 'repair', bad } to fix files first,
// or { action: 'close' } when the player closed the pre-screen or chose Close.

const STEP_MS = 450;                                   // the first step stays up long enough to read
const wait = ms => new Promise(r => setTimeout(r, ms));

/** Turns the file check's progress messages into a single 0..1 fraction (the quick stat pass is the first 30%). */
function fraction(p) {
  if (!p || !p.total) return 0;
  const f = Math.max(0, Math.min(1, p.done / p.total));
  return p.phase === 'stat' ? f * 0.3 : 0.3 + f * 0.7;
}

/** How much longer the pre-screen has to stay up to reach the admin's testing time (0 when it has already been up that long). */
const remaining = (startedAt, seconds, now = Date.now()) => Math.max(0, Math.round((Number(seconds) || 0) * 1000 - (now - startedAt)));

/** Keeps the bar creeping toward the end (but never reaching it) for `ms`, then returns. Stops at once if the pre-screen is closed. */
async function holdFor({ ui, ms, signal, from = 86, to = 99, tick = 100 }) {
  const t0 = Date.now(), gone = () => !!(signal && signal.aborted);
  ui.state({ text: 'Starting game', pct: from });
  while (!gone()) {
    const left = ms - (Date.now() - t0); if (left <= 0) break;
    await wait(Math.min(tick, left));
    if (gone()) break;
    ui.state({ text: 'Starting game', pct: Math.min(to, from + Math.round((to - from) * Math.min(1, (Date.now() - t0) / ms))) });
  }
  return !gone();
}

/** The pre-screen shown for the admin's preview: the same three steps as a real launch, spread over the testing time. Nothing is launched. */
const previewMs = seconds => ((Number(seconds) || 0) > 0 ? Math.round(seconds * 1000) : 3000);
async function runPreview({ ui, seconds, signal, tick = 80 }) {
  const total = previewMs(seconds), t0 = Date.now(), gone = () => !!(signal && signal.aborted);
  ui.state({ text: 'Initializing', pct: 4 });
  while (!gone()) {
    const f = Math.min(1, (Date.now() - t0) / total);
    if (f >= 1) break;
    if (f < 0.15) ui.state({ text: 'Initializing', pct: 4 + Math.round(f / 0.15 * 6) });
    else if (f < 0.7) ui.state({ text: 'Checking game files', pct: 12 + Math.round((f - 0.15) / 0.55 * 68) });
    else ui.state({ text: 'Starting game', pct: 86 + Math.round((f - 0.7) / 0.3 * 13) });
    await wait(tick);
  }
  if (gone()) return { action: 'close' };
  ui.state({ text: 'Ready', pct: 100 });
  await wait(Math.min(450, tick * 5)); return { action: 'done' };
}
/** A made-up problem, for previewing the repair prompt. */
const sampleProblem = () => describeProblem({ ok: false, badCount: 3, missing: ['assets/maps/lobby.pak'], changed: ['game.js', 'data/operators.json'], bad: [] });

/** The words for a problem screen. Kept here so the wording is tested. */
function describeProblem(r) {
  const n = r.badCount || (r.bad ? r.bad.length : 0), m = (r.missing || []).length, c = (r.changed || []).length;
  const title = n === 1 ? 'A game file needs repairing' : 'Some game files need repairing';
  let what;                                                      // the lists are capped, so the split is only quoted when it adds up
  if (m + c !== n) what = `${n} file${n === 1 ? ' is' : 's are'} different from the installed version.`;
  else if (m && c) what = `${n} files: ${m} missing and ${c} changed.`;
  else if (m) what = `${n} file${n === 1 ? ' is' : 's are'} missing.`;
  else what = `${n} file${n === 1 ? ' has' : 's have'} changed.`;
  return { title, detail: `${what} Repair downloads just those files again.`, files: [...(r.missing || []), ...(r.changed || [])].slice(0, 6), more: Math.max(0, n - 6), actions: ['repair', 'play', 'close'] };
}

async function runLaunch({ mode, verify, ui, signal, stepMs = STEP_MS }) {
  const gone = () => !!(signal && signal.aborted);
  ui.state({ text: 'Initializing', pct: 4 });
  await wait(stepMs); if (gone()) return { action: 'close' };

  if (mode === 'files') {
    ui.state({ text: 'Checking game files', pct: 12 });
    let result = null;
    try {
      result = await verify(p => { ui.state({ text: 'Checking game files', pct: 12 + Math.round(fraction(p) * 68) }); });
    } catch (e) {
      if (gone() || (e && e.code === 'cancelled')) return { action: 'close' };
      console.error('launch check failed', e && e.message);                  // a broken check must never stop someone playing
    }
    if (gone()) return { action: 'close' };
    if (result && !result.ok) {
      const choice = await ui.problem(describeProblem(result));
      if (choice === 'repair') return { action: 'repair', bad: result.bad };
      if (choice !== 'play') return { action: 'close' };
    }
  }
  if (gone()) return { action: 'close' };
  ui.state({ text: 'Starting game', pct: 86 });
  return { action: 'start' };
}

// What the launcher page may hand over for the pre-screen. Anything unexpected becomes "off" or no picture.
const ART_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
const MAX_ART = 6 * 1024 * 1024;
const cleanArt = v => (typeof v === 'string' && v.length < MAX_ART && ART_RE.test(v) ? v : null);
const cleanMode = v => (v === 'screen' || v === 'files' ? v : 'off');

module.exports = { runLaunch, describeProblem, fraction, cleanArt, cleanMode, remaining, holdFor, previewMs, runPreview, sampleProblem, STEP_MS, MAX_ART };
