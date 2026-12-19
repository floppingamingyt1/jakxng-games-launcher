// Games may only be installed on internal drives: not USB sticks / portable disks, memory cards or network shares.
const path = require('path'), { execFile } = require('child_process');
const EXTERNAL_BUS = /^(usb|1394|sd|mmc|sbp2|thunderbolt)$/i;
function run(cmd, args) {
  return new Promise((res, rej) => execFile(cmd, args, { timeout: 15000, windowsHide: true }, (e, out) => (e ? rej(e) : res(String(out)))));
}
/** -> { ok, reason }. `runner` and `platform` are only swapped in by tests. Anything we cannot prove internal is refused. */
async function isInternal(dir, { runner = run, platform = process.platform } = {}) {
  if (platform !== 'win32') return { ok: true };
  const root = path.win32.parse(String(dir || '')).root;
  if (!/^[A-Za-z]:\\$/.test(root)) return { ok: false, reason: 'Network folders cannot be used. Pick a folder on a drive inside this computer.' };
  const L = root[0].toUpperCase();
  const script = `$ErrorActionPreference='Stop'; $v=Get-Volume -DriveLetter '${L}'; $d=Get-Partition -DriveLetter '${L}' | Get-Disk; ConvertTo-Json -Compress @{dt=[string]$v.DriveType; bus=[string]$d.BusType}`;
  let info;
  try { info = JSON.parse(await runner('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script])); }
  catch { return { ok: false, reason: `Could not check that drive ${L}: is inside this computer, so it was not used.` }; }
  if (!info || info.dt !== 'Fixed') return { ok: false, reason: `Drive ${L}: is removable or a network drive. Games can only be installed on a drive inside this computer.` };
  if (EXTERNAL_BUS.test(String(info.bus || ''))) return { ok: false, reason: `Drive ${L}: is a portable (${String(info.bus).toUpperCase()}) drive. Games can only be installed on a drive inside this computer.` };
  return { ok: true };
}
module.exports = { isInternal, EXTERNAL_BUS };
