// figma-run.js — runs a pipeline Figma script (rules/*.js with __PLACEHOLDERS__) through the Second Look plugin.
// Why: via use_figma the orchestrator has to read the script and type all of it into the tool call (thousands of
// tokens per call, and a passport is typed twice — into Figma and back into a file). Here the script goes to Figma as
// it is and the result goes straight to the terminal or a file. Same script, same output — only faster and exact.
// Run from the pipeline root:
//   node rules/figma-run.js <rules/script.js> [KEY=VALUE …] [--out <file>] [--note "<line>"] [--timeout <s>]
//   KEY=VALUE replaces __KEY__ in the script text as it is: arrays as JSON (SCREENS='["2635:1917","2635:2002"]'),
//   ids as they are (PAGE_ID=90003:1; the script already has the quotes).
//   --out    writes the result to a file (a passport: «screens/01_home.spec.md») and prints one short line.
//   --note   a «> …» line put into the header of a passport (before the first «- » line).
//   A script with __PART__ (screen-spec.js) is run part by part until «> part K of K»; the parts are joined in order.
//   Text results print as they are, others as one line of JSON.
// Only READ-ONLY scripts run here (make-sandbox goes via use_figma: in the plugin it would freeze the designer's Figma;
// via use_figma it runs on Figma's side). Edits to existing layers — always via use_figma (it rolls back on errors).
// Exit 3: the bridge is not running / the plugin is not open in this file → run the same script via use_figma.
// Exit 2: wrong arguments or a script that writes to Figma. Exit 1: the script failed in Figma (the message says why).
const fs = require('fs');
const path = require('path');
const BRIDGE = process.env.SECOND_LOOK_BRIDGE || 'http://127.0.0.1:8791';

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); if (i < 0) return null; const v = args[i + 1]; args.splice(i, 2); return v; };
const out = opt('--out'), note = opt('--note'), timeout = Number(opt('--timeout')) || 300;
const script = args.shift();
const usage = 'usage: node rules/figma-run.js <rules/script.js> [KEY=VALUE …] [--out <file>] [--note "<line>"]';
if (!script || !fs.existsSync(script)) { console.error(usage); process.exit(2); }
const vars = {};
for (const a of args) {
  const m = /^([A-Z][A-Z0-9_]*)=([\s\S]*)$/.exec(a);
  if (!m) { console.error(`not KEY=VALUE: ${a}\n${usage}`); process.exit(2); }
  vars[m[1]] = m[2];
}

let src = fs.readFileSync(script, 'utf8');
const base = path.basename(script);
const head = src.split('\n').slice(0, 20).join('\n');
// make-sandbox clones the whole UI KIT page: in the plugin that runs on Figma's main thread and freezes the designer's
// Figma for a while — right when they start the triage. Via use_figma it runs on Figma's side; so it goes there.
const sandbox = false;
if (!/READ-ONLY/.test(head)) {
  console.error(`${base} changes Figma: run it via use_figma (it rolls back on errors)`); process.exit(2);
}
const multipart = src.includes('__PART__');
for (const [k, v] of Object.entries(vars)) src = src.split(`__${k}__`).join(v);
const left = [...new Set((src.match(/__[A-Z][A-Z0-9_]*__/g) || []).filter((p) => p !== '__PART__'))];
if (left.length) { console.error(`${base}: set ${left.map((p) => p.slice(2, -2) + '=…').join(' ')}`); process.exit(2); }

// The designer keeps working in Figma: whatever page a script opens, their page comes back after it.
// make-sandbox: on an error, the pages it added are removed (nothing else was touched yet).
// A script «opens» a page to read it (setCurrentPageAsync). In the designer's Figma that would flip their canvas to
// that page and back; loading the page reads the same nodes without touching what they see.
const quiet = (code) => code.replace(/figma\.setCurrentPageAsync\(/g, '__loadPage(');
const wrap = (code) => `const __page = figma.currentPage;
const __before = new Set(figma.root.children.map((p) => p.id));
const __loadPage = async (p) => { if (p && typeof p.loadAsync === 'function') await p.loadAsync(); };
try {
${quiet(code)}
} catch (__e) {
  ${sandbox ? `for (const p of figma.root.children.slice()) if (!__before.has(p.id)) { try { p.remove(); } catch (x) {} }` : ''}
  throw __e;
} finally {
  if (figma.currentPage !== __page && !__page.removed) await figma.setCurrentPageAsync(__page);
}`;

// The plugin windows of THIS project's file: the bridge says which project each open file is connected to. A file
// connected to another project is never used (another product's file); an unconnected one only when nothing else is.
const kitHere = require('path').resolve(process.cwd()).toLowerCase();
let otherProjects = 0;
function mineFile(p, i, all) {
  const k = p.kit ? require('path').resolve(p.kit).toLowerCase() : null;
  if (k === kitHere) return true;
  if (k) { otherProjects++; return false; }
  return !all.some((x) => x.kit && require('path').resolve(x.kit).toLowerCase() === kitHere);
}

async function post(body) {
  const r = await fetch(`${BRIDGE}/exec`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return r.json();
}

(async () => {
  let docs;
  try { docs = (await (await fetch(`${BRIDGE}/status`)).json()).plugins.filter(mineFile).map((p) => p.doc); }
  catch (e) { console.error('the Second Look bridge is not running — run the script via use_figma'); process.exit(3); }
  if (!docs.length) { console.error(otherProjects ? 'the plugin is open only in a file of another project — open this project\'s file in Figma' : 'the Second Look plugin is not open in Figma — run the script via use_figma'); process.exit(3); }
  // the plugin window of this file: the one that has the first node id among the values
  const probe = (Object.values(vars).join(' ').match(/\d+:\d+/) || [])[0];
  let doc = null;
  if (probe) {
    for (const d of docs) {
      const r = await post({ doc: d, timeout: 30, code: `return !!(await figma.getNodeByIdAsync(${JSON.stringify(probe)}))` });
      if (r.ok && r.value === true) { doc = d; break; }
    }
  } else if (docs.length === 1) doc = docs[0];
  if (!doc) { console.error(`no open plugin window has node ${probe || '(none given)'} — run the script via use_figma`); process.exit(3); }

  const run = async (code) => {
    const r = await post({ doc, timeout, code: wrap(code) });
    if (!r.ok) {
      // Figma Desktop lost its connection to the Figma servers (it cannot load a page or a component): not the
      // script's fault — the same script via use_figma runs on Figma's side and works
      if (/establish connection to Figma|internet connection/i.test(String(r.error))) { console.error(`Figma Desktop is offline (${r.error}) — run the script via use_figma`); process.exit(3); }
      // (not make-sandbox: it may still finish in Figma, and a second run would make a second copy)
      if (!sandbox && (r.error === 'timeout' || /timed? ?out/i.test(String(r.error)))) { console.error(`${base} took too long in the plugin — run it via use_figma`); process.exit(3); }
      console.error(`✗ ${base}: ${r.error}`); process.exit(1);
    }
    return r.value;
  };
  let value;
  let parts = 1;
  if (multipart) {
    const chunks = [];
    for (let k = 1; ; k++) {
      const v = await run(src.split('__PART__').join(String(k)));
      chunks.push(String(v));
      const m = /> part (\d+) of (\d+)\s*$/.exec(String(v));
      if (!m || +m[1] >= +m[2] || k >= 50) { parts = k; break; }
    }
    value = chunks.join('\n\n');
  } else value = await run(src);

  let text = typeof value === 'string' ? value : JSON.stringify(value);
  if (note && typeof value === 'string') {
    const lines = text.split('\n');
    const at = lines.findIndex((l) => /^\s*- /.test(l));
    const line = note.startsWith('>') ? note : `> ${note}`;
    // after the explanation lines of the header: before the empty line that precedes the first element
    let i = at < 0 ? lines.length : at;
    while (i > 0 && lines[i - 1].trim() === '') i--;
    lines.splice(i, 0, line);
    text = lines.join('\n');
  }
  if (out) {
    fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
    fs.writeFileSync(out, text.endsWith('\n') ? text : text + '\n');
    const n = text.split('\n').filter((l) => /^\s*- /.test(l)).length;
    console.log(`✓ ${out}${n ? ` · ${n} element lines` : ''}${multipart ? ` · ${parts} part(s)` : ''}`);
  } else console.log(text);
})();
