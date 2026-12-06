// copy-ignore.js — carries the «> Ignore: …» header lines of a «before» passport into the «after» passport of the same screen,
// so the verifier also skips non-UI layers (cursor, decorative illustrations). Header only: element lines and the fingerprint are untouched,
// so `node rules/check-spec.js` stays ✓.
// Run from the pipeline root:  node rules/copy-ignore.js <before.spec.md> <after.spec.md> [<before2> <after2> …]
const fs = require('fs');
const a = process.argv.slice(2);
if (!a.length || a.length % 2) { console.error('usage: node rules/copy-ignore.js <before.spec.md> <after.spec.md> […]'); process.exit(1); }
for (let i = 0; i < a.length; i += 2) {
  const ign = fs.readFileSync(a[i], 'utf8').split('\n').filter(l => /^> Ignore:/.test(l));
  const lines = fs.readFileSync(a[i + 1], 'utf8').split('\n');
  const add = ign.filter(l => !lines.includes(l));
  if (!add.length) { console.log(`${a[i + 1]}: nothing to add`); continue; }
  const at = lines.findIndex(l => l.startsWith('- '));
  if (at < 0) { console.error(`${a[i + 1]}: no element lines — not a passport?`); process.exitCode = 1; continue; }
  lines.splice(at, 0, ...add, '');
  fs.writeFileSync(a[i + 1], lines.join('\n'));
  console.log(`${a[i + 1]}: +${add.length} Ignore line(s)`);
}
