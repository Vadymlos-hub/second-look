// locate.js — points every finding of a run at its Figma layers, so the plugin jumps straight to the element (and back).
// Run from the pipeline root, right after `node rules/board.js findings NN …`:
//   node rules/locate.js NN                                   match each finding with the layers of its screens' passports
//   node rules/locate.js NN --set UX-04=2757:1800,2757:1801    set the layers yourself (repeat --set; ids must be in the passports)
// Reads runs/run-NN/board/run.json (the run's screens), runs/run-NN/board/findings/*.json and screens/<screen>.spec.md
// (passports by rules/screen-spec.js: every element line ends with « · node <id>»). Writes into each finding
//   nodes: [{ screen, id, label, how }]
// how: explicit — the finding itself names «node <id>»; name / text — a quoted «…» from the finding equals (or starts) a layer
// name / a text; component — a ⟨Component⟩ from the finding; manual — set with --set (kept on reruns);
// screen — nothing matched: only the whole screen. Check those (and any wrong match) in the passport and --set the layers.
// Exit 2: a passport is missing or has no layer ids (taken before the ids were added) — retake it with spec-writer.
const fs = require('fs');
const [, , NN, ...rest] = process.argv;
if (!/^\d\d$/.test(NN || '')) { console.error('usage: node rules/locate.js <NN> [--set FID=id,id …]'); process.exit(1); }
const sets = {};
for (let i = 0; i < rest.length; i++) {
  if (rest[i] !== '--set') { console.error(`unknown argument: ${rest[i]}`); process.exit(1); }
  const m = /^([A-Z]+(?:-[A-Z]+)?-\d+)=(.+)$/.exec(rest[++i] || '');
  if (!m) { console.error('--set wants FID=id,id (e.g. UX-04=2757:1800)'); process.exit(1); }
  sets[m[1]] = m[2].split(',').map((s) => s.trim()).filter(Boolean);
}
const base = `runs/run-${NN}/board`;
const run = JSON.parse(fs.readFileSync(`${base}/run.json`, 'utf8'));
const keys = run.screens || [];
const norm = (s) => String(s || '').toLowerCase().replace(/[«»“”"„]/g, '').replace(/\s+/g, ' ').trim();
const ID_RE = /node (I?[0-9]+:[0-9]+(?:;[0-9]+:[0-9]+)*)/g;

// ── passports ──
const passports = {};
let broken = 0;
for (const k of keys) {
  const f = `screens/${k}.spec.md`;
  if (!fs.existsSync(f)) { console.error(`✗ ${f}: no passport`); broken++; continue; }
  const els = [];
  let lines = 0;
  for (const raw of fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n').split('\n')) {
    if (!/^\s*- /.test(raw)) continue;
    lines++;
    const m = raw.match(/^(\s*)- (.*?) · node (I?[0-9]+:[0-9]+(?:;[0-9]+:[0-9]+)*)\s*$/);
    if (!m) continue;
    const body = m[2], type = body.split(' ')[0];
    let label = (body.match(/«([^»]*)»/) || [])[1];
    if (label === undefined && type === 'ICON') label = (body.match(/^ICON (.+?) \d+×\d+/) || [])[1];
    els.push({ id: m[3], type, depth: m[1].length / 2, label: label || '', comp: (body.match(/⟨([^⟩]*)⟩/) || [])[1] || '' });
  }
  if (!els.length) { console.error(`✗ ${f}: ${lines} element lines without layer ids — retake the passport (rules/screen-spec.js)`); broken++; continue; }
  passports[k] = els;
}
if (broken) process.exit(2);

function screensOf(f) {
  const s = String(f.screen || '');
  const nums = new Set(s.match(/\d{2}/g) || []);
  const ks = keys.filter((k) => nums.has(k.slice(0, 2)) || s.includes(k));
  return ks.length ? ks : keys;   // no screen named (or one we do not know): look on all of them
}
const shown = (e) => (e.type === 'TEXT' ? `«${e.label}»` : e.label ? `${e.label}` : e.type);

// ── matching ──
function match(f) {
  const scr = screensOf(f);
  const all = scr.flatMap((k) => passports[k].map((e) => ({ ...e, screen: k })));
  const byId = new Map(all.map((e) => [e.id, e]));
  const pick = (list, how) => list.map((e) => ({ screen: e.screen, id: e.id, label: shown(e), how }));
  // 1. layer ids the finding names itself
  const explicit = [...`${f.element || ''} ${f.seen || ''}`.matchAll(ID_RE)].map((m) => byId.get(m[1])).filter(Boolean);
  if (explicit.length) return pick(explicit, 'explicit');
  // components the finding names, with the variant: ⟨Markers / Status=Active⟩ → only the active marker, not all of them
  const comps = [...String(f.element || '').matchAll(/⟨([^⟩]*)⟩/g)].map((m) => norm(m[1]).replace(/\s*\/\s*/g, '/')).filter((c) => c.length >= 3);
  const compOf = (e) => norm(e.comp).replace(/\s*\/\s*/g, '/');
  const byFullComp = all.filter((e) => e.comp && comps.includes(compOf(e)));
  // 2. quoted names and texts: the element first, then the title
  for (const src of [f.element, f.title]) {
    const quotes = [...String(src || '').matchAll(/[«“"„]([^»”"“]{2,80})[»”"“]/g)].map((m) => norm(m[1])).filter((q) => q.length >= 2);
    const found = [];
    for (const q of [...new Set(quotes)]) {
      const equal = all.filter((e) => norm(e.label) === q);
      // a text in the passport is cut at 60 characters, so a longer quote may only start it
      const starts = equal.length ? [] : all.filter((e) => q.length >= 4 && e.label && (norm(e.label).startsWith(q) || (norm(e.label).length >= 40 && q.startsWith(norm(e.label)))));
      let hits = equal.length ? equal : starts;
      // a name shared by many layers («Markers»): keep the ones of the named component variant
      const narrowed = hits.filter((e) => byFullComp.includes(e));
      if (narrowed.length) hits = narrowed;
      if (hits.length && hits.length <= 6) found.push(...hits.map((e) => ({ e, how: e.type === 'TEXT' ? 'text' : 'name' })));
    }
    if (found.length) {
      const seen = new Set();
      return found.filter(({ e }) => !seen.has(e.id) && seen.add(e.id)).slice(0, 8).map(({ e, how }) => pick([e], how)[0]);
    }
  }
  // 3. a component the finding names: the exact variant first, then any variant of it
  if (byFullComp.length && byFullComp.length <= 8) return pick(byFullComp, 'component');
  const bases = comps.map((c) => c.split('/')[0]).filter((c) => c.length >= 3);
  const byComp = all.filter((e) => e.comp && bases.some((c) => compOf(e).startsWith(c)));
  if (byComp.length && byComp.length <= 8) return pick(byComp, 'component');
  // 4. nothing: the screens themselves
  return scr.map((k) => pick([{ ...passports[k][0], screen: k }], 'screen')[0]);
}

// ── write ──
const count = {};
for (const file of fs.readdirSync(`${base}/findings`).filter((x) => x.endsWith('.json')).sort()) {
  const p = `${base}/findings/${file}`;
  const f = JSON.parse(fs.readFileSync(p, 'utf8'));
  let nodes;
  if (sets[f.fid]) {
    const known = new Map(keys.flatMap((k) => passports[k].map((e) => [e.id, { ...e, screen: k }])));
    const bad = sets[f.fid].filter((id) => !known.has(id));
    if (bad.length) { console.error(`✗ ${f.fid}: not in the run's passports: ${bad.join(', ')}`); process.exitCode = 3; delete sets[f.fid]; continue; }
    nodes = sets[f.fid].map((id) => { const e = known.get(id); return { screen: e.screen, id, label: shown(e), how: 'manual' }; });
    delete sets[f.fid];
  } else if (Array.isArray(f.nodes) && f.nodes.some((n) => n.how === 'manual')) {
    nodes = f.nodes;   // set by hand earlier: keep
  } else {
    nodes = match(f);
  }
  f.nodes = nodes;
  fs.writeFileSync(p, JSON.stringify(f));
  const how = nodes[0] ? nodes[0].how : 'screen';
  count[how] = (count[how] || 0) + 1;
  console.log(`${f.fid.padEnd(6)} ${how.padEnd(9)} ${nodes.map((n) => `${n.screen.slice(0, 2)}: ${n.label} (${n.id})`).join(' · ')}`);
}
for (const fid of Object.keys(sets)) { console.error(`✗ --set ${fid}: no such finding in run ${NN}`); process.exitCode = 3; }
console.log(`\n${Object.entries(count).map(([k, v]) => `${k} ${v}`).join(' · ')}` + (count.screen ? `\nscreen only: check those in the passports and set the layers with --set FID=id,id` : ''));
