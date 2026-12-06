// apply-config.js — substitutes values from pipeline.config.json into the pipeline files (in place of the {{…}} placeholders).
// Run from the pipeline root:  node rules/apply-config.js [--only KEY1,KEY2]
// --only: substitute just these keys (setup uses --only PRODUCT before publishing the triage board, so the page shows the product name).
// /pipeline setup runs it after filling the config. Safe to re-run, but after the first run the placeholders are gone:
// to change a value later, edit the files or restore them from the starter kit.
// {{RUN}}, {{DATE}}, {{ITEMS}}, {{LANGUAGE}} in verify_prompt.md are NOT config keys — fill-verify.js fills them on every run.
const fs = require('fs'), path = require('path');
const cfg = JSON.parse(fs.readFileSync('pipeline.config.json', 'utf8'));
// only UPPERCASE keys are substituted; the rest (language, board, verifier, source_of_truth, …) is read from the config at run time
const oi = process.argv.indexOf('--only'), only = oi > 0 ? new Set(String(process.argv[oi + 1] || '').split(',')) : null;
// BOARD_URL of a claude.ai board stays empty until the first triage: the board is published only when the first findings are ready
const pending = k => k === 'BOARD_URL' && !cfg[k] && cfg.board !== 'file';
const keys = Object.keys(cfg).filter(k => typeof cfg[k] === 'string' && /^[A-Z_]+$/.test(k) && (!only || only.has(k)) && !pending(k));
const empty = keys.filter(k => !cfg[k]); if (empty.length) { console.error('Empty keys in pipeline.config.json: ' + empty.join(', ')); process.exit(1); }
const skip = new Set(['README.md', 'README.uk.md', 'pipeline.config.json']);
const files = [];
const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) { if (!['runs', 'node_modules', '.git'].includes(e.name)) walk(p); } else if (/\.(md|js|html)$/.test(e.name) && !skip.has(e.name)) files.push(p); } };
walk('.');
let changed = 0; const left = [];
for (const f of files) {
  let s = fs.readFileSync(f, 'utf8'); const before = s;
  for (const k of keys) s = s.split('{{' + k + '}}').join(cfg[k]);
  if (s !== before) { fs.writeFileSync(f, s); changed++; }
  const m = s.match(/\{\{[A-Z_]+\}\}/g) || []; const rest = m.filter(x => !['{{RUN}}', '{{DATE}}', '{{ITEMS}}', '{{LANGUAGE}}'].includes(x) && !(x === 'https://claude.ai/artifact/second-look-example-board' && pending('BOARD_URL'))); if (rest.length && !only) left.push(f + ': ' + [...new Set(rest)].join(' '));
}
console.log(`files changed: ${changed}`);
console.log(left.length ? 'NOT substituted:\n' + left.join('\n') : 'All keys substituted.' + (pending('BOARD_URL') && !only ? ' (BOARD_URL — set at the first triage, when the board is published)' : ''));
