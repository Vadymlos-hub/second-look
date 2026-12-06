// compare-screens.js — working copy freshness check (steps 4 and 6.1), «which screens changed» (step 8) and merge check (step 10.3). READ-ONLY.
// Substitute __PAIRS__ — an array of [original screen ID, the same screen in the working copy], e.g. [['12:345','67:890'], ['12:400','67:950']] —
// and run via use_figma (one call checks all screens of the run).
// Compares node by node: type, name, size, visibility, fill/stroke (variable), paint style, text and text style, instance component, paddings.
// Separately: instances on the original screen must reference only components from the original UI KIT (90001:1).
// Success per screen: diffCount = 0 and foreign = 0. Instances of LIBRARY components (remote) and of components that sit on no page are
// counted separately (libraryInstances, offPageInstances) — the pipeline does not edit them and they are not a merge error.
const PAIRS = __PAIRS__;
// the page of the first original screen (screens may sit on any page, not only Visual 90003:1)
{ const first = await figma.getNodeByIdAsync(PAIRS[0][0]); let pg = first; while (pg && pg.type !== 'PAGE') pg = pg.parent; await figma.setCurrentPageAsync(pg || await figma.getNodeByIdAsync('90003:1')); }
const vc = {}; async function vn(id) { if (!(id in vc)) { const v = await figma.variables.getVariableByIdAsync(id); vc[id] = v ? v.name : '?'; } return vc[id]; }
const sc = {}; async function sn(id) { if (!id || typeof id !== 'string') return ''; if (!(id in sc)) { const s = await figma.getStyleByIdAsync(id); sc[id] = s ? s.name : '?'; } return sc[id]; }
async function sig(n) {
  const p = [n.type, n.name, Math.round(n.width) + 'x' + Math.round(n.height), n.visible];
  if ('fills' in n && Array.isArray(n.fills)) { const f = n.fills.find(x => x.visible !== false); if (f) p.push('fill:' + (f.boundVariables && f.boundVariables.color ? await vn(f.boundVariables.color.id) : (f.type === 'SOLID' ? JSON.stringify(f.color) : f.type))); if (n.fillStyleId && typeof n.fillStyleId === 'string') p.push('fs:' + await sn(n.fillStyleId)); }
  if ('strokes' in n && n.strokes.length) { const s = n.strokes[0]; p.push('stroke:' + (s.boundVariables && s.boundVariables.color ? await vn(s.boundVariables.color.id) : 'raw')); }
  if (n.type === 'TEXT') { p.push(n.characters); p.push('ts:' + await sn(typeof n.textStyleId === 'string' ? n.textStyleId : '')); }
  if (n.type === 'INSTANCE') { const mc = await n.getMainComponentAsync(); p.push('mc:' + (mc ? (mc.parent && mc.parent.type === 'COMPONENT_SET' ? mc.parent.name + '/' : '') + mc.name : '?')); }
  for (const k of ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'itemSpacing']) if (k in n && n.layoutMode && n.layoutMode !== 'NONE') p.push(k + '=' + n[k]);
  return p.join('|');
}
const out = {};
for (const [a, b] of PAIRS) {
  const A = await figma.getNodeByIdAsync(a), B = await figma.getNodeByIdAsync(b);
  if (!A || !B) { out[a] = { error: `not found: ${!A ? a : b}` }; continue; }
  const diffs = []; let count = 0;
  async function cmp(x, y, path) {
    count++; const sx = await sig(x), sy = await sig(y); if (sx !== sy) diffs.push(path + ': ' + sx + '  ≠  ' + sy);
    const cx = 'children' in x ? x.children : [], cy = 'children' in y ? y.children : [];
    if (cx.length !== cy.length) { diffs.push(path + ': children ' + cx.length + ' vs ' + cy.length); return; }
    for (let i = 0; i < cx.length; i++) await cmp(cx[i], cy[i], path + '/' + cx[i].name);
  }
  await cmp(A, B, '');
  let foreign = 0, libraryInstances = 0, offPageInstances = 0; const fe = [];
  for (const i of A.findAllWithCriteria({ types: ['INSTANCE'] })) {
    const mc = await i.getMainComponentAsync(); if (!mc) continue;
    if (mc.remote) { libraryInstances++; continue; }
    let p = mc; while (p && p.type !== 'PAGE') p = p.parent;
    if (!p) { offPageInstances++; continue; }
    if (p.id !== '90001:1') { foreign++; if (fe.length < 5) fe.push(i.name + ' → ' + p.name); }
  }
  out[`${A.name.trim()} (${a})`] = { original: a, copy: b, compared: count, diffCount: diffs.length, diffs: diffs.slice(0, 12).map(d => d.slice(0, 300)), foreign, fe, libraryInstances, offPageInstances };
}
return out;
