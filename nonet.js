// "Play without the update" runs a game with no internet. The rule is a list of game windows whose web requests are
// cancelled. It is one list and one function so it can be tested without Electron: main.js hands the function to
// session.webRequest.onBeforeRequest, and only requests that come from a listed window are stopped. The launcher's
// own page, and the game's local files (jgl://), are never touched.
const BLOCK = ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*', 'ftp://*/*'];

function makeGuard() {
  const ids = new Set();
  return {
    add(id) { if (Number.isInteger(id)) ids.add(id); },
    remove(id) { ids.delete(id); },
    has(id) { return ids.has(id); },
    get size() { return ids.size; },
    handler(details, cb) { cb({ cancel: !!details && Number.isInteger(details.webContentsId) && ids.has(details.webContentsId) }); },
  };
}

module.exports = { makeGuard, BLOCK };
