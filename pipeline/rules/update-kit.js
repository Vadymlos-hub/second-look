// update-kit.js — updates an installed pipeline to a newer starter kit WITHOUT touching your own data.
// Run from the root of your installed pipeline:  node rules/update-kit.js --from <path to the new starter-kit folder> [--dry]
// (first time, if your copy has no update-kit.js yet:  node <new kit>/rules/update-kit.js --from <new kit>)
//
// Copies the ENGINE from the kit: the orchestrator (.claude/skills/pipeline), the agents (.claude/agents), the scripts (rules/*.js),
// the Ukrainian rule templates (rules/uk/), the triage board (triage-board/triage.html), verify_prompt.md and the READMEs —
// and substitutes your values from pipeline.config.json into the copied files only.
// NEVER touches your data: pipeline.config.json, CLAUDE.md, task.md, tokens.md, rules/ux-rules.md, rules/ui-rules.md, log.md, triage-board/theme.html,
// runs/, screens/, token-map.json, rules/figma-vars.json, rules/ui-kit*, and anything else that is not in the engine list.
// Before overwriting, the old engine files are copied to runs/kit-backup-<date_time>/ (nothing is deleted).
// New config keys that appeared in the kit are added to your pipeline.config.json with the kit's default values (existing values are kept).
// If triage-board/theme.html exists (your product's colors and fonts for the board), it is applied to the new board.
// After an update: if the triage board changed, republish it (/pipeline asks you to; the board URL stays the same).
const fs = require('fs'), path = require('path');
const args = process.argv.slice(2);
const fromIdx = args.indexOf('--from'); const dry = args.includes('--dry');
if (fromIdx < 0 || !args[fromIdx + 1]) { console.error('usage: node rules/update-kit.js --from <path to the starter-kit folder> [--dry]'); process.exit(1); }
const KIT = path.resolve(args[fromIdx + 1]), HERE = process.cwd();
if (KIT === HERE) { console.error('Run it from your installed pipeline, not from the kit folder itself.'); process.exit(1); }
if (!fs.existsSync(path.join(KIT, '.claude/skills/pipeline/SKILL.md'))) { console.error('Not a starter kit: ' + KIT); process.exit(1); }
if (!fs.existsSync(path.join(HERE, 'pipeline.config.json'))) { console.error('No pipeline.config.json here — run /pipeline setup first (or run from your pipeline folder).'); process.exit(1); }

const list = (dir, re) => fs.existsSync(path.join(KIT, dir)) ? fs.readdirSync(path.join(KIT, dir)).filter(f => re.test(f)).map(f => dir + '/' + f) : [];
const ENGINE = [
  '.claude/skills/pipeline/SKILL.md',
  ...list('.claude/agents', /\.md$/),
  ...list('rules', /\.js$/),
  ...list('rules/uk', /\.md$/),
  'triage-board/triage.html', 'verify_prompt.md', 'README.md', 'README.uk.md',
].filter(f => fs.existsSync(path.join(KIT, f)));

// config: add new keys from the kit (keep existing values)
const cfgPath = path.join(HERE, 'pipeline.config.json');
const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
const kitCfg = JSON.parse(fs.readFileSync(path.join(KIT, 'pipeline.config.json'), 'utf8'));
const added = [];
const merge = (dst, src, pre) => { for (const [k, v] of Object.entries(src)) { if (k === 'screens') continue; if (!(k in dst)) { dst[k] = v; added.push(pre + k); } else if (v && typeof v === 'object' && !Array.isArray(v) && dst[k] && typeof dst[k] === 'object') merge(dst[k], v, pre + k + '.'); } };
merge(cfg, kitCfg, '');
const keys = Object.keys(cfg).filter(k => typeof cfg[k] === 'string' && /^[A-Z_]+$/.test(k) && cfg[k]);
const subst = s => { for (const k of keys) s = s.split('{{' + k + '}}').join(cfg[k]); return s; };

// optional product theme for the triage board: triage-board/theme.html with «<!-- HEAD -->» (font tags) and «<!-- CSS -->» (:root tokens)
function applyTheme(html) {
  const tf = path.join(HERE, 'triage-board/theme.html'); if (!fs.existsSync(tf)) return html;
  const t = fs.readFileSync(tf, 'utf8'); const hi = t.indexOf('<!-- HEAD -->'), ci = t.indexOf('<!-- CSS -->');
  if (hi < 0 || ci < 0) { console.log('triage-board/theme.html has no «<!-- HEAD -->» / «<!-- CSS -->» markers — theme not applied'); return html; }
  const head = t.slice(hi + 13, ci).trim(), css = t.slice(ci + 12).trim();
  html = html.replace(/(<!-- THEME-HEAD:START[^\n]*-->\n)[\s\S]*?(<!-- THEME-HEAD:END -->)/, (m, a, b) => a + head + '\n' + b);
  html = html.replace(/(\/\* THEME:START[^\n]*\*\/\n)[\s\S]*?(\/\* THEME:END \*\/)/, (m, a, b) => a + css + '\n' + b);
  return html;
}
const _d = new Date(), _p = n => String(n).padStart(2, '0');
const stamp = `${_d.getFullYear()}-${_p(_d.getMonth() + 1)}-${_p(_d.getDate())}_${_p(_d.getHours())}-${_p(_d.getMinutes())}-${_p(_d.getSeconds())}`; // local date + time: two updates a day never overwrite each other's backup
const backup = path.join(HERE, 'runs', 'kit-backup-' + stamp);
const changed = [], same = [], fresh = [];
for (const f of ENGINE) {
  const src = path.join(KIT, f), dst = path.join(HERE, f);
  let text = fs.readFileSync(src, 'utf8');
  if (/\.(md|js|html)$/.test(f)) text = subst(text);
  if (f === 'triage-board/triage.html') text = applyTheme(text);
  const old = fs.existsSync(dst) ? fs.readFileSync(dst, 'utf8') : null;
  if (old === text) { same.push(f); continue; }
  (old === null ? fresh : changed).push(f);
  if (dry) continue;
  if (old !== null) { const b = path.join(backup, f); fs.mkdirSync(path.dirname(b), { recursive: true }); fs.writeFileSync(b, old); }
  fs.mkdirSync(path.dirname(dst), { recursive: true }); fs.writeFileSync(dst, text);
}
if (!dry && added.length) fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2) + '\n');
const left = [];
for (const f of [...changed, ...fresh]) { const t = fs.readFileSync(dry ? path.join(KIT, f) : path.join(HERE, f), 'utf8'); const m = (dry ? subst(t) : t).match(/\{\{[A-Z_]+\}\}/g) || []; const rest = [...new Set(m)].filter(x => !['{{RUN}}', '{{DATE}}', '{{ITEMS}}', '{{LANGUAGE}}'].includes(x)); if (rest.length) left.push(f + ': ' + rest.join(' ')); }
console.log(`${dry ? '[dry run] ' : ''}engine files: ${ENGINE.length} · updated ${changed.length} · new ${fresh.length} · unchanged ${same.length}`);
if (changed.length) console.log('updated: ' + changed.join(', '));
if (fresh.length) console.log('new: ' + fresh.join(', '));
if (added.length) console.log('new config keys (kit defaults): ' + added.join(', '));
if (!dry && (changed.length)) console.log('old versions saved to: ' + path.relative(HERE, backup));
if (left.length) console.log('NOT substituted (fill these keys in pipeline.config.json, then run again):\n' + left.join('\n'));
if ([...changed, ...fresh].includes('triage-board/triage.html')) console.log('The triage board changed — republish it to the same URL (BOARD_URL) so the page updates.');
console.log('Your data was not touched: pipeline.config.json values, CLAUDE.md, task.md, tokens.md, rules/ux-rules.md, rules/ui-rules.md, log.md, runs/, screens/.');
