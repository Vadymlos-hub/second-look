// fill-verify.js — builds verify_input.md: substitutes {{RUN}}, {{DATE}}, {{ITEMS}}, {{LANGUAGE}} in verify_prompt.md.
// Run from the pipeline root:  node rules/fill-verify.js <RUN> <DATE> <items.md> <output verify_input.md>
// items.md is written by the orchestrator: accepted items in plain language (what should have changed, where), without execution details.
const fs = require('fs');
const [, , run, date, items, out] = process.argv;
if (!out) { console.error('usage: node rules/fill-verify.js <RUN> <DATE> <items.md> <out>'); process.exit(1); }
let lang = 'English'; try { if (JSON.parse(fs.readFileSync('pipeline.config.json', 'utf8')).language === 'uk') lang = 'Ukrainian'; } catch (e) { /* default English */ }
let t = fs.readFileSync('verify_prompt.md', 'utf8');
// the header above the first «---» is a note for the pipeline, not for the verifier — drop it
const cut = t.indexOf('\n---\n'); if (cut >= 0) t = t.slice(cut + 5).replace(/^\s+/, '');
t = t.split('{{RUN}}').join(run).split('{{DATE}}').join(date).split('{{LANGUAGE}}').join(lang).split('{{ITEMS}}').join(fs.readFileSync(items, 'utf8').trim());
fs.writeFileSync(out, t);
console.log('ok', out, t.includes('{{') ? '(unfilled {{…}} left)' : '');
