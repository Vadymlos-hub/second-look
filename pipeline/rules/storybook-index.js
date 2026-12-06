// storybook-index.js — list of components and stories from a published Storybook (source of truth for components).
// Run from the pipeline root:  node rules/storybook-index.js <Storybook URL> [--only "Button,Card"]
// Reads <URL>/index.json (Storybook 7+) or <URL>/stories.json (Storybook 6). Needs Node 18+ (built-in fetch).
// Writes rules/storybook-stories.json: [{ component, stories: [{ id, name, url }] }], where url is the story iframe for a screenshot.
// Reference screenshots are taken by the orchestrator with a browser tool (see /pipeline, step 3.2) into rules/ui-kit/<id>.png.
const fs = require('fs');
const [, , base, ...rest] = process.argv;
const opt = {}; for (let i = 0; i < rest.length; i += 2) opt[rest[i].replace(/^--/, '')] = rest[i + 1];
if (!base) { console.error('usage: node rules/storybook-index.js <Storybook URL> [--only "Button,Card"]'); process.exit(1); }
const root = base.replace(/\/(index\.html|\?.*)?$/, '').replace(/\/$/, '');
(async () => {
  let data = null;
  for (const f of ['index.json', 'stories.json']) {
    try { const r = await fetch(`${root}/${f}`); if (r.ok) { data = await r.json(); break; } } catch (e) { /* try the next one */ }
  }
  if (!data) { console.error(`Could not read ${root}/index.json or stories.json. Storybook must be published (static build or Chromatic) and accessible without login.`); process.exit(2); }
  const entries = Object.values(data.entries || data.stories || {}).filter(e => (e.type || 'story') === 'story');
  const only = opt.only ? new Set(opt.only.split(',').map(s => s.trim().toLowerCase())) : null;
  const byComp = {};
  for (const e of entries) {
    const comp = e.title || e.kind; const short = comp.split('/').pop();
    if (only && !only.has(short.toLowerCase()) && !only.has(comp.toLowerCase())) continue;
    (byComp[comp] ||= []).push({ id: e.id, name: e.name, url: `${root}/iframe.html?id=${encodeURIComponent(e.id)}&viewMode=story` });
  }
  const out = Object.entries(byComp).map(([component, stories]) => ({ component, stories }));
  fs.mkdirSync('rules', { recursive: true });
  fs.writeFileSync('rules/storybook-stories.json', JSON.stringify(out, null, 1));
  console.log(`components: ${out.length}, stories: ${out.reduce((n, c) => n + c.stories.length, 0)} → rules/storybook-stories.json`);
})();
