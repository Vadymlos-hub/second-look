// rebind.js — a new project made from another project's kit: replaces the previous project's file, pages, product name
// and colour-token setup with this project's values in every kit file. /pipeline setup runs it in place of apply-config.js
// when pipeline.config.json has «rebind_from» (Second Look writes it when it creates a project from an existing kit).
// Run from the pipeline root:  node rules/rebind.js
// Reads «rebind_from» (the old values) and the new values of the same keys from pipeline.config.json; every new value
// must be set first. Prints how many replacements per key; then removes «rebind_from» from the config.
// Not touched: runs/, README*, log.md, task.md, tokens.md and pipeline.config.json itself.
const fs = require('fs'), path = require('path');
const cfgFile = 'pipeline.config.json';
const cfg = JSON.parse(fs.readFileSync(cfgFile, 'utf8'));
const old = cfg.rebind_from;
if (!old || typeof old !== 'object') { console.log('nothing to rebind (no rebind_from in pipeline.config.json)'); process.exit(0); }
const KEYS = ['FILE_KEY', 'KIT_PAGE_ID', 'KIT_FRAME_ID', 'VISUAL_PAGE_ID', 'PRODUCT', 'BOARD_URL', 'SEMANTIC_COLLECTION', 'COLOR_TOKENS'];
const missing = KEYS.filter((k) => old[k] && !cfg[k] && k !== 'BOARD_URL');
if (missing.length) { console.error('set these in pipeline.config.json first: ' + missing.join(', ')); process.exit(1); }

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// how each value is found: ids whole (12:34 not inside 312:345), names as whole words, the colour-token mode only
// where it stands as the mode (in a script and in the «color tokens of this file» lines)
const rules = {
  FILE_KEY: (v) => new RegExp(esc(v), 'g'),
  BOARD_URL: (v) => new RegExp(esc(v), 'g'),
  KIT_PAGE_ID: (v) => new RegExp(`(?<![\\d:])${esc(v)}(?![\\d])`, 'g'),
  KIT_FRAME_ID: (v) => new RegExp(`(?<![\\d:])${esc(v)}(?![\\d])`, 'g'),
  VISUAL_PAGE_ID: (v) => new RegExp(`(?<![\\d:])${esc(v)}(?![\\d])`, 'g'),
  PRODUCT: (v) => new RegExp(`(?<![\\w-])${esc(v)}(?![\\w-])`, 'g'),
  SEMANTIC_COLLECTION: (v) => new RegExp(`(?<![\\w/-])${esc(v)}(?!\\w)`, 'g'),   // also «Mapped-token», «⚠not Mapped»
  COLOR_TOKENS: (v) => new RegExp(`'${esc(v)}' === 'styles'|(?<=(?:[Cc]olor tokens of this file|color tokens are|color tokens|токени кольорів): \\*\\*)${esc(v)}(?=\\*\\*)|(?<=color tokens are \\*\\*)${esc(v)}(?=\\*\\*)`, 'g'),
};
const skipFiles = new Set(['README.md', 'README.uk.md', 'log.md', 'task.md', 'tokens.md', 'rebind.js', cfgFile]);
const files = [];
const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) { if (!['runs', 'node_modules', '.git', 'screens'].includes(e.name)) walk(p); } else if (/\.(md|js|html|json)$/.test(e.name) && !skipFiles.has(e.name) && !(d === '.' && /^0\d_/.test(e.name))) files.push(p); } };
walk('.');
const counts = {};
for (const f of files) {
  let s = fs.readFileSync(f, 'utf8'); const before = s;
  for (const k of KEYS) {
    const from = old[k], to = cfg[k];
    if (!from || from === to || to === undefined || (k === 'BOARD_URL' && !to)) continue;
    const re = rules[k](String(from));
    s = s.replace(re, (m) => { counts[k] = (counts[k] || 0) + 1; return k === 'COLOR_TOKENS' && m.startsWith("'") ? `'${to}' === 'styles'` : String(to); });
  }
  if (s !== before) fs.writeFileSync(f, s);
}
for (const k of KEYS) if (old[k] && old[k] !== cfg[k]) console.log(`${k}: ${old[k]} → ${cfg[k] || '(empty)'} · ${counts[k] || 0} place(s)`);
delete cfg.rebind_from;
fs.writeFileSync(cfgFile, JSON.stringify(cfg, null, 2) + '\n');
console.log('rebind done');
