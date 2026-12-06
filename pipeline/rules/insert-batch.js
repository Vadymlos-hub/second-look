// insert-batch.js — inserts an executor batch log into 05_changes.md (without loading it into the orchestrator's context).
// Run from the pipeline root:  node rules/insert-batch.js runs/run-NN/exec/batch-<k>.md <k>
// - table rows (lines starting with «|») → appended to the end of the «## Done» table;
// - note lines that start with «Needed in the original» / «Потрібно в оригіналі» (optionally after «- » or «**») → into «## Needed in the original»;
// - note lines that start with «Needed in the library» / «Потрібно в бібліотеці» → into «## Needed in the library» (library mode);
// - note lines that start with «Noticed, not touched» / «Помічено, не чіпав» → into «## Noticed, not touched»;
// - other non-empty lines → notes «> Batch k: …» before «## Needed in the original».
const fs = require('fs');
const [, , file, k] = process.argv;
if (!file || !k) { console.error('usage: node rules/insert-batch.js <batch-file> <k>'); process.exit(1); }
const p = '05_changes.md'; let s = fs.readFileSync(p, 'utf8');
const b = fs.readFileSync(file, 'utf8').trim().split(/\r?\n/);
// also drops an item-ID prefix: «- UI-01: Needed in the original: …» counts like «Needed in the original: …» (the ID is kept in the text)
const strip = l => { const s = l.replace(/^\s*[-*]\s*/, '').replace(/\*\*/g, ''); const m = s.match(/^([A-Z]{2}(?:-[A-Z])?-\d+[a-z]?)\s*[:—-]\s*((?:Needed in the original|Потрібно в оригіналі|Needed in the library|Потрібно в бібліотеці|Noticed, not touched|Помічено, не чіпав)[\s\S]*)$/i); return m ? m[2].replace(/:\s*/, ': ' + m[1] + ' — ') : s; };
const isNeeded = l => /^(Needed in the original|Потрібно в оригіналі)/i.test(strip(l));
const isNoticed = l => /^(Noticed, not touched|Помічено, не чіпав)/i.test(strip(l));
const isLibrary = l => /^(Needed in the library|Потрібно в бібліотеці)/i.test(strip(l));
const rows = b.filter(l => l.startsWith('|'));
const needed = b.filter(l => !l.startsWith('|') && isNeeded(l)).map(l => `- (batch ${k}) ${strip(l).replace(/^(Needed in the original|Потрібно в оригіналі)[^:]*:\s*/i, '').replace(/\*\*/g, '')}`);
const library = b.filter(l => !l.startsWith('|') && isLibrary(l)).map(l => `- (batch ${k}) ${strip(l).replace(/^(Needed in the library|Потрібно в бібліотеці)[^:]*:\s*/i, '').replace(/\*\*/g, '')}`);
const noticed = b.filter(l => !l.startsWith('|') && isNoticed(l)).map(l => `- (batch ${k}) ${strip(l).replace(/^(Noticed, not touched|Помічено, не чіпав)[^:]*:\s*/i, '').replace(/\*\*/g, '')}`);
const notes = b.filter(l => l.trim() && !l.startsWith('|') && !isNeeded(l) && !isNoticed(l) && !isLibrary(l)).map(l => `> Batch ${k}: ${l.trim()}`);
const i = s.indexOf('## Done'); if (i < 0) throw new Error('no «## Done» section in 05_changes.md');
const sep = s.indexOf('|---', i); let j = s.indexOf('\n', sep) + 1;
while (s[j] === '|') j = s.indexOf('\n', j) + 1;
s = s.slice(0, j) + (rows.length ? rows.join('\n') + '\n' : '') + s.slice(j);
if (notes.length) { const q = s.indexOf('## Needed in the original'); const at = q < 0 ? s.length : q; s = s.slice(0, at) + notes.join('\n') + '\n\n' + s.slice(at); }
// append a list to a section: replace the «- …» placeholder or add after the last line of the section
function addTo(head, items) {
  if (!items.length) return;
  let a = s.indexOf(head); if (a < 0) { s = s.trimEnd() + `\n\n${head}\n` + items.join('\n') + '\n'; return; }
  let e = s.indexOf('\n## ', a + head.length); if (e < 0) e = s.length;
  let sec = s.slice(a, e).replace(/^- …\s*$/m, '').trimEnd();
  s = s.slice(0, a) + sec + '\n' + items.join('\n') + '\n' + (e < s.length ? '\n' : '') + s.slice(e).replace(/^\n+/, '');
}
addTo('## Needed in the original', needed);
addTo('## Needed in the library', library);
addTo('## Noticed, not touched', noticed);
fs.writeFileSync(p, s);
console.log(`inserted ${rows.length} rows, ${notes.length} notes, ${needed.length} «needed in the original», ${library.length} «needed in the library», ${noticed.length} «noticed»`);
