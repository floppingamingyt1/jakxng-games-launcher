const assert = require('assert'); const { isInternal } = require('../drives');
const mk = o => async () => { if (o instanceof Error) throw o; return JSON.stringify(o); };
(async () => {
  const W = { platform: 'win32' };
  assert.equal((await isInternal('D:\\Games', { ...W, runner: mk({ dt: 'Fixed', bus: 'NVMe' }) })).ok, true);
  assert.equal((await isInternal('D:\\Games', { ...W, runner: mk({ dt: 'Fixed', bus: 'SATA' }) })).ok, true);
  for (const bus of ['USB', '1394', 'SD', 'MMC']) assert.equal((await isInternal('E:\\G', { ...W, runner: mk({ dt: 'Fixed', bus }) })).ok, false, bus);   // external HDDs report as Fixed on USB
  assert.equal((await isInternal('F:\\G', { ...W, runner: mk({ dt: 'Removable', bus: 'USB' }) })).ok, false);
  assert.equal((await isInternal('\\\\nas\\share\\G', { ...W, runner: mk({}) })).ok, false);
  assert.equal((await isInternal('Z:\\G', { ...W, runner: mk({ dt: 'Network', bus: '' }) })).ok, false);
  const r = await isInternal('E:\\G', { ...W, runner: mk(new Error('no powershell')) }); assert.equal(r.ok, false); assert.match(r.reason, /inside this computer/);   // cannot prove it: refuse
  assert.equal((await isInternal('/home/x', { platform: 'linux', runner: mk(new Error('x')) })).ok, true);
  console.log('drives: all passed');
})().catch(e => { console.error(e); process.exit(1); });
