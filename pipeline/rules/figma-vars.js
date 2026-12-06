// figma-vars.js — exports Figma variables (name, collection, resolved value) to compare with the source of truth. READ-ONLY.
// Run via use_figma (fileKey SecondLookExampleFileKey0). Returns a JSON array [{ name, collection, type, value }] —
// the orchestrator saves it to rules/figma-vars.json (if the response is > 20 KB, pass __COLLECTION__ and export collections one by one).
const ONLY = '__COLLECTION__'; // '' — all collections
const hex = c => '#' + [c.r, c.g, c.b].map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join('').toUpperCase() + (c.a !== undefined && c.a < 1 ? Math.round(c.a * 255).toString(16).padStart(2, '0').toUpperCase() : '');
const cols = await figma.variables.getLocalVariableCollectionsAsync();
const cache = {};
async function val(v, guard = 0) {
  const col = cols.find(c => c.id === v.variableCollectionId);
  let x = v.valuesByMode[col.defaultModeId || col.modes[0].modeId];
  if (x && typeof x === 'object' && x.type === 'VARIABLE_ALIAS' && guard < 8) { const t = cache[x.id] || (cache[x.id] = await figma.variables.getVariableByIdAsync(x.id)); return t ? val(t, guard + 1) : null; }
  if (x && typeof x === 'object' && 'r' in x) return hex(x);
  return x;
}
const out = [];
for (const col of cols) {
  if (ONLY && col.name !== ONLY) continue;
  for (const id of col.variableIds) { const v = await figma.variables.getVariableByIdAsync(id); out.push({ name: v.name, collection: col.name, type: v.resolvedType, value: await val(v) }); }
}
return out;
