// archive-run.js — before a new run: copies the previous run's root files into runs/run-<NN>/ (copy, not move; nothing
// is deleted or overwritten). One plain `node` command on any OS — no cp / Copy-Item / mkdir chains to allow.
// Run from the pipeline root:  node rules/archive-run.js [NN]
// NN — the previous run's number (two digits); without it, the last «R<n>» stage in log.md.
// A file already in the archive with the same content is skipped; with other content the new copy gets «-2», «-3»… —
// both are kept. Prints what was copied.
const fs = require('fs'), path = require('path');
const FILES = ['01_ux_audit.md', '02_ui_audit.md', '03_triage_board.md', '04_triage.md', '05_changes.md', '06_verify.md'];

let nn = process.argv[2];
if (!nn) {
  const log = fs.existsSync('log.md') ? fs.readFileSync('log.md', 'utf8') : '';
  const runs = [...log.matchAll(/^\|[^|]*\|\s*R0*(\d+)\s/gm)].map((m) => +m[1]);
  if (!runs.length) { console.log('no earlier run in log.md — nothing to archive'); process.exit(0); }
  nn = String(Math.max(...runs));
}
if (!/^\d+$/.test(String(nn))) { console.error('usage: node rules/archive-run.js [NN]  (NN — the previous run number)'); process.exit(1); }
const dir = path.join('runs', `run-${String(+nn).padStart(2, '0')}`);

const present = FILES.filter((f) => fs.existsSync(f));
if (!present.length) { console.log(`nothing to archive (no run files in the root) → ${dir}`); process.exit(0); }
fs.mkdirSync(dir, { recursive: true });
const done = [];
for (const f of present) {
  const data = fs.readFileSync(f);
  // the same content under this name or an earlier «-2», «-3» → already archived
  const ext = path.extname(f), base = f.slice(0, -ext.length);
  const names = [f]; for (let k = 2; fs.existsSync(path.join(dir, `${base}-${k}${ext}`)); k++) names.push(`${base}-${k}${ext}`);
  const same = names.find((n) => fs.existsSync(path.join(dir, n)) && Buffer.compare(fs.readFileSync(path.join(dir, n)), data) === 0);
  if (same) { done.push(`${f} (already there)`); continue; }
  const dst = fs.existsSync(path.join(dir, f)) ? path.join(dir, `${base}-${names.length + 1}${ext}`) : path.join(dir, f);
  fs.copyFileSync(f, dst);
  done.push(`${f} → ${dst.split(path.sep).join('/')}`);
}
console.log(`archived to ${dir.split(path.sep).join('/')}:\n  ` + done.join('\n  '));
