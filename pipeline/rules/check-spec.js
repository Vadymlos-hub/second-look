// check-spec.js — checks that a saved screen passport is an exact copy of what rules/screen-spec.js returned.
// Run from the pipeline root:  node rules/check-spec.js <file.spec.md> [<file2.spec.md> …]
// screen-spec.js ends every passport (and every A/B part) with «> fingerprint: <lines> <sum>». This script recomputes the
// fingerprint from the element lines of the saved file (lines starting with «- » after indentation) and compares it with the
// sum of the fingerprint lines. Exit 0 = all files match; exit 1 = a mismatch (retake that passport — do not edit it by hand).
const fs = require('fs');
const files = process.argv.slice(2);
if (!files.length) { console.error('usage: node rules/check-spec.js <file.spec.md> [...]'); process.exit(1); }
let bad = 0;
for (const f of files) {
  const text = fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
  const lines = text.split('\n').filter(l => /^\s*- /.test(l));
  let sum = 0;
  for (const l of lines) { let h = 5381; const t = l.replace(/\s+$/, ''); for (let i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0; sum = (sum + h) >>> 0; }
  const fps = [...text.matchAll(/^> fingerprint: (\d+) (\d+)\s*$/gm)];
  if (!fps.length) { console.log(`✗ ${f}: no fingerprint line (passport taken by an old script or the line was dropped)`); bad++; continue; }
  const want = fps.reduce((a, m) => ({ n: a.n + +m[1], s: (a.s + +m[2]) >>> 0 }), { n: 0, s: 0 });
  if (want.n === lines.length && want.s === sum) console.log(`✓ ${f}: ${lines.length} lines`);
  else { console.log(`✗ ${f}: expected ${want.n} lines / ${want.s}, file has ${lines.length} lines / ${sum} — the passport was not copied exactly, retake it`); bad++; }
}
process.exit(bad ? 1 : 0);
