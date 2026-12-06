// tokens-import.js — reads tokens from the source of truth (not Figma) and compares them with Figma variables.
// Run from the pipeline root:
//   node rules/tokens-import.js <tokens file> [--figma rules/figma-vars.json] [--map token-map.json]
// Supports:
//   • W3C Design Tokens / Style Dictionary JSON: { "color": { "text": { "primary": { "$value": "#1A1A17", "$type": "color" } } } } (also "value"/"type");
//   • Tokens Studio JSON (several top-level sets, references "{color.base.blue}");
//   • CSS variables: --color-text-primary: #1a1a17; (.css / .scss files).
// What it does:
//   1) flattens all tokens into a «path → value» list (resolving references);
//   2) with --figma (Figma variables exported by rules/figma-vars.js) — matches tokens to variables by name
//      (ignoring case, dots, slashes, hyphens), honouring manual matches from --map;
//   3) writes: rules/tokens-source.json (flat list), token-map.json (matches; manual edits are kept),
//      and the «Source of truth» section in tokens.md (table «token → Figma variable → value in source / in Figma», ⚠ — drift).
const fs = require('fs'), path = require('path');
const [, , src, ...rest] = process.argv;
const opt = {}; for (let i = 0; i < rest.length; i += 2) opt[rest[i].replace(/^--/, '')] = rest[i + 1];
if (!src) { console.error('usage: node rules/tokens-import.js <tokens.json|tokens.css> [--figma rules/figma-vars.json] [--map token-map.json]'); process.exit(1); }
const raw = fs.readFileSync(src, 'utf8');
const flat = {};

if (/\.(s?css)$/i.test(src)) {
  for (const m of raw.matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)) flat[m[1].replace(/-/g, '.')] = { value: m[2].trim(), type: guessType(m[2].trim()) };
  for (const k in flat) { const v = /^var\(--([\w-]+)\)$/.exec(flat[k].value); if (v) flat[k].ref = v[1].replace(/-/g, '.'); }
} else {
  const json = JSON.parse(raw);
  const isToken = o => o && typeof o === 'object' && ('$value' in o || ('value' in o && typeof o.value !== 'object'));
  const walk = (o, p) => { for (const [k, v] of Object.entries(o)) { if (k.startsWith('$') && k !== '$value') continue; const np = p ? p + '.' + k : k; if (isToken(v)) flat[np] = { value: v.$value ?? v.value, type: v.$type ?? v.type ?? guessType(String(v.$value ?? v.value)) }; else if (v && typeof v === 'object') walk(v, np); } };
  // Tokens Studio: top-level sets (global, light…) + $themes/$metadata — set names are not added to the path
  const sets = Object.keys(json).filter(k => !k.startsWith('$'));
  const looksLikeSets = json.$metadata || json.$themes;
  if (looksLikeSets) for (const s of sets) walk(json[s], ''); else walk(json, '');
  for (const k in flat) { const v = /^\{([^}]+)\}$/.exec(String(flat[k].value)); if (v) flat[k].ref = v[1]; }
}
// resolve references
const resolve = (k, guard = 0) => { const t = flat[k]; if (!t) return null; if (t.ref && guard < 10) { const r = resolve(t.ref, guard + 1); return r == null ? t.value : r; } return t.value; };
for (const k in flat) { flat[k].resolved = normColor(resolve(k)); if (flat[k].type === 'other') flat[k].type = guessType(String(flat[k].resolved)); }
function guessType(v) { return /^#|^rgb|^hsl/i.test(v) ? 'color' : /px$|rem$|^\d+(\.\d+)?$/.test(v) ? 'dimension' : 'other'; }
function normColor(v) {
  if (v == null) return v; const s = String(v).trim();
  let m = /^#([0-9a-f]{3})$/i.exec(s); if (m) return '#' + m[1].split('').map(c => c + c).join('').toUpperCase();
  m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(s); if (m) return '#' + m[1].toUpperCase() + (m[2] && m[2].toUpperCase() !== 'FF' ? m[2].toUpperCase() : '');
  m = /^rgba?\(\s*(\d+)[ ,]+(\d+)[ ,]+(\d+)/i.exec(s); if (m) return '#' + [m[1], m[2], m[3]].map(x => (+x).toString(16).padStart(2, '0')).join('').toUpperCase();
  m = /^(-?\d+(?:\.\d+)?)px$/i.exec(s); if (m) return String(+m[1]);
  if (typeof v === 'number') return String(v);
  return s;
}
fs.mkdirSync('rules', { recursive: true });
fs.writeFileSync('rules/tokens-source.json', JSON.stringify(flat, null, 1));

// match with Figma
const key = s => String(s).toLowerCase().replace(/^(color|colors|semantic|mapped|sys|ref)[./]/, '').replace(/[\s./_-]+/g, '');
let figma = [], map = {};
if (opt.figma && fs.existsSync(opt.figma)) figma = JSON.parse(fs.readFileSync(opt.figma, 'utf8'));
const mapFile = opt.map || 'token-map.json';
if (fs.existsSync(mapFile)) map = JSON.parse(fs.readFileSync(mapFile, 'utf8'));
const byKey = {}; for (const v of figma) (byKey[key(v.name)] ||= []).push(v);
const rows = [];
for (const [k, t] of Object.entries(flat)) {
  if (t.type !== 'color' && t.type !== 'dimension' && t.type !== 'spacing' && t.type !== 'borderRadius' && t.type !== 'sizing') continue;
  let fv = null;
  if (map[k]) fv = figma.find(v => v.name === map[k]) || { name: map[k], value: '?' };
  else { const c = byKey[key(k)]; if (c && c.length === 1) { fv = c[0]; map[k] = fv.name; } }
  const fval = fv ? normColor(fv.value) : null;
  const drift = fv && fval != null && t.resolved != null && String(fval).toUpperCase() !== String(t.resolved).toUpperCase();
  rows.push({ token: k, value: t.resolved, figma: fv ? fv.name : null, figmaValue: fval, drift });
}
fs.writeFileSync(mapFile, JSON.stringify(map, null, 1));
const unmatched = rows.filter(r => !r.figma).length, drifts = rows.filter(r => r.drift).length;
let md = `## Source of truth: ${path.basename(src)}\n\n> Generated by rules/tokens-import.js. Values come from the source of truth; Figma variables must match them.\n> ⚠ — the value in Figma differs from the source (finding D1). «—» in the Figma column — the token has no Figma variable (needs a match in token-map.json or a new variable).\n\n| Token (source) | Value | Figma variable | Value in Figma |\n|---|---|---|---|\n`;
for (const r of rows) md += `| \`${r.token}\` | ${r.value} | ${r.figma ? '`' + r.figma + '`' : '—'} | ${r.figma ? (r.drift ? '⚠ ' : '') + r.figmaValue : '—'} |\n`;
md += `\nSummary: tokens ${rows.length}, matched ${rows.length - unmatched}, without a Figma variable ${unmatched}, drifts ${drifts}.\n`;
let tm = fs.existsSync('tokens.md') ? fs.readFileSync('tokens.md', 'utf8') : '# tokens.md\n';
const start = tm.indexOf('## Source of truth'); if (start >= 0) { const end = tm.indexOf('\n## ', start + 3); tm = tm.slice(0, start) + (end >= 0 ? tm.slice(end + 1) : ''); }
fs.writeFileSync('tokens.md', tm.trimEnd() + '\n\n' + md);
console.log(`tokens: ${Object.keys(flat).length} (in table ${rows.length}) · matched ${rows.length - unmatched} · without variable ${unmatched} · drifts ${drifts}`);
