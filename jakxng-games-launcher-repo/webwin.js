// Rules for the separate window a web game opens in. Pure Node (no Electron) so they can be tested.
const crypto = require('crypto');
const MAX_HTML = 40 * 1024 * 1024;

// Each uploaded web game gets its own address (jgl://w<hash>/), so its saves are kept apart from every other game.
const hostFor = id => 'w' + crypto.createHash('sha1').update(String(id)).digest('hex').slice(0, 14);

// What the launcher page may ask for: either a hosted link, or the game's own html text.
function validate(o) {
  const id = String((o && o.id) || '').slice(0, 80), title = String((o && o.title) || 'Game').slice(0, 120) || 'Game';
  const url = String((o && o.url) || ''), html = o && typeof o.html === 'string' ? o.html : null;
  if (!id) return { ok: false, message: 'This game could not be opened.' };
  if (url) {
    let u; try { u = new URL(url); } catch { return { ok: false, message: 'This game has a bad link.' }; }
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return { ok: false, message: 'This game has a bad link.' };
    return { ok: true, id, title, url: u.href, html: null };
  }
  if (html == null || !html.length) return { ok: false, message: 'This game could not be loaded.' };
  if (html.length > MAX_HTML) return { ok: false, message: 'This game file is too big to open here.' };
  return { ok: true, id, title, url: '', html };
}

// A web game window stays on its own pages. Anything else opens in the normal browser.
function navAllowed(target, game) {
  let t; try { t = new URL(target); } catch { return false; }
  if (game.url) { try { return t.origin === new URL(game.url).origin; } catch { return false; } }
  return t.protocol === 'jgl:' && t.hostname === game.host;
}

const errorPage = msg => 'data:text/html;charset=utf-8,' + encodeURIComponent(
  '<!doctype html><meta charset="utf-8"><title>Game</title><body style="margin:0;height:100vh;display:grid;place-content:center;background:#0b0b0e;color:#e8e8ee;font:16px system-ui,sans-serif;text-align:center"><div><h2 style="margin:0 0 8px">' +
  String(msg).replace(/[<>&]/g, '') + '</h2><p style="margin:0;color:#9a9aa6">Close this window and try again from the launcher.</p></div>');

module.exports = { hostFor, validate, navAllowed, errorPage, MAX_HTML };
