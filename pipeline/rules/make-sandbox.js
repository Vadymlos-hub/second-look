// make-sandbox.js — creates an isolated «working copy» of the screens and the kit for the executor. Run by the ORCHESTRATOR via use_figma.
// Substitute __RUN__ (e.g. R04) and __SCREENS__ — array of IDs of the screens under review, e.g. ['12:345','67:890'].
// ONLY these screens are copied from the Visual page (copying a whole page is slow and may fail in large files), plus the whole UI KIT page.
// Consequence: if a shared component changes, other screens are not visible in the working copy — the orchestrator lists them with rules/component-usage.js.
// What it does:
//   1) creates pages «UI KIT-pipeline-copy-<RUN>» and «Visual-pipeline-copy-<RUN>» and clones into them
//      EACH top-level node separately. (Cloning a whole page does not work: Figma turns
//      the copy's components into instances of the original components.)
//   2) switches all instances on the copies to the COPIES of the components (matched by tree structure),
//      so edits to components in the kit copy show up on the screen copies and do NOT touch the original;
//   3) checks that no instance of an original component is left on the copies.
// Any error (throw) rolls back all changes made by the script — the original is not affected.
// Library mode (the kit page is not in this file — it is a separate library file): only the screens are copied;
// kitCopy is null, library: true.
// Variables and styles are shared by the whole file (see the executor rules).
const RUN = '__RUN__';
const SCREEN_IDS = __SCREENS__;
const KIT_ID = '90001:1', VIS_ID = '90003:1';
const names = { kit: `UI KIT-pipeline-copy-${RUN}`, vis: `Visual-pipeline-copy-${RUN}` };
const existing = figma.root.children.filter(p => p.name === names.kit || p.name === names.vis);
if (existing.length) return { exists: true, pages: existing.map(p => ({ name: p.name, id: p.id })) };

function clonePage(src, name) {
  const dst = figma.createPage();
  dst.name = name;
  const pairs = [];
  for (const c of src.children) { const cc = c.clone(); dst.appendChild(cc); cc.x = c.x; cc.y = c.y; pairs.push([c, cc]); }
  return { dst, pairs };
}
// Library mode: the kit lives in another file (a Figma library). Nothing to copy then — the screen copies keep using
// the library's components, and the pipeline never edits a library (Figma does not allow it from here either).
const kit = await figma.getNodeByIdAsync(KIT_ID);
const LIBRARY = !kit || kit.type !== 'PAGE';
if (!LIBRARY) await kit.loadAsync();
const k = LIBRARY ? { dst: null, pairs: [] } : clonePage(kit, names.kit);
// map original components → copies by traversal order of each top-level node
const map = {};
// traversal does not enter instances (Figma loads their sublayers lazily, the count may «float»)
const walk = (n, out = []) => { out.push(n); if (n.type !== 'INSTANCE' && 'children' in n) for (const c of n.children) walk(c, out); return out; };
for (const [a, b] of k.pairs) {
  const A = walk(a), B = walk(b);
  if (A.length !== B.length) throw new Error(`structure mismatch in ${a.name}: ${A.length} vs ${B.length}`);
  for (let i = 0; i < A.length; i++) {
    if (A[i].type === 'COMPONENT' && B[i].type !== 'COMPONENT') throw new Error(`component became ${B[i].type}: ${A[i].name}`);
    if (A[i].name !== B[i].name) throw new Error(`order mismatch in ${a.name} at ${i}`);
    if (A[i].type === 'COMPONENT') map[A[i].id] = B[i];
  }
}
// The screens may sit on any page of the file (the Visual page is only the usual one): each is a top-level frame of its page.
const shots = [];
for (const id of SCREEN_IDS) {
  const c = await figma.getNodeByIdAsync(id);
  if (!c || !c.parent || c.parent.type !== 'PAGE') throw new Error('screen not found as a top-level frame of a page: ' + id);
  await c.parent.loadAsync();
  shots.push(c);
}
const visPairs = [];
const v = (() => { const dst = figma.createPage(); dst.name = names.vis; for (const c of shots) { const cc = c.clone(); dst.appendChild(cc); cc.x = c.x; cc.y = c.y; visPairs.push([c, cc]); } return { dst, pairs: visPairs }; })();

// Important: DEEPEST instances first, then parents. Otherwise nested instances with an overridden variant
// (e.g. a sidebar item State=Selected inside SideBar) stay linked to the original (verified in practice).
const depth = n => { let d = 0, p = n.parent; while (p && p.type !== 'PAGE') { d++; p = p.parent; } return d; };
// Some nested instances «appear» only on the next pass, so we stop after TWO empty passes in a row.
async function relink(roots) {
  let swapped = 0; const failed = []; let empty = 0;
  for (let pass = 0; pass < 10 && empty < 2; pass++) {
    let changed = 0;
    for (const root of roots) {
      const insts = root.findAllWithCriteria({ types: ['INSTANCE'] }).map(n => [n, depth(n)]).sort((a, b) => b[1] - a[1]).map(x => x[0]);
      for (const inst of insts) {
        if (inst.removed) continue; // after the parent is swapped, nested nodes are recreated
        const mc = await inst.getMainComponentAsync();
        if (mc && map[mc.id]) {
          try { inst.swapComponent(map[mc.id]); swapped++; changed++; }
          catch (e) { if (failed.length < 10) failed.push(`${inst.name} (${inst.id}): ${e.message}`); }
        }
      }
    }
    empty = changed ? 0 : empty + 1;
  }
  return { swapped, failed };
}
const rKit = await relink([k.dst].filter(Boolean));
const rVis = await relink([v.dst]);
const rAll = await relink([k.dst, v.dst].filter(Boolean)); // control pass over both pages

let leftovers = 0;
for (const root of [k.dst, v.dst].filter(Boolean)) for (const inst of root.findAllWithCriteria({ types: ['INSTANCE'] })) {
  const mc = await inst.getMainComponentAsync(); if (mc && map[mc.id]) leftovers++;
}
if (leftovers) throw new Error(`isolation failed: ${leftovers} instances still use original components`);

// REPAIR: swapComponent may reset overrides (boolean/text/variant properties, visibility, layer names).
// Compare the copy with the original node by node and restore what was lost. Property keys are matched EXACTLY:
// a component may have two properties with the same name (e.g. Secondary Button: «Show icon» ×2)
const repaired = [], repairErrors = [];
const base = key => key.split('#')[0];
async function repair(a, b, path) {
  if (a.type !== b.type) { repairErrors.push(`type ${path}/${a.name}`); return; }
  if (b.name !== a.name) { b.name = a.name; repaired.push(`name ${path}/${a.name}`); }
  if (b.visible !== a.visible) { b.visible = a.visible; repaired.push(`visible ${path}/${a.name}`); }
  if (a.type === 'INSTANCE') {
    let pa = null, pb = null; try { pa = a.componentProperties; pb = b.componentProperties; } catch (e) {}
    if (pa && pb) {
      const set = {};
      for (const ka in pa) {
        if (pa[ka].type === 'INSTANCE_SWAP') continue; // these must point to the copies — by design
        const kb = (ka in pb) ? ka : Object.keys(pb).find(x => base(x) === base(ka) && pb[x].type === pa[ka].type && !(x in pa));
        if (kb && pb[kb].value !== pa[ka].value) set[kb] = pa[ka].value;
      }
      if (Object.keys(set).length) { try { b.setProperties(set); repaired.push(`props ${path}/${a.name}`); } catch (e) { repairErrors.push(`props ${path}/${a.name}: ${e.message}`); } }
    }
  }
  if (a.type === 'TEXT' && b.characters !== a.characters) {
    try { await Promise.all(b.getRangeAllFontNames(0, b.characters.length).map(f => figma.loadFontAsync(f))); b.characters = a.characters; repaired.push(`text ${path}/${a.name}`); }
    catch (e) { repairErrors.push(`text ${path}/${a.name}: ${e.message}`); }
  }
  const ca = 'children' in a ? a.children : [], cb = 'children' in b ? b.children : [];
  if (ca.length !== cb.length) { if (a.visible) repairErrors.push(`children ${path}/${a.name}: ${ca.length} vs ${cb.length}`); return; }
  for (let i = 0; i < ca.length; i++) await repair(ca[i], cb[i], path + '/' + a.name);
  // visual overrides: when a NESTED instance is swapped, Figma may carry over fills / strokes / paddings of another variant
  // (verified: a Default tab inside a nav bar got the Selected tab's purple fill) — copy them from the original
  try {
    for (const k of ['fills', 'strokes']) if (k in a && typeof a[k] !== 'symbol' && JSON.stringify(a[k]) !== JSON.stringify(b[k])) { b[k] = a[k]; repaired.push(k + ' ' + path + '/' + a.name); }
    for (const k of ['strokeWeight', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'itemSpacing', 'cornerRadius', 'opacity']) if (k in a && typeof a[k] === 'number' && a[k] !== b[k]) { b[k] = a[k]; repaired.push(k + ' ' + path + '/' + a.name); }
    // paint / stroke styles too (verified: a vector lost its «Neutral/White» paint style — same color, but not the same binding)
    for (const [kk, setter] of [['fillStyleId', 'setFillStyleIdAsync'], ['strokeStyleId', 'setStrokeStyleIdAsync']]) if (kk in a && typeof a[kk] === 'string' && a[kk] !== b[kk]) { await b[setter](a[kk]); repaired.push(kk + ' ' + path + '/' + a.name); }
  } catch (e) { repairErrors.push('visual ' + path + '/' + a.name + ': ' + e.message); }
  // sizing overrides (FILL / HUG / grow / fixed size) are also lost by swapComponent — restore them bottom-up, after the children
  try {
    for (const k of ['layoutSizingHorizontal', 'layoutSizingVertical']) if (k in a && a[k] !== b[k]) { b[k] = a[k]; repaired.push(k + ' ' + path + '/' + a.name); }
    if ('layoutGrow' in a && a.layoutGrow !== b.layoutGrow) { b.layoutGrow = a.layoutGrow; repaired.push('grow ' + path + '/' + a.name); }
    // FILL children grow from their stored base size, which a swap may have taken from another variant: reset the base to the original size
    if ((Math.round(a.width) !== Math.round(b.width) || Math.round(a.height) !== Math.round(b.height)) && 'resize' in b && 'layoutSizingHorizontal' in b) {
      const sh = b.layoutSizingHorizontal, sv = b.layoutSizingVertical;
      b.resize(sh === 'HUG' ? b.width : a.width, sv === 'HUG' ? b.height : a.height);
      b.layoutSizingHorizontal = sh; b.layoutSizingVertical = sv; repaired.push('size ' + path + '/' + a.name);
    }
  } catch (e) { repairErrors.push('sizing ' + path + '/' + a.name + ': ' + e.message); }
}
for (let pass = 0; pass < 2; pass++) {
  if (!LIBRARY) for (let i = 0; i < kit.children.length; i++) await repair(kit.children[i], k.dst.children[i], 'KIT');
  for (const [a, b] of visPairs) await repair(a, b, 'VIS');
}
// final check: size and visibility of every node on the screen copies = original.
// A size change of a node INSIDE a container whose own size is unchanged is Figma re-running auto-layout of a swapped
// instance (the original may hold a stale layout) — reported as `relayout` (a warning), not a failure.
const visualDiffs = [], relayout = [];
const sz = n => Math.round(n.width) + 'x' + Math.round(n.height);
const cmpNodes = (a, b, p) => {
  if (sz(a) !== sz(b) || a.visible !== b.visible) {
    const soft = a.visible === b.visible && a.parent && b.parent && a.parent.type !== 'PAGE' && sz(a.parent) === sz(b.parent);
    (soft ? relayout : visualDiffs).push(`${p}/${a.name} ${sz(a)}→${sz(b)}`);
  }
  const ca = 'children' in a ? a.children : [], cb = 'children' in b ? b.children : []; if (ca.length === cb.length) for (let i = 0; i < ca.length; i++) cmpNodes(ca[i], cb[i], p + '/' + a.name);
};
for (const [a, b] of visPairs) cmpNodes(a, b, '');
if (visualDiffs.length) throw new Error(`working copy differs from original: ${visualDiffs.slice(0, 8).join('; ')}`);
const screens = visPairs.map(([a, b]) => ({ name: b.name.trim(), id: b.id, original: a.id }));
return {
  library: LIBRARY, kitCopy: LIBRARY ? null : { name: k.dst.name, id: k.dst.id }, visCopy: { name: v.dst.name, id: v.dst.id },
  componentsMapped: Object.keys(map).length, kitSwaps: rKit, visSwaps: rVis, controlPass: rAll, leftovers,
  repaired: repaired.length, repairErrors, visualDiffs: 0, relayout, screens
};
