/* Captures gallery for the desktop app. Opens from the account menu; shows pictures saved in the Captures folder. */
(function () {
  'use strict';
  const api = window.jakxngApp && window.jakxngApp.captures;
  if (!api) { window.jglCaptures = { open() {} }; return; }

  const css = `
#jglcap{position:fixed;inset:0;z-index:9000;background:rgba(8,8,12,.86);backdrop-filter:blur(10px);display:flex;flex-direction:column;color:var(--tx,#f2f2f5);font-family:inherit}
#jglcap[hidden]{display:none}
#jglcap .cp-top{display:flex;align-items:center;gap:12px;padding:18px 26px;flex-wrap:wrap}
#jglcap h2{margin:0;font-size:22px;font-weight:800;margin-right:auto}
#jglcap button{font:inherit;color:inherit;cursor:pointer}
#jglcap .cp-b{background:var(--s2,#2a2a30);border:0;border-radius:999px;padding:9px 16px;font-weight:600;font-size:14px}
#jglcap .cp-b:hover,#jglcap .cp-chip:hover{filter:brightness(1.2)}
#jglcap .cp-b.dg{background:#7a1f2b}
#jglcap .cp-chips{display:flex;gap:8px;padding:0 26px 14px;flex-wrap:wrap}
#jglcap .cp-chip{background:var(--s1,#1c1c21);border:1px solid var(--line,#33333b);border-radius:999px;padding:6px 14px;font-size:13px}
#jglcap .cp-chip.on{background:#fff;color:#111;border-color:#fff}
#jglcap .cp-grid{flex:1;overflow:auto;padding:4px 26px 26px;display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:14px;align-content:start}
#jglcap .cp-it{position:relative;border:0;padding:0;border-radius:14px;overflow:hidden;background:var(--s1,#1c1c21);aspect-ratio:16/9;text-align:left}
#jglcap .cp-it img,#jglcap .cp-it video{width:100%;height:100%;object-fit:cover;display:block}
#jglcap .cp-it span{position:absolute;left:0;right:0;bottom:0;padding:22px 10px 8px;background:linear-gradient(transparent,rgba(0,0,0,.75));font-size:12px;line-height:1.3}
#jglcap .cp-it:focus-visible,#jglcap .cp-it:hover{outline:3px solid #fff}
#jglcap .cp-empty{grid-column:1/-1;text-align:center;opacity:.7;padding:80px 20px;font-size:15px}
#jglcap .cp-lb{position:absolute;inset:0;background:rgba(0,0,0,.92);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:20px}
#jglcap .cp-lb[hidden]{display:none}
#jglcap .cp-lb img,#jglcap .cp-lb video{max-width:94%;max-height:72vh;border-radius:10px}
#jglcap .cp-cap{font-size:14px;opacity:.85}
#jglcap .cp-row{display:flex;gap:10px;flex-wrap:wrap;justify-content:center}`;
  const st = document.createElement('style'); st.textContent = css; (document.head || document.documentElement).appendChild(st);

  const el = document.createElement('div');
  el.id = 'jglcap'; el.hidden = true; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Captures');
  el.innerHTML = '<div class="cp-top"><h2>Captures</h2><button class="cp-b" data-a="folder">Open captures folder</button><button class="cp-b" data-a="close">Close</button></div>' +
    '<div class="cp-chips" id="jglcapChips"></div><div class="cp-grid" id="jglcapGrid"></div>' +
    '<div class="cp-lb" id="jglcapLb" hidden></div>';
  if (document.body) document.body.appendChild(el); else document.addEventListener('DOMContentLoaded', () => document.body.appendChild(el));
  const $ = s => el.querySelector(s);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  let items = [], game = '', cur = null;
  const when = t => { try { return new Date(t).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }); } catch { return ''; } };

  function paint() {
    const games = [...new Set(items.map(i => i.game))].sort();
    if (game && !games.includes(game)) game = '';
    $('#jglcapChips').innerHTML = games.length > 1
      ? ['', ...games].map(g => `<button class="cp-chip${g === game ? ' on' : ''}" data-g="${esc(g)}">${g ? esc(g) : 'All'}</button>`).join('') : '';
    const shown = items.filter(i => !game || i.game === game);
    $('#jglcapGrid').innerHTML = shown.length
      ? shown.map(i => `<button class="cp-it" data-u="${esc(i.url)}" title="${esc(i.file)}">${i.kind === 'video' ? `<video src="${esc(i.url)}" muted preload="metadata"></video>` : `<img src="${esc(i.url)}" alt="" loading="lazy">`}<span>${esc(i.game)}<br>${esc(when(i.time))}</span></button>`).join('')
      : '<div class="cp-empty">No captures yet.<br>Press F12 while you play to take a screenshot.</div>';
  }
  async function load() { try { items = (await api.list()) || []; } catch { items = []; } paint(); }

  function showLb(it) {
    cur = it; const lb = $('#jglcapLb');
    lb.innerHTML = (it.kind === 'video' ? `<video src="${esc(it.url)}" controls autoplay></video>` : `<img src="${esc(it.url)}" alt="">`) +
      `<div class="cp-cap">${esc(it.game)} - ${esc(when(it.time))}</div>` +
      '<div class="cp-row"><button class="cp-b" data-a="reveal">Show in folder</button><button class="cp-b dg" data-a="del">Delete</button><button class="cp-b" data-a="back">Back</button></div>';
    lb.hidden = false;
  }
  const hideLb = () => { $('#jglcapLb').hidden = true; $('#jglcapLb').innerHTML = ''; cur = null; };
  function close() { el.hidden = true; hideLb(); document.removeEventListener('keydown', onKey, true); }
  function onKey(e) { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (cur) hideLb(); else close(); } }

  el.addEventListener('click', async e => {
    const g = e.target.closest('[data-g]'); if (g) { game = g.dataset.g; paint(); return; }
    const u = e.target.closest('[data-u]'); if (u) { const it = items.find(i => i.url === u.dataset.u); if (it) showLb(it); return; }
    const a = e.target.closest('[data-a]'); if (!a) return;
    const act = a.dataset.a;
    if (act === 'close') close();
    else if (act === 'back') hideLb();
    else if (act === 'folder') { try { window.jakxngApp.openFolder('captures'); } catch {} }
    else if (act === 'reveal' && cur) api.reveal(cur.game, cur.file);
    else if (act === 'del' && cur) {
      if (a.dataset.sure !== '1') { a.dataset.sure = '1'; a.textContent = 'Press again to delete'; return; }
      const it = cur; hideLb(); await api.remove(it.game, it.file); await load();
    }
  });

  api.onAdded(it => { if (it) { items = [it, ...items.filter(x => x.url !== it.url)]; if (!el.hidden) paint(); } });

  window.jglCaptures = {
    open() { el.hidden = false; document.addEventListener('keydown', onKey, true); load(); const b = el.querySelector('[data-a="close"]'); if (b) b.focus(); },
    close
  };
})();
