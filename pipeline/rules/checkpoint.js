// checkpoint.js — a named restore point in the Figma version history, through the Second Look plugin.
// The plugin must be open in this Figma file (its bridge runs on localhost:8791). The Figma connector blocks
// saveVersionHistoryAsync, a real plugin does not — so the pipeline never has to ask the designer to press Ctrl+Alt+S.
// Run from the pipeline root:
//   node rules/checkpoint.js <any node id of the file> "<title>" ["<description>"]
// Prints «✓ restore point «<title>» saved» (exit 0).
// Exit 3: the bridge is not running or no plugin window has this file → go on without it (Figma keeps its own
// automatic versions; write the merge start time in the log). Exit 1: Figma refused (the message says why).
const BRIDGE = 'http://127.0.0.1:8791';

const [node, title, description] = process.argv.slice(2);
if (!node || !title || !/^I?\d+:\d+/.test(node)) { console.error('usage: node rules/checkpoint.js <node-id> "<title>" ["<description>"]'); process.exit(1); }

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
  catch (e) { console.error('the Second Look bridge is not running — no restore point'); process.exit(3); }
  if (!docs.length) { console.error(otherProjects ? 'the plugin is open only in a file of another project — open this project\'s file in Figma' : 'the Second Look plugin is not open in Figma — no restore point'); process.exit(3); }
  let doc = null;
  for (const d of docs) {
    const r = await post({ doc: d, timeout: 30, code: `return !!(await figma.getNodeByIdAsync(${JSON.stringify(node)}))` });
    if (r.ok && r.value === true) { doc = d; break; }
  }
  if (!doc) { console.error(`no open plugin window has node ${node} — no restore point`); process.exit(3); }
  const r = await post({ doc, timeout: 60, code: `const v = await figma.saveVersionHistoryAsync(${JSON.stringify(title)}, ${JSON.stringify(description || '')}); return v && v.id ? String(v.id) : true;` });
  if (!r.ok) { console.error(`✗ Figma did not save the version: ${r.error}`); process.exit(1); }
  console.log(`✓ restore point «${title}» saved`);
})();
