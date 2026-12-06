// log.js — appends one row to log.md with the REAL current time (the orchestrator never types the time itself).
// Run from the pipeline root:
//   node rules/log.js "<stage, e.g. R04 S3>" "<who>" "<what was decided / done>" "<what's next>" "[pause reason, default —]"
// Prints the row it wrote. Never edits old rows. A «|» inside a field is replaced with «/» so the table stays intact.
const fs = require('fs');
let args = process.argv.slice(2);
// Git Bash on Windows turns an argument that starts with «/» (e.g. «/pipeline new») into a disk path («C:/Program Files/Git/pipeline new»).
// Undo it: the Git root is known from EXEPATH (…\Git\bin or …\Git\usr\bin).
if (process.env.MSYSTEM && process.env.EXEPATH) {
  const root = process.env.EXEPATH.replace(/\\/g, '/').replace(/\/(usr\/)?bin\/?$/i, '/');
  args = args.map(a => a.toLowerCase().startsWith(root.toLowerCase()) ? '/' + a.slice(root.length) : a);
}
if (args.length < 4) { console.error('usage: node rules/log.js "<stage>" "<who>" "<what>" "<next>" ["<pause>"]'); process.exit(1); }
const d = new Date(), p = n => String(n).padStart(2, '0');
const time = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
const cell = s => String(s || '').replace(/\r?\n/g, ' ').replace(/\|/g, '/').trim() || '—';
const row = `| ${time} | ${[args[0], args[1], args[2], args[3], args[4] || '—'].map(cell).join(' | ')} |`;
if (!fs.existsSync('log.md')) { console.error('log.md not found — run from the pipeline root'); process.exit(1); }
const t = fs.readFileSync('log.md', 'utf8');
fs.appendFileSync('log.md', (t.endsWith('\n') ? '' : '\n') + row + '\n');
console.log(row);
