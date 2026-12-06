// board.js — prepares the triage board from the pipeline files and turns the designer's decisions into 04_triage.md.
// Board type — pipeline.config.json → board: "artifact" (claude.ai page https://claude.ai/artifact/second-look-example-board, default), "file" (markdown file 03_triage_board.md) or "plugin" (the Second Look plugin in Figma reads runs/run-NN/board/ and writes decisions-plugin/).
// Run from the pipeline root:
//   node rules/board.js findings NN --screens a,b --screen-names "Frame name 1|Frame name 2" [--flow "<flow, if all screens share one>"] [--date YYYY-MM-DD]
//       reads 01_ux_audit.md and 02_ui_audit.md → runs/run-NN/board/findings/*.json and
//       artifact: runs/run-NN/board/writes-findings-*.json (≤ 50 records each; only file paths — the text does not pass through the context)
//       file:     03_triage_board.md (the designer ticks decisions in it)
//       related findings (UX↔UI duplicates) — optional file runs/run-NN/board/related.json: {"UX-02":"UI-P01, UI-04", ...}
//   node rules/board.js triage NN --decisions <folder from ArtifactData query out_dir>   (artifact)
//   node rules/board.js triage NN --file [03_triage_board.md]                            (file)
//       [--flow ..] [--screens ..] → 04_triage.md; exit 3 = a finding without a decision (a reason is optional)
const fs = require('fs'), path = require('path');
const [, , mode, NN, ...rest] = process.argv;
const opt = {}; for (let i = 0; i < rest.length; i++) { const k = rest[i].replace(/^--/, ''); const v = rest[i + 1]; if (v === undefined || v.startsWith('--')) opt[k] = true; else { opt[k] = v; i++; } }
if (!mode || !/^\d\d$/.test(NN || '')) { console.error('usage: node rules/board.js <findings|triage> <NN> [...]'); process.exit(1); }
let cfg = {}; try { cfg = JSON.parse(fs.readFileSync('pipeline.config.json', 'utf8')); } catch (e) { /* defaults */ }
const lang = cfg.language === 'uk' ? 'uk' : 'en', boardType = cfg.board === 'file' || cfg.board === 'plugin' ? cfg.board : 'artifact';
const BOARD_FILE = '03_triage_board.md';
const runKey = 'r' + NN, base = `runs/run-${NN}/board`;
const abs = p => path.resolve(p).split(path.sep).join('/');
const cells = l => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(s => s.trim());
function table(md, heading) { // table rows under a heading (until the next ##)
  const i = md.search(new RegExp('^## (' + heading + ')', 'm')); if (i < 0) return [];
  const after = md.slice(i).split('\n').slice(1); const out = [];
  for (const l of after) { if (/^## /.test(l)) break; if (/^\|/.test(l) && !/^\|\s*(ID|#)\s*\|/.test(l) && !/^\|-/.test(l)) out.push(cells(l)); }
  return out;
}
function writeChunks(prefix, ops) { const files = []; for (let i = 0; i < ops.length; i += 50) { const f = `${base}/${prefix}-${i / 50 + 1}.json`; fs.writeFileSync(f, JSON.stringify(ops.slice(i, i + 50))); files.push(f); } return files; }
const ORDER = { 'UX': 0, 'UX-S': 1, 'UI': 2, 'UI-P': 3 };
const sortF = F => F.sort((a, b) => ORDER[a.group] - ORDER[b.group] || a.fid.localeCompare(b.fid, 'en', { numeric: true }));

// labels of the markdown board (the designer reads it in the chosen language; the parser accepts both languages)
const T = {
  en: { title: n => `Triage — review #${n}`, how: 'How to: for each finding put an `x` in ONE box on the «Decision:» line — `[x] accept`, `[x] decline` or `[x] defer`. In «Comment:» you may write how to do the fix (for accept) or a reason (for decline / defer) — optional. Proposals (UI-P) are optional: without a decision they are not executed. Do not change the IDs or the words after the boxes. When done, save the file and run **/pipeline**.',
    screens: 'Screens', flow: 'Flow', multi: 'Several screens at once', props: 'Proposals beyond the rules (optional)', sev: { 4: 'Critical', 3: 'Major', 2: 'Moderate', 1: 'Minor' },
    element: 'Element', seen: 'What the AI sees', now: 'What is there now', why: 'Why it is bad for the user', reasoning: 'Reasoning', proposal: 'Proposal', example: 'Example / standard', rule: 'Rule', conf: 'AI confidence', related: 'Related to', value: 'value', cost: 'cost',
    decision: 'Decision', opts: ['accept', 'decline', 'defer'], comment: 'Comment' },
  uk: { title: n => `Тріаж — перевірка №${n}`, how: 'Як працювати: для кожної знахідки постав `x` в ОДНУ клітинку в рядку «Рішення:» — `[x] прийняти`, `[x] відхилити` або `[x] відкласти`. У рядку «Коментар:» можна написати, як зробити правку (для «прийняти»), або причину (для «відхилити» / «відкласти») — необов\'язково. Пропозиції (UI-P) — за бажанням: без рішення вони не виконуються. Не змінюй ID і слова після клітинок. Коли закінчиш — збережи файл і запусти **/pipeline**.',
    screens: 'Екрани', flow: 'Сценарій', multi: 'Кілька екранів одразу', props: 'Пропозиції поза правилами (необов\'язково)', sev: { 4: 'Критично', 3: 'Серйозно', 2: 'Помірно', 1: 'Дрібниця' },
    element: 'Елемент', seen: 'Що бачить AI', now: 'Що зараз', why: 'Чим погано для користувача', reasoning: 'Обґрунтування', proposal: 'Пропозиція', example: 'Приклад / стандарт', rule: 'Правило', conf: 'Впевненість AI', related: 'Пов\'язано з', value: 'цінність', cost: 'ціна',
    decision: 'Рішення', opts: ['прийняти', 'відхилити', 'відкласти'], comment: 'Коментар' }
}[lang];
const DEC_WORD = { accept: 'approve', approve: 'approve', 'прийняти': 'approve', decline: 'decline', 'відхилити': 'decline', defer: 'defer', 'відкласти': 'defer' };

if (mode === 'findings') {
  const ux = fs.readFileSync('01_ux_audit.md', 'utf8'), ui = fs.readFileSync('02_ui_audit.md', 'utf8');
  const related = fs.existsSync(`${base}/related.json`) ? JSON.parse(fs.readFileSync(`${base}/related.json`, 'utf8')) : {};
  fs.mkdirSync(`${base}/findings`, { recursive: true });
  const docs = [];
  for (const c of table(ux, 'Findings|Знахідки')) { const [fid, title, screen, element, rule, seen, why, sev, proposal, confidence] = c; docs.push({ fid, group: 'UX', title, screen, element, rule, seen, why, sev: +sev, proposal, confidence }); }
  for (const c of table(ux, 'Missing states|Відсутні стани')) { const [fid, title, screen, missing, why, sev, proposal] = c; docs.push({ fid, group: 'UX-S', title, screen, element: missing, seen: missing, why, sev: +sev, proposal, confidence: '—', rule: '—' }); }
  for (const c of table(ui, 'Findings|Знахідки')) { const [fid, title, screen, element, rule, seen, why, sev, proposal, confidence] = c; docs.push({ fid, group: 'UI', title, screen, element, rule, seen, why, sev: +sev, proposal, confidence }); }
  for (const c of table(ui, 'Proposals|Пропозиції')) { const [fid, title, screen, now, proposal, why, example, value, cost] = c; docs.push({ fid, group: 'UI-P', title, screen, element: now, seen: now, why, proposal, example, value, cost, confidence: '—' }); }
  // rule names from rules/ux-rules.md and rules/ui-rules.md — so the board shows «H1 — Visibility of system status», «X2 — …»
  const RN = {}; for (const rf of ['rules/ux-rules.md', 'rules/ui-rules.md']) if (fs.existsSync(rf)) for (const m of fs.readFileSync(rf, 'utf8').matchAll(/^\|\s*\*\*([A-Za-z]+\d+)\*\*\s*\|\s*([^|]+?)\s*\|/gm)) RN[m[1]] = m[2].replace(/\*\*/g, '').slice(0, 80);
  for (const d of docs) if (d.rule && d.rule !== '—') { const codes = String(d.rule).split(/\s*,\s*/); if (codes.some(c => RN[c])) d.ruleName = codes.map(c => RN[c] ? c + ' — ' + RN[c] : c).join('; '); }
  const bad = docs.filter(d => !d.fid || !d.title || (d.group !== 'UI-P' && !(d.sev >= 1 && d.sev <= 4)));
  if (bad.length) { console.error('Format: rows without ID / «Short» / severity: ' + bad.map(d => d.fid || '?').join(', ')); process.exit(2); }
  const runDoc = { run: 'R' + NN, flow: typeof opt.flow === 'string' ? opt.flow : '', screens: String(opt.screens || '').split(',').filter(Boolean), screenNames: String(opt['screen-names'] || '').split('|').map(x => x.trim()).filter(Boolean), date: typeof opt.date === 'string' ? opt.date : new Date().toISOString().slice(0, 10), status: 'open', lang };
  fs.writeFileSync(`${base}/run.json`, JSON.stringify(runDoc));
  for (const d of docs) { d.runKey = runKey; if (related[d.fid]) d.related = related[d.fid]; fs.writeFileSync(`${base}/findings/${d.fid}.json`, JSON.stringify(d)); }
  const by = g => docs.filter(d => d.group === g).length;
  const sev = [4, 3, 2, 1].map(s => `${s}:${docs.filter(d => d.sev === s).length}`).join(' ');
  let where;
  if (boardType === 'artifact') {
    const ops = [{ op: 'set', collection: 'runs', doc_id: runKey, file_path: abs(`${base}/run.json`) }];
    for (const d of docs) ops.push({ op: 'set', collection: 'findings', doc_id: `${runKey}_${d.fid}`, file_path: abs(`${base}/findings/${d.fid}.json`) });
    where = 'batch files: ' + writeChunks('writes-findings', ops).join(', ');
  } else if (boardType === 'plugin') {
    where = 'plugin board: ' + base + '/findings (the Second Look plugin reads them)';
  } else {
    fs.writeFileSync(BOARD_FILE, boardMarkdown(runDoc, sortF(docs.slice())));
    where = 'board file: ' + BOARD_FILE;
  }
  console.log(`findings ${docs.length} (UX ${by('UX')}, UX-S ${by('UX-S')}, UI ${by('UI')}, UI-P ${by('UI-P')}) · levels ${sev}\n${where}`);
}

function boardMarkdown(r, F) {
  const cell = s => String(s || '—').replace(/\n+/g, ' ');
  const scr = r.screens, names = r.screenNames.length ? r.screenNames : scr;
  const numOf = x => (String(x).match(/\d{2}/) || [''])[0];
  // full screen key / frame name first, longest first («04_updates-error» before «04_updates»): two screens may share a number
  const byKey = s => { let t = String(s || ''); const hit = new Set(); scr.map((x, i) => [x, i]).concat(names.map((x, i) => [x, i])).filter(([x]) => x).sort((a, b) => b[0].length - a[0].length).forEach(([x, i]) => { if (t.includes(x)) { hit.add(i); t = t.split(x).join(' '); } }); return [...hit]; };
  const secOf = f => { if (f.group === 'UI-P') return 'prop'; const k = byKey(f.screen); if (k.length) return k.length > 1 ? 'multi' : 's' + k[0]; const u = [...new Set(String(f.screen || '').match(/\d{2}/g) || [])]; if (u.length > 1 || /,/.test(f.screen || '')) return 'multi'; const i = scr.findIndex(x => numOf(x) === u[0]); return i >= 0 ? 's' + i : (scr.length === 1 ? 's0' : 'multi'); };
  const sections = scr.map((x, i) => ['s' + i, names[i] || x]).concat([['multi', T.multi], ['prop', T.props]]);
  let md = `# ${T.title(+NN)} · ${r.date}\n\n- ${T.screens}: ${names.join(' · ')}${r.flow ? `\n- ${T.flow}: ${r.flow}` : ''}\n\n> ${T.how}\n`;
  for (const [sec, title] of sections) {
    const fs_ = F.filter(f => secOf(f) === sec); if (!fs_.length) continue;
    md += `\n## ${title}\n`;
    for (const f of fs_) {
      const prop = f.group === 'UI-P';
      md += `\n### ${f.fid} · ${prop ? `${T.value} ${cell(f.value)}, ${T.cost} ${cell(f.cost)}` : `${T.sev[f.sev] || f.sev} (${f.sev})`} · ${cell(f.title)}\n\n`;
      md += `- **${T.element}:** ${cell(f.element)}\n`;
      if (!prop || f.seen !== f.element) md += `- **${prop ? T.now : T.seen}:** ${cell(f.seen)}\n`;
      md += `- **${prop ? T.reasoning : T.why}:** ${cell(f.why)}\n- **${T.proposal}:** ${cell(f.proposal)}\n`;
      if (prop) md += `- **${T.example}:** ${cell(f.example)}\n`;
      else if (f.rule && f.rule !== '—') md += `- **${T.rule}:** ${cell(f.ruleName || f.rule)}${f.confidence && f.confidence !== '—' ? ` · **${T.conf}:** ${cell(f.confidence)}` : ''}\n`;
      if (f.related) md += `- **${T.related}:** ${f.related}\n`;
      md += `\n${T.decision}: ${T.opts.map(o => `[ ] ${o}`).join('  ')}\n${T.comment}: \n\n---\n`;
    }
  }
  return md;
}

function parseBoardFile(file) { // → { fid: {decision, reason} }, problems
  const md = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  const dec = {}, problems = [];
  for (const block of md.split(/^### /m).slice(1)) {
    const fid = (block.match(/^(UX-S\d+|UX-\d+|UI-P\d+|UI-\d+)/) || [])[1]; if (!fid) continue;
    const dl = block.match(/^(?:Decision|Рішення):(.*)$/m);
    let decision = null;
    if (dl) {
      const ticked = [...dl[1].matchAll(/\[\s*[xхXХ✓✔]\s*\]\s*([^\s\[]+)/g)].map(m => DEC_WORD[m[1].toLowerCase()]).filter(Boolean);
      if (ticked.length > 1) problems.push(`${fid}: several boxes ticked`); else decision = ticked[0] || null;
    }
    const cm = block.match(/^(?:Comment|Коментар):[ \t]*([\s\S]*?)(?=^---|^##|$(?![\s\S]))/m);
    const reason = cm ? cm[1].trim().replace(/\n+/g, ' ') : '';
    dec[fid] = { fid, decision, reason };
  }
  return { dec, problems };
}

if (mode === 'triage') {
  let dec = {}, problems = [];
  if (opt.file || boardType === 'file') {
    const file = typeof opt.file === 'string' ? opt.file : BOARD_FILE;
    ({ dec, problems } = parseBoardFile(file));
  } else {
    // decisions from the board: ArtifactData query decisions (runKey == rNN) with out_dir → JSON files
    const dd = opt.decisions; if (!dd) { console.error('--decisions <folder> is required (or board: "file")'); process.exit(1); }
    const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.json') ? [path.join(d, e.name)] : []);
    for (const f of walk(dd)) { const j = JSON.parse(fs.readFileSync(f, 'utf8')); const x = j.data || j; if (x.fid) dec[x.fid] = x; }
  }
  const F = sortF(fs.readdirSync(`${base}/findings`).map(f => JSON.parse(fs.readFileSync(`${base}/findings/${f}`, 'utf8'))));
  for (const f of F) if (!dec[f.fid]) dec[f.fid] = { fid: f.fid, decision: null, reason: '' };
  for (const f of F) { const d = dec[f.fid]; if (problems.some(p => p.startsWith(f.fid + ':'))) continue; if (f.group !== 'UI-P' && !d.decision) problems.push(`${f.fid}: no decision`); }
  if (problems.length) { console.error('not ready:\n' + problems.join('\n')); process.exit(3); }
  const mark = d => d && d.decision === 'approve' ? '✅' : d && d.decision === 'decline' ? '❌' : d && d.decision === 'defer' ? '⏸' : '— (proposal not chosen — not executed)';
  const cell = s => String(s || '').replace(/\|/g, '/').replace(/\n+/g, ' ');
  let out = `# 04_triage.md — triage\n\n- Run: R${NN}${typeof opt.flow === 'string' ? ' · Flow: ' + opt.flow : ''}${typeof opt.screens === 'string' ? ' · Screens: ' + opt.screens : ''}\n- Decisions: the designer, on the triage board (${boardType === 'file' || opt.file ? BOARD_FILE : boardType})\n- Sources: \`01_ux_audit.md\` (ux-auditor), \`02_ui_audit.md\` (ui-auditor)\n\n## Summary\n\n| ID | Sev. | Screen | Short | Decision |\n|---|---|---|---|---|\n`;
  for (const f of F) { const d = dec[f.fid]; out += `| ${f.fid} | ${f.sev || '—'} | ${cell(f.screen)} | ${cell(f.title)} | ${mark(d)}${d.reason ? ' «' + cell(d.reason.trim()) + '»' : ''} |\n`; }
  out += `\n## Accepted items (cards for the executor)\n\n`;
  for (const f of F.filter(f => dec[f.fid].decision === 'approve')) {
    const d = dec[f.fid];
    out += f.group === 'UI-P'
      ? `**${f.fid}** · value ${f.value} · cost ${f.cost} · ${cell(f.title)}. Now: ${cell(f.seen)}. → ${cell(f.proposal)}. Reasoning: ${cell(f.why)}. Example: ${cell(f.example)}.`
      : `**${f.fid}** · sev. ${f.sev} · ${f.rule} · ${cell(f.element)}. ${cell(f.seen)} Why it is bad: ${cell(f.why)} → ${cell(f.proposal)}. Confidence: ${cell(f.confidence)}.`;
    out += (f.related ? ` Related: ${f.related}.` : '') + (d.reason && d.reason.trim() ? ` **Designer comment: ${cell(d.reason.trim())}**` : '') + '\n\n';
  }
  const n = k => F.filter(f => dec[f.fid].decision === k).length;
  out += `## Total\n\n- Found: ${F.length} · Accepted: **${n('approve')}** · Declined: **${n('decline')}** · Deferred: **${n('defer')}**\n- AI mistakes: <the orchestrator fills in — ❌ where the reason says the finding is wrong>\n`;
  fs.writeFileSync('04_triage.md', out);
  console.log(`04_triage.md: ${F.length} findings · ✅ ${n('approve')} ❌ ${n('decline')} ⏸ ${n('defer')}`);
}
