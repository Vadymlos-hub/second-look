// component-usage.js — on which OTHER screens (outside the review) the changed components are used. READ-ONLY.
// Needed because the working copy holds only the screens under review: a change to a shared component will reach other screens too,
// but they are not visible in the working copy. The orchestrator adds the result to the report before merge.
// ONE PAGE PER CALL: screens often live on several pages, and nested instances are only fully loaded after switching to the page
// (page.loadAsync() alone misses them — verified). The orchestrator runs this script for EVERY page except the UI KIT page and the
// working copy pages, all calls in one message (in parallel), and joins the results.
// Substitute: __PAGE_ID__ — the page to scan;
//             __NAMES__ — array of names of changed components or component sets (as in the kit: 'Update Card v2', 'Inline Error');
//             __EXCLUDE__ — array of IDs of the original screens under review (not listed).
// Run via use_figma (fileKey SecondLookExampleFileKey0). Returns { page, used: { '<component>': ['<screen>', …] } }.
const NAMES = __NAMES__, EXCLUDE = new Set(__EXCLUDE__);
const page = await figma.getNodeByIdAsync('__PAGE_ID__'); await figma.setCurrentPageAsync(page);
const used = {}; for (const n of NAMES) used[n] = [];
for (const frame of page.children) {
  if (EXCLUDE.has(frame.id) || !('findAllWithCriteria' in frame)) continue;
  const hit = new Set();
  for (const inst of frame.findAllWithCriteria({ types: ['INSTANCE'] })) {
    const mc = await inst.getMainComponentAsync(); if (!mc) continue;
    const name = mc.parent && mc.parent.type === 'COMPONENT_SET' ? mc.parent.name : mc.name;
    if (used[name] && !hit.has(name)) { hit.add(name); used[name].push(frame.name.trim()); }
  }
}
return { page: page.name, used };
