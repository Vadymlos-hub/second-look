// kit-pairs.js — for the verifier (step 8): finds each CHANGED kit component in the original kit and in the working copy kit,
// so the orchestrator can shoot it «before» and «after». READ-ONLY.
// Why: a component change also reaches screens outside the review, and the working copy holds only the screens under review.
// Shooting every such screen would take tens of minutes on a large file; the component itself (all its variants) is 2–5 shots,
// whatever the number of screens. The list of affected screens still goes to the designer (component-usage.js).
// Substitute __NAMES__ — names of the changed component sets / components (from the batch logs, as in the kit),
//             __KIT_COPY_ID__ — ID of the page «UI KIT-pipeline-copy-R<NN>»; run via use_figma (fileKey SecondLookExampleFileKey0).
// Returns { pairs: [{ name, before: '<id in UI KIT>', after: '<id in the copy>', size }], missing: [...] }.
// Then: get_screenshot of each `before` / `after` (maxDimension 1200, all calls in one message) into verify/before|after/kit-<name>.png.
const NAMES = __NAMES__;
const owners = async pageId => {
  const page = await figma.getNodeByIdAsync(pageId); await page.loadAsync();
  const map = {};
  for (const n of page.findAllWithCriteria({ types: ['COMPONENT_SET', 'COMPONENT'] })) {
    if (n.type === 'COMPONENT' && n.parent && n.parent.type === 'COMPONENT_SET') continue; // variants belong to their set
    const k = n.name.trim(); (map[k] = map[k] || []).push(n); // several components may share a name — keep them all, in page order
  }
  return map;
};
const A = await owners('90001:1'), B = await owners('__KIT_COPY_ID__');
const pairs = [], missing = [];
for (const name of [...new Set(NAMES.map(x => x.trim()))]) {
  const a = A[name] || [], b = B[name] || [];
  if (!a.length || !b.length) { missing.push(name + (a.length ? ' (not in the copy)' : ' (not in UI KIT)')); continue; }
  // the copy page is cloned node by node, so the n-th component with this name in UI KIT is the n-th one in the copy
  for (let i = 0; i < Math.min(a.length, b.length); i++) pairs.push({ name: a.length > 1 ? name + ' #' + (i + 1) : name, before: a[i].id, after: b[i].id, size: Math.round(b[i].width) + 'x' + Math.round(b[i].height) });
}
return { pairs, missing };
