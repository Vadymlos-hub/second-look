// shot.js — PNG screenshots of Figma nodes through the Second Look plugin: no download, no MCP, no network.
// The plugin must be open in this Figma file (its bridge runs on localhost:8791).
// Run from the pipeline root:
//   node rules/shot.js <node-id> <out.png> [<node-id> <out.png> …] [--max 1600]
// --max caps the longer side in px (like get_screenshot's maxDimension); a screen is never scaled up.
// Prints one line per file: «✓ screens/07_browse.png 402×874 «Browse exchangers screen»».
// Exit 3: the bridge is not running or no plugin window has these nodes → take them with get_screenshot instead.
// Exit 1: a node is missing in the file, or another error (the message says which).
const fs = require('fs');
const path = require('path');
const BRIDGE = 'http://127.0.0.1:8791';

const args = process.argv.slice(2);
let max = 1600;
const mi = args.indexOf('--max');
if (mi >= 0) { max = Number(args[mi + 1]) || 1600; args.splice(mi, 2); }
if (!args.length || args.length % 2) { console.error('usage: node rules/shot.js <node-id> <out.png> [...] [--max 1600]'); process.exit(1); }
const pairs = [];
for (let i = 0; i < args.length; i += 2) {
  if (!/^I?\d+:\d+(;\d+:\d+)*$/.test(args[i])) { console.error(`not a node id: ${args[i]}`); process.exit(1); }
  pairs.push({ id: args[i], out: args[i + 1] });
}

const code = (id) => `const n = await figma.getNodeByIdAsync(${JSON.stringify(id)});
if (!n || !('exportAsync' in n)) return null;
const s = Math.min(1, ${max} / Math.max(n.width, n.height));
const bytes = await n.exportAsync({ format: 'PNG', constraint: { type: 'SCALE', value: s } });
return { b64: figma.base64Encode(bytes), w: Math.round(n.width * s), h: Math.round(n.height * s), name: n.name };`;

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
  catch (e) { console.error('the Second Look bridge is not running — use get_screenshot'); process.exit(3); }
  if (!docs.length) { console.error(otherProjects ? 'the plugin is open only in a file of another project — open this project\'s file in Figma' : 'the Second Look plugin is not open in Figma — use get_screenshot'); process.exit(3); }
  // the plugin window of this file: the first one that has the first node
  let doc = null;
  for (const d of docs) {
    const r = await post({ doc: d, timeout: 30, code: `return !!(await figma.getNodeByIdAsync(${JSON.stringify(pairs[0].id)}))` });
    if (r.ok && r.value === true) { doc = d; break; }
  }
  if (!doc) { console.error(`no open plugin window has node ${pairs[0].id} — use get_screenshot`); process.exit(3); }
  let bad = 0;
  for (const p of pairs) {
    const r = await post({ doc, timeout: 60, code: code(p.id) });
    if (!r.ok) { console.error(`✗ ${p.id}: ${r.error}`); bad++; continue; }
    if (!r.value) { console.error(`✗ ${p.id}: no such node in this file`); bad++; continue; }
    fs.mkdirSync(path.dirname(path.resolve(p.out)), { recursive: true });
    fs.writeFileSync(p.out, Buffer.from(r.value.b64, 'base64'));
    console.log(`✓ ${p.out} ${r.value.w}×${r.value.h} «${r.value.name}»`);
  }
  process.exit(bad ? 1 : 0);
})();
