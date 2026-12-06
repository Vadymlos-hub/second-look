// screen-spec.js — «screen passport» for the UI auditor. READ-ONLY.
// Substitute __PAGE_ID__, __ROOT_ID__ and __PART__ (1 for the first call) and run via use_figma (fileKey SecondLookExampleFileKey0).
// The use_figma response is limited to 20 KB: a large screen is returned in parts. The first call (__PART__ = 1) ends with «> part 1 of K»;
// if K > 1, call again with __PART__ = 2…K and join the outputs in order (each part keeps its own «> fingerprint» line).
// Returns markdown text; it is saved to screens/<screen>.spec.md.
// Every element line ends with « · node <id>» — the Figma layer id. rules/locate.js uses it to point each finding at its layers
// (the plugin jumps there); rules/strip-ids.js removes it from the verifier's copies (ids differ between the original and the working copy).
// The last line is a fingerprint «> fingerprint: <lines> <sum>» of the element lines: `node rules/check-spec.js <file>`
// recomputes it from the saved file, so a passport that was not copied character for character is caught (and retaken).
const page = await figma.getNodeByIdAsync('__PAGE_ID__');
await figma.setCurrentPageAsync(page);
const root = await figma.getNodeByIdAsync('__ROOT_ID__');
const sv = x => typeof x === 'symbol' ? 'mixed' : x; // figma.mixed (different values per side)
// color tokens of this file: 'variables' (a Mapped variable is the token) or 'styles' (colors live as paint styles — a style is the token)
const STYLES = 'variables' === 'styles';
const hex = c => '#' + [c.r, c.g, c.b].map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join('').toUpperCase();
const vcache = {}, scache = {};
async function v(id) { if (!(id in vcache)) vcache[id] = await figma.variables.getVariableByIdAsync(id); return vcache[id]; }
async function resolve(id) { // -> {name, coll, value}
  const va = await v(id); if (!va) return null;
  const col = await figma.variables.getVariableCollectionByIdAsync(va.variableCollectionId);
  let val = va.valuesByMode[col.modes[0].modeId], guard = 0;
  while (val && typeof val === 'object' && val.type === 'VARIABLE_ALIAS' && guard++ < 6) { const t = await v(val.id); const c2 = await figma.variables.getVariableCollectionByIdAsync(t.variableCollectionId); val = t.valuesByMode[c2.modes[0].modeId]; }
  return { name: va.name, coll: col.name, value: val };
}
async function styleName(id) { if (!id || typeof id !== 'string') return null; if (!(id in scache)) { const s = await figma.getStyleByIdAsync(id); scache[id] = s ? s.name : null; } return scache[id]; }
async function paint(paints, styleId) {
  if (!Array.isArray(paints)) return 'mixed';
  const p = paints.find(x => x.visible !== false); if (!p) return null;
  if (p.type !== 'SOLID') return p.type.toLowerCase();
  const op = p.opacity !== undefined && p.opacity < 1 ? ` @${Math.round(p.opacity * 100)}%` : '';
  const sn = await styleName(styleId);
  // show both the style and the variable: a style over a variable is also a violation (the style overrides the token)
  if (p.boundVariables && p.boundVariables.color) { const r = await resolve(p.boundVariables.color.id); const tag = STYLES || r.coll === 'Mapped' ? '' : ` ⚠${r.coll}`; return `${sn ? 'style:' + sn + ' ' : ''}${r.name} ${hex(p.color)}${op}${tag}${sn && !STYLES ? ' ⚠not Mapped' : ''}`; }
  if (sn) return STYLES ? `style:${sn} ${hex(p.color)}${op}` : `style:${sn} ${hex(p.color)}${op} ⚠not Mapped`; // styles mode: the paint style IS the token
  return `${hex(p.color)}${op} ⚠hardcode`;
}
async function num(n, prop) {
  const b = n.boundVariables && n.boundVariables[prop];
  const val = sv(n[prop]);
  if (b) { const r = await resolve(b.id); return `${val}(${r.name.replace('Tailwind ', '')})`; }
  return val ? `${val}⚠` : `${val}`;
}
function bgOf(n) { let p = n.parent; while (p && p.type !== 'PAGE') { if ('fills' in p && Array.isArray(p.fills)) { const f = p.fills.find(x => x.visible !== false && x.type === 'SOLID' && (x.opacity ?? 1) > 0.5); if (f) return hex(f.color); } p = p.parent; } return '?'; }
const lines = [];
let count = 0;
async function walk(n, depth) {
  if (count > 400 || n.visible === false || /^Cursor/i.test(n.name)) return; // mouse cursor — illustration, not UI
  // a big group of shapes with no text and no component instances is an illustration / animation: one line instead of hundreds
  if (depth > 0 && n.type !== 'INSTANCE' && 'findAllWithCriteria' in n) {
    const shapes = n.findAllWithCriteria({ types: ['VECTOR', 'ELLIPSE', 'RECTANGLE', 'LINE', 'STAR', 'POLYGON', 'BOOLEAN_OPERATION'] }).length;
    if (shapes > 40 && n.findAllWithCriteria({ types: ['TEXT', 'INSTANCE'] }).length === 0) {
      lines.push(`${'  '.repeat(depth)}- ILLUSTRATION «${n.name}» ${Math.round(n.width)}×${Math.round(n.height)} · ${shapes} shapes (not listed) · node ${n.id}`); count++; return;
    }
  }
  const ind = '  '.repeat(depth);
  const sz = `${Math.round(n.width)}×${Math.round(n.height)}`;
  const parts = [];
  if (n.type === 'TEXT') {
    const segs = n.getStyledTextSegments(['textStyleId', 'fills', 'fillStyleId', 'fontSize', 'fontName', 'textDecoration']);
    const s = segs[0];
    const ts = (await styleName(s.textStyleId)) || `⚠no style ${s.fontName.family} ${s.fontName.style} ${s.fontSize}px`;
    parts.push(`style ${ts}`, `color ${await paint(s.fills, s.fillStyleId)}`, `on bg ${bgOf(n)}`);
    if (s.textDecoration && s.textDecoration !== 'NONE') parts.push(`decoration ${s.textDecoration}`);
    if (segs.length > 1) { const others = []; for (const x of segs.slice(1, 6)) others.push(`«${n.characters.slice(x.start, x.end).slice(0, 24)}»: ${(await styleName(x.textStyleId)) || x.fontSize + 'px'}, ${await paint(x.fills, x.fillStyleId)}${x.textDecoration !== 'NONE' ? ', ' + x.textDecoration : ''}`); parts.push(`segments: ${others.join(' | ')}`); }
    lines.push(`${ind}- TEXT «${n.characters.replace(/\s+/g, ' ').slice(0, 60)}» ${sz} · ${parts.join(' · ')} · node ${n.id}`); count++; return;
  }
  const isIcon = /^(Icon|Vector)/i.test(n.name) && n.type !== 'FRAME' || (n.type === 'INSTANCE' && /^Icon\//.test((await n.getMainComponentAsync())?.name || ''));
  let label = n.type;
  if (n.type === 'INSTANCE') { const mc = await n.getMainComponentAsync(); if (mc) label = `INSTANCE ⟨${mc.parent && mc.parent.type === 'COMPONENT_SET' ? mc.parent.name + ' / ' + mc.name : mc.name}⟩${mc.remote ? ' [library]' : ''}`; }
  if (isIcon) { const vec = n.type === 'VECTOR' ? n : (n.findOne ? n.findOne(x => x.type === 'VECTOR' || x.type === 'BOOLEAN_OPERATION') : null); let col = null; if (vec) { const f = await paint(vec.fills, vec.fillStyleId); const s = vec.strokes && vec.strokes.length ? await paint(vec.strokes, vec.strokeStyleId) : null; col = [f && 'fill ' + f, s && 'stroke ' + s].filter(Boolean).join(' · '); } lines.push(`${ind}- ICON ${n.name} ${sz}${col ? ' · ' + col : ''} · node ${n.id}`); count++; return; }
  if ('fills' in n) { const f = await paint(n.fills, n.fillStyleId); if (f) parts.push(`bg ${f}`); }
  if ('strokes' in n && n.strokes.length) { const s = await paint(n.strokes, n.strokeStyleId); if (s) parts.push(`border ${s} ${sv(n.strokeWeight)}px`); }
  if ('topLeftRadius' in n && n.topLeftRadius) parts.push(`radius ${await num(n, 'topLeftRadius')}`);
  if ('layoutMode' in n && n.layoutMode && n.layoutMode !== 'NONE') {
    parts.push(`${n.layoutMode === 'VERTICAL' ? '↓' : '→'} pad ${await num(n, 'paddingTop')}/${await num(n, 'paddingRight')}/${await num(n, 'paddingBottom')}/${await num(n, 'paddingLeft')}`);
    parts.push(n.primaryAxisAlignItems === 'SPACE_BETWEEN' ? 'gap auto' : `gap ${await num(n, 'itemSpacing')}`);
  } else if ((n.type === 'FRAME' || n.type === 'INSTANCE') && 'children' in n && n.children.length > 1) parts.push('no auto-layout');
  if ('effects' in n && n.effects.length) parts.push(`shadow ${(await styleName(n.effectStyleId)) || '⚠no effect style'}`);
  if (n.type === 'GROUP' && !parts.length) { for (const c of n.children) await walk(c, depth); return; }
  lines.push(`${ind}- ${label} «${n.name}» ${sz}${parts.length ? ' · ' + parts.join(' · ') : ''} · node ${n.id}`); count++;
  if ('children' in n) for (const c of n.children) await walk(c, depth + 1);
}
// fingerprint: number of element lines + sum of per-line hashes (additive, so the parts of a large screen can be checked together)
const fingerprint = ls => { let sum = 0; for (const l of ls) { let h = 5381; const t = l.replace(/\s+$/, ''); for (let i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0; sum = (sum + h) >>> 0; } return `> fingerprint: ${ls.length} ${sum}`; };
const PART = Number('__PART__') || 1;
await walk(root, 0);
const header = `# Screen passport: ${root.name.trim()}\n\n` +
  `> Generated from Figma (read-only). Format: type «name» width×height · properties.\n` +
  (STYLES ? `> Colors: \`style:<paint style> #HEX\` — the paint style is the color token; ⚠hardcode — a color without a style.` : `> Colors: \`Mapped-token #HEX\`; ⚠hardcode / ⚠not Mapped — color not from Mapped.`) + ` Spacing: value(variable); \`16⚠\` — no variable. «on bg» — nearest ancestor background (for contrast).\n` +
  `> INSTANCE ⟨Component / Variant⟩ — an instance of a UI KIT component; [library] — the component lives in a connected library file (read-only: only this instance's variant, properties and overrides can change). «node <id>» at the end of a line — the Figma layer id (for locating findings, not a property to judge).\n\n`;
// split the element lines into parts that fit the 20 KB response (UTF-8 bytes, with a margin for the header and the footer lines)
const bytes = t => { let n = 0; for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); n += c < 0x80 ? 1 : c < 0x800 ? 2 : (c >= 0xD800 && c < 0xDC00) ? (i++, 4) : 3; } return n; };
const LIMIT = 15000 - bytes(header); // the 20 KB limit applies to the JSON-encoded response — keep a margin
const parts = [[]]; let size = 0;
for (const l of lines) { const n = bytes(l) + 1; if (size + n > LIMIT && parts[parts.length - 1].length) { parts.push([]); size = 0; } parts[parts.length - 1].push(l); size += n; }
const K = parts.length, mine = parts[Math.min(PART, K) - 1];
return (PART === 1 ? header : '') + mine.join('\n') +
  (PART === K && count > 400 ? '\n\n…truncated at 400 elements' : '') + '\n\n' + fingerprint(mine) + `\n> part ${Math.min(PART, K)} of ${K}`;
