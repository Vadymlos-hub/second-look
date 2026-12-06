// strip-ids.js — removes « · node <id>» from the element lines of screen passports. For the verifier's before/after copies:
// layer ids differ between the original and the working copy, so they would show as a change on every line.
// The «> fingerprint» lines are recomputed (part by part), so `node rules/check-spec.js` stays ✓ on the stripped files.
// Run from the pipeline root:  node rules/strip-ids.js <file.spec.md> [<file2.spec.md> …]
const fs = require('fs');
const files = process.argv.slice(2);
if (!files.length) { console.error('usage: node rules/strip-ids.js <file.spec.md> [...]'); process.exit(1); }
const ID = / · node I?[0-9]+:[0-9]+(?:;[0-9]+:[0-9]+)*$/;
// the same fingerprint as rules/screen-spec.js and rules/check-spec.js
const fingerprint = ls => { let sum = 0; for (const l of ls) { let h = 5381; const t = l.replace(/\s+$/, ''); for (let i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0; sum = (sum + h) >>> 0; } return `> fingerprint: ${ls.length} ${sum}`; };
for (const f of files) {
  const lines = fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n').split('\n');
  let part = [], removed = 0;
  const out = lines.map((l) => {
    if (/^\s*- /.test(l)) {
      const t = l.replace(/\s+$/, ''), s = t.replace(ID, '');
      if (s !== t) removed++;
      part.push(s);
      return s;
    }
    if (/^> fingerprint: \d+ \d+\s*$/.test(l)) { const fp = fingerprint(part); part = []; return fp; }
    return l;
  });
  fs.writeFileSync(f, out.join('\n'));
  console.log(`${f}: ${removed} layer id(s) removed`);
}
