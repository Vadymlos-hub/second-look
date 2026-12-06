// copy-refs.js — before deleting the working copy (step 10.5): finds instances OUTSIDE the working copy pages that use components
// from the working copy kit (e.g. the designer duplicated a screen from the copy onto another page). Deleting the copy would break them. READ-ONLY.
// ONE PAGE PER CALL (nested instances load fully only after switching to the page): run for EVERY page except the two working copy pages,
// all calls in one message, and join the results.
// Substitute: __PAGE_ID__ — the page to scan; __KIT_COPY_ID__ — ID of the page «UI KIT-pipeline-copy-R<NN>».
// Run via use_figma (fileKey SecondLookExampleFileKey0). Returns { page, count, frames: ['<top-level frame> (<id>): <n> instance(s)', …] }.
// count > 0 → do NOT delete the copy; tell the designer which frames depend on it (move them back to original components or delete them).
const page = await figma.getNodeByIdAsync('__PAGE_ID__'); await figma.setCurrentPageAsync(page);
const KIT_COPY = '__KIT_COPY_ID__';
const pageOf = n => { let p = n; while (p && p.type !== 'PAGE') p = p.parent; return p; };
let count = 0; const frames = [];
for (const frame of page.children) {
  if (!('findAllWithCriteria' in frame)) continue;
  const list = frame.type === 'INSTANCE' ? [frame, ...frame.findAllWithCriteria({ types: ['INSTANCE'] })] : frame.findAllWithCriteria({ types: ['INSTANCE'] });
  let n = 0;
  for (const inst of list) { const mc = await inst.getMainComponentAsync(); if (mc && !mc.remote) { const p = pageOf(mc); if (p && p.id === KIT_COPY) n++; } }
  if (n) { count += n; frames.push(`${frame.name.trim()} (${frame.id}): ${n} instance(s)`); }
}
return { page: page.name, count, frames: frames.slice(0, 20) };
