// screen-vars.js — which variables are actually bound on the screens, grouped by collection, incl. LIBRARY (remote) variables. READ-ONLY.
// Needed by /pipeline setup: getLocalVariableCollectionsAsync() lists only the file's own collections, so variables that come from a
// connected library (e.g. spacing / radius from a «Size» library) are missed — this script finds them through the screens.
// Substitute __PAGE_ID__ (the screens page) and __SCREENS__ (array of screen IDs; [] = all top-level frames of the page); run via use_figma.
// Returns { collections: [{ collection, remote, count, examples: ['Spacing/4 → 16', …] }] }.
const SCREENS = __SCREENS__;
const page = await figma.getNodeByIdAsync('__PAGE_ID__'); await figma.setCurrentPageAsync(page);
const roots = SCREENS.length ? await Promise.all(SCREENS.map(id => figma.getNodeByIdAsync(id))) : page.children;
const seen = {}, cols = {};
const ids = [];
const take = b => { if (!b) return; if (Array.isArray(b)) b.forEach(take); else if (b.id) ids.push(b.id); else if (typeof b === 'object') Object.values(b).forEach(take); };
for (const r of roots) for (const n of [r, ...r.findAll(() => true)]) {
  if (n.boundVariables) take(n.boundVariables);
  for (const k of ['fills', 'strokes']) if (k in n && Array.isArray(n[k])) for (const p of n[k]) if (p.boundVariables) take(p.boundVariables);
}
for (const id of new Set(ids)) {
  if (seen[id]) continue; seen[id] = 1;
  const v = await figma.variables.getVariableByIdAsync(id); if (!v) continue;
  const c = await figma.variables.getVariableCollectionByIdAsync(v.variableCollectionId);
  const key = (c ? c.name : '?') + (v.remote ? ' (library)' : '');
  const e = cols[key] || (cols[key] = { collection: c ? c.name : '?', remote: !!v.remote, count: 0, examples: [] });
  e.count++;
  if (e.examples.length < 12) { const val = c ? v.valuesByMode[c.modes[0].modeId] : null; e.examples.push(v.name + (typeof val === 'number' ? ' → ' + val : '')); }
}
return { collections: Object.values(cols).sort((a, b) => b.count - a.count) };
