// kit-parts.js — which kit components appear on the batch screens, so the UI auditor gets a READABLE reference of exactly them. READ-ONLY.
// Why: the whole kit frame squeezed into one screenshot (rules/ui-kit.png) is too small on large kits — variants and states are unreadable.
// Substitute __SCREENS__ — array of IDs of the batch screens (on the screens page 90003:1) — and run via use_figma (fileKey SecondLookExampleFileKey0).
// Returns up to 12 component sets / standalone components of the kit page 90001:1 used on these screens (nested ones too), most used first:
//   { parts: [{ id, name, size, uses, library? }], skipped: { icons, library, more } }
// Components from a connected LIBRARY (another file — the project's design system may live there) are parts too
// (library: true): their id here is the read-only copy Figma keeps in this file, and it can be shot like a local one.
// The orchestrator then takes get_screenshot of each `id` (maxDimension 1200, all calls in one message) into rules/ui-kit-parts/<NN>_<name>.png.
// Icons and illustrations are skipped (no states to compare, and an icon set is a huge sheet).
const SCREENS = __SCREENS__;
// the page of the first screen (screens may sit on any page, not only Visual 90003:1)
{ const first = await figma.getNodeByIdAsync(SCREENS[0]); let pg = first; while (pg && pg.type !== 'PAGE') pg = pg.parent; await figma.setCurrentPageAsync(pg || await figma.getNodeByIdAsync('90003:1')); }
const pageOf = n => { let p = n; while (p && p.type !== 'PAGE') p = p.parent; return p; };
const parts = {}, perScreen = {}; let icons = 0, library = 0;
for (const id of SCREENS) {
  const screen = await figma.getNodeByIdAsync(id); if (!screen || !('findAllWithCriteria' in screen)) continue;
  const mine = perScreen[id] = {};
  for (const inst of screen.findAllWithCriteria({ types: ['INSTANCE'] })) {
    const mc = await inst.getMainComponentAsync(); if (!mc) continue;
    const owner = mc.parent && mc.parent.type === 'COMPONENT_SET' ? mc.parent : mc;
    if (mc.remote) library++;
    // icons, illustrations, images and decoration have no states to compare
    if (/\bicons?\b|^illustration|^images?\b|^ornament|^decor|\brule\b|^divider/i.test(owner.name)) { icons++; continue; }
    // a local component counts only from the kit page; a library one has no page here
    if (!mc.remote) { const p = pageOf(owner); if (!p || p.id !== '90001:1') continue; }
    if (!parts[owner.id]) parts[owner.id] = { id: owner.id, name: owner.name.trim(), size: Math.round(owner.width) + 'x' + Math.round(owner.height), uses: 0, ...(mc.remote ? { library: true } : {}) };
    parts[owner.id].uses++; mine[owner.id] = (mine[owner.id] || 0) + 1;
  }
}
// pick round-robin across screens; on each screen the components that ONLY this screen has come first (they make the screen what it is —
// a popover, a progress bar), then the shared ones (sidebar, buttons), each group by use count.
// Verified: a global «most used» list filled the 12 places with repeated rows and sidebar items and missed the review popover.
const screensOf = id => Object.values(perScreen).filter(m => m[id]).length;
const queues = Object.values(perScreen).map(m => Object.keys(m).sort((a, b) => (screensOf(a) > 1) - (screensOf(b) > 1) || m[b] - m[a]));
const picked = [];
for (let round = 0; picked.length < 12 && queues.some(q => q.length > round); round++)
  for (const q of queues) { const id = q[round]; if (id && !picked.includes(id) && picked.length < 12) picked.push(id); }
const all = Object.values(parts);
return { parts: picked.map(id => parts[id]), skipped: { decorationAndIcons: icons, library, more: all.filter(x => !picked.includes(x.id)).map(x => x.name) } };
