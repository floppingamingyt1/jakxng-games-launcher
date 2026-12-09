const zlib = require('zlib'), http = require('http'), crypto = require('crypto');
const { crcUpdate } = require('../zip');
// entries: [{name, data, method?, flags?, unixMode?}]
function makeZip(entries) {
  const parts = [], cd = []; let off = 0;
  for (const e of entries) {
    const name = Buffer.from(e.name, 'utf8'), data = Buffer.from(e.data || ''), isDir = e.name.endsWith('/');
    const method = e.method ?? (isDir ? 0 : 8), comp = method === 8 ? zlib.deflateRawSync(data) : data, crc = crcUpdate(0, data);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(e.flags || 0, 6); lh.writeUInt16LE(method, 8); lh.writeUInt32LE(e.crc ?? crc, 14); lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(e.usize ?? data.length, 22); lh.writeUInt16LE(name.length, 26);
    parts.push(lh, name, comp);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(e.unixMode ? 0x031e : 20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(e.flags || 0, 8); c.writeUInt16LE(method, 10); c.writeUInt32LE(e.crc ?? crc, 16); c.writeUInt32LE(comp.length, 20); c.writeUInt32LE(e.usize ?? data.length, 24); c.writeUInt16LE(name.length, 28); c.writeUInt32LE((e.unixMode || 0) * 65536 >>> 0, 38); c.writeUInt32LE(off, 42);
    cd.push(c, name); off += 30 + name.length + comp.length;
  }
  const cdBuf = Buffer.concat(cd), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(cdBuf.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, cdBuf, end]);
}
const sha = b => crypto.createHash('sha256').update(b).digest('hex');

// Fake "Worker + file host". /download -> 302 -> other origin /f/<name> (supports Range).
async function fileServer(files, { cutAfter = 0, status = null } = {}) {
  const seen = { auth: [], fileAuth: [], ranges: [], hits: 0 }; let cuts = cutAfter ? 1 : 0;
  const srv = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/download') {
      seen.hits++; seen.auth.push(req.headers.authorization || '');
      if (status) { res.writeHead(status.code, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ error: status.error })); }
      const name = [...Object.keys(files)].find(n => n.includes(u.searchParams.get('file'))) || Object.keys(files)[0];
      res.writeHead(302, { location: `http://localhost:${srv.address().port}/f/${name}` }); return res.end();
    }
    const m = /^\/f\/(.+)$/.exec(u.pathname); const buf = m && files[decodeURIComponent(m[1])];
    if (!buf) { res.writeHead(404); return res.end(); }
    seen.fileAuth.push(req.headers.authorization || ''); seen.ranges.push(req.headers.range || '');
    let start = 0; const r = /bytes=(\d+)-/.exec(req.headers.range || ''); if (r) start = +r[1];
    if (start >= buf.length) { res.writeHead(416); return res.end(); }
    const body = buf.subarray(start);
    res.writeHead(r ? 206 : 200, { 'content-length': body.length, ...(r ? { 'content-range': `bytes ${start}-${buf.length - 1}/${buf.length}` } : {}) });
    if (cuts && !r) { cuts--; res.write(body.subarray(0, cutAfter)); return setTimeout(() => res.destroy(), 30); }
    res.end(body);
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${srv.address().port}`, seen, close: () => new Promise(r => srv.close(r)) };
}
module.exports = { makeZip, sha, fileServer };
