// pack-kit.js — packs a folder into a .zip that unpacks the same on Windows, macOS and Linux
// (forward slashes in paths, UTF-8 names, hidden folders like .claude included, Unix file modes: .sh / .command executable). No PowerShell / tar needed — only Node.
// Usage:  node rules/pack-kit.js <folder> <out.zip> [--root <name inside the zip>]   (default root = the folder name)
// The old <out.zip> is replaced only after the new archive is fully written (written to <out.zip>.tmp first).
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const args = process.argv.slice(2);
const ri = args.indexOf('--root'); const rootName = ri >= 0 ? args.splice(ri, 2)[1] : null;
const [dir, out] = args;
if (!dir || !out || !fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) { console.error('usage: node rules/pack-kit.js <folder> <out.zip> [--root <name>]'); process.exit(1); }
const root = (rootName || path.basename(path.resolve(dir))).replace(/\\/g, '/');

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = b => { let c = 0xFFFFFFFF; for (const x of b) c = crcTable[(c ^ x) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
const dos = d => ({ time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date: ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate() });

const files = [];
(function walk(abs, rel) {
  for (const e of fs.readdirSync(abs, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const a = path.join(abs, e.name), r = rel ? rel + '/' + e.name : e.name;
    if (e.isDirectory()) walk(a, r); else if (e.isFile()) files.push([a, r]);
  }
})(path.resolve(dir), '');

const parts = [], central = []; let offset = 0;
for (const [abs, rel] of files) {
  const data = fs.readFileSync(abs), name = Buffer.from(root + '/' + rel, 'utf8');
  const deflated = zlib.deflateRawSync(data, { level: 9 }), useDeflate = deflated.length < data.length;
  const body = useDeflate ? deflated : data, crc = crc32(data), { time, date } = dos(fs.statSync(abs).mtime);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6); local.writeUInt16LE(useDeflate ? 8 : 0, 8);
  local.writeUInt16LE(time, 10); local.writeUInt16LE(date, 12); local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(body.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(name.length, 26); local.writeUInt16LE(0, 28);
  const cen = Buffer.alloc(46);
  cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE((3 << 8) | 20, 4); cen.writeUInt16LE(20, 6); cen.writeUInt16LE(0x0800, 8); cen.writeUInt16LE(useDeflate ? 8 : 0, 10);
  cen.writeUInt16LE(time, 12); cen.writeUInt16LE(date, 14); cen.writeUInt32LE(crc, 16); cen.writeUInt32LE(body.length, 20); cen.writeUInt32LE(data.length, 24);
  cen.writeUInt16LE(name.length, 28); cen.writeUInt32LE(offset, 42);
  // the file's mode (Unix): .sh / .command run by a double-click on a Mac; Windows ignores it
  cen.writeUInt32LE(((/\.(sh|command)$/i.test(rel) ? 0o100755 : 0o100644) << 16) >>> 0, 38);
  parts.push(local, name, body); central.push(cen, name);
  offset += 30 + name.length + body.length;
}
const cdir = Buffer.concat(central), end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(cdir.length, 12); end.writeUInt32LE(offset, 16);
fs.writeFileSync(out + '.tmp', Buffer.concat([...parts, cdir, end]));
fs.renameSync(out + '.tmp', out);
console.log(`${out}: ${files.length} files, ${fs.statSync(out).size} bytes, root «${root}/»`);
