// Second Look — the plugin's main thread (Figma sandbox). The window (ui.html) talks to the bridge;
// this side is the only one that touches the document:
//   identity      — a stable id of this file (plugin data on the root), so the bridge knows which kit it belongs to
//   focus / back  — jump to a finding's layers and come back to where the designer was
//   report:build  — lay a run's report out as a page «Second Look · Report R01» (exportable to PDF by Figma)
//   exec          — Figma code from the pipeline's agents, sent through the bridge
//   size          — two window sizes: narrow (next to the design) and wide (focused work)
const SIZES = { narrow: [380, 640], wide: [900, 640], mini: [380, 48] };   // mini: one status line while Claude works
figma.showUI(__html__, { width: SIZES.narrow[0], height: SIZES.narrow[1], title: "Second Look", themeColors: false });

const DOC_KEY = "second-look-doc";
function docId() {
  let id = figma.root.getPluginData(DOC_KEY);
  if (!id) {
    id = "d" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
    figma.root.setPluginData(DOC_KEY, id);
  }
  return id;
}

// ── focus and back ─────────────────────────────────────────────────────────
// Like going to a main component and back: before each jump the current page, viewport and selection are
// kept, and «back» restores the last one. The viewport fits the screen (top-level frame) around the layers,
// so a 16 px label is seen in its context, and the layers themselves are selected.
const backStack = [];
const pageOf = (n) => { let p = n; while (p && p.type !== "PAGE") p = p.parent; return p; };
const screenOf = (n) => { let p = n; while (p.parent && p.parent.type !== "PAGE") p = p.parent; return p; };

async function focus(ids) {
  const found = [], missing = [];
  for (const id of Array.isArray(ids) ? ids.slice(0, 50) : []) {
    const n = typeof id === "string" ? await figma.getNodeByIdAsync(id) : null;
    if (n && n.type !== "PAGE" && n.type !== "DOCUMENT") found.push(n); else missing.push(id);
  }
  if (!found.length) return { ok: false, shown: 0, missing };
  const page = pageOf(found[0]);
  const here = found.filter((n) => pageOf(n) === page);
  backStack.push({ page: figma.currentPage.id, center: { x: figma.viewport.center.x, y: figma.viewport.center.y },
                   zoom: figma.viewport.zoom, selection: figma.currentPage.selection.map((n) => n.id) });
  if (backStack.length > 30) backStack.shift();
  if (page !== figma.currentPage) await figma.setCurrentPageAsync(page);
  const screens = [...new Set(here.map(screenOf))];
  figma.viewport.scrollAndZoomIntoView(screens);
  page.selection = here;
  return { ok: true, shown: here.length, missing, elsewhere: found.length - here.length, canBack: backStack.length };
}

async function back() {
  const p = backStack.pop();
  if (!p) return { ok: false, canBack: 0 };
  const page = await figma.getNodeByIdAsync(p.page);
  if (page && page.type === "PAGE") {
    if (page !== figma.currentPage) await figma.setCurrentPageAsync(page);
    const sel = [];
    for (const id of p.selection) { const n = await figma.getNodeByIdAsync(id); if (n) sel.push(n); }
    page.selection = sel;
  }
  figma.viewport.center = p.center;
  figma.viewport.zoom = p.zoom;
  return { ok: true, canBack: backStack.length };
}

// ── report page ────────────────────────────────────────────────────────────
const RT = {
  uk: { report: "Звіт", merged: "злито в оригінал", notMerged: "ще не злито", found: "знахідок", approved: "прийнято",
        done: "виправлено", declined: "відхилено", deferred: "відкладено", screens: "Екрани: до і після", before: "До", after: "Після",
        fixed: "Що виправлено", notFixed: "Що не виправляли", problems: "Нові проблеми після правок", note: "Коментар дизайнера",
        did: "Пропозиція", verdict: { done: "Перевірено: виконано", partly: "Перевірено: частково", "not done": "Перевірено: не виконано" },
        noVerdict: "Ще не перевірено", none: "—", screen: "Екран", changes: "Зміни на цьому екрані", noChanges: "Без змін на цьому екрані",
        otherChanges: "Інші зміни", failed: "Не вдалося показати цей екран", needsLibrary: "Потрібно в бібліотеці", needsOriginal: "Потрібно в оригіналі",
        status: { done: "Виконано", partly: "Частково", "not done": "Не виконано", library: "Чекає на бібліотеку", "cannot check": "Не вдалося перевірити", "": "Ще не перевірено" } },
  en: { report: "Report", merged: "merged into the original", notMerged: "not merged yet", found: "findings", approved: "accepted",
        done: "fixed", declined: "declined", deferred: "deferred", screens: "Screens: before and after", before: "Before", after: "After",
        fixed: "What was fixed", notFixed: "Not fixed", problems: "New issues after the edits", note: "Designer's comment",
        did: "Proposal", verdict: { done: "Verified: done", partly: "Verified: partly", "not done": "Verified: not done" },
        noVerdict: "Not verified yet", none: "—", screen: "Screen", changes: "Changes on this screen", noChanges: "No changes on this screen",
        otherChanges: "Other changes", failed: "Couldn't lay out this screen", needsLibrary: "Needed in the library", needsOriginal: "Needed in the original",
        status: { done: "Done", partly: "Partly", "not done": "Not done", library: "Waiting on the library", "cannot check": "Couldn't verify", "": "Not verified yet" } },
};
const INK = { r: 0.09, g: 0.09, b: 0.11 }, MUTED = { r: 0.4, g: 0.4, b: 0.43 }, CARD = { r: 0.96, g: 0.96, b: 0.97 };
const WHITE = { r: 1, g: 1, b: 1 }, OK = { r: 0.08, g: 0.45, b: 0.22 }, WARN = { r: 0.62, g: 0.3, b: 0.02 };
const W = 1200;

function frame(name, dir, gap, pad, fill) {
  const f = figma.createFrame();
  f.name = name;
  f.layoutMode = dir;
  f.itemSpacing = gap;
  f.paddingTop = f.paddingBottom = f.paddingLeft = f.paddingRight = pad;
  f.fills = fill ? [{ type: "SOLID", color: fill }] : [];
  f.primaryAxisSizingMode = "AUTO";
  f.counterAxisSizingMode = "AUTO";
  return f;
}
function text(parent, chars, size, style, color, fill) {
  const t = figma.createText();
  t.fontName = { family: "Inter", style: style || "Regular" };
  t.characters = String(chars == null ? "" : chars) || " ";
  t.fontSize = size;
  t.fills = [{ type: "SOLID", color: color || INK }];
  parent.appendChild(t);
  if (fill) { t.layoutSizingHorizontal = "FILL"; t.textAutoResize = "HEIGHT"; }
  return t;
}
function section(page, name, y) {
  const f = frame(name, "VERTICAL", 24, 64, WHITE);
  page.appendChild(f);
  f.resize(W, 100);
  f.primaryAxisSizingMode = "AUTO";
  f.cornerRadius = 24;
  f.x = 0; f.y = y;
  return f;
}

const ACCENT = { r: 0.15, g: 0.39, b: 0.92 };
const PIC_W = 320;        // a phone screen's picture on the sheet
const PIC_W_WIDE = 512;   // a desktop / tablet screen's picture: two side by side fill the sheet
// The largest side Figma keeps of an image; a bigger export is shrunk by Figma anyway.
const IMG_MAX = 4096;
// How sharp the live «after» is: twice the screen, unless that would go past what Figma keeps.
function exportScale(w, h) { return Math.max(0.25, Math.min(1, IMG_MAX / Math.max(w || 1, h || 1))); }

// The width and height written in a PNG's header (bytes 16–23) — instant, no waiting on Figma.
function pngSize(b) {
  if (!b || b.length < 24 || b[1] !== 0x50 || b[2] !== 0x4E || b[3] !== 0x47) return null;
  const u32 = (i) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
  const width = u32(16), height = u32(20);
  return width && height ? { width, height } : null;
}
// A Figma call the report may wait for — but never forever: after ms it gives up with the fallback.
function within(promise, ms, fallback) {
  let timer = null;
  const late = new Promise((res) => { timer = setTimeout(() => res(fallback), ms); });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

// Is the item about this screen? (its layers, or its «screen» field: «04_cards», «04», «04, 05»)
function onScreen(it, key) {
  if ((it.nodes || []).some((n) => n.screen === key)) return true;
  const nn = (/^(\d+)/.exec(key) || [])[1];
  const sc = String(it.screen || "");
  if (sc.indexOf(key) >= 0) return true;
  return !!nn && sc.split(/[^0-9]+/).indexOf(nn) >= 0;
}

// The changed places of a screen, in picture coordinates: per item, one box per changed layer of THIS screen.
// Left out: layers of other screens, layers that are gone (e.g. removed badges), the screen itself and containers
// covering a quarter of the screen or more (a spacing fix of a whole section) — a mark there shows nothing.
// The picture is an export of the screen, which includes what its effects draw outside the frame: positions are
// taken against the render bounds, the same area the picture shows.
// Boxes are in screen px from the render bounds' corner; `area` is the render bounds' size — the picture's frame.
async function markBoxes(screenId, mine, key) {
  const out = [];
  let screen = null;
  try { screen = screenId ? await within(figma.getNodeByIdAsync(screenId), 5000, null) : null; } catch (e) { screen = null; }
  const sb = screen && (screen.absoluteRenderBounds || screen.absoluteBoundingBox);
  const fb = screen && screen.absoluteBoundingBox;
  out.area = sb && sb.width ? { width: sb.width, height: sb.height } : null;
  out.screenWidth = fb ? fb.width : null;
  if (!sb || !sb.width || !fb) return out;
  // inside this screen? (a changed kit component, or a layer of another screen, is not marked here)
  const inside = (node) => {
    for (let p = node, d = 0; p && d < 300; p = p.parent, d++) if (p.id === screen.id) return true;
    return false;
  };
  for (let i = 0; i < mine.length; i++) {
    let boxes = [];
    // the layers the edit really changed; only an item given without them (older data) falls back to its layers
    const list = Array.isArray(mine[i].changed) ? mine[i].changed : (mine[i].nodes || []);
    for (const n of list) {
      if (n.screen && key && n.screen !== key) continue;
      if (n.id === screenId) continue;
      let node = null;
      try { node = await within(figma.getNodeByIdAsync(n.id), 3000, null); } catch (e) { node = null; }
      const b = node && node.absoluteBoundingBox;
      if (!b || !b.width || !b.height) continue;
      if (node.parent !== undefined && !inside(node)) continue;
      if (b.width * b.height >= fb.width * fb.height * 0.25) continue;
      boxes.push({ x: b.x - sb.x, y: b.y - sb.y, w: b.width, h: b.height });
    }
    // «the new pagination row in the table, with its page buttons»: a big holder (the table) gives way to what it holds;
    // a small one (the row) stands for what is inside it — one outline around the whole new row, not around each button
    const holds = (a, b) => a !== b && a.x <= b.x && a.y <= b.y && a.x + a.w >= b.x + b.w && a.y + a.h >= b.y + b.h && a.w * a.h > b.w * b.h;
    const small = (a) => a.w * a.h <= fb.width * fb.height * 0.08;
    boxes = boxes.filter((a) => !boxes.some((b) => holds(a, b) && !small(a)));
    boxes = boxes.filter((a) => !boxes.some((b) => holds(b, a) && small(b)));
    if (boxes.length) out.push({ n: i + 1, boxes: boxes.sort((a, b) => a.y - b.y || a.x - b.x) });
  }
  return out;
}

// A screen picture with its marks on top (a plain frame: the marks are placed by coordinates):
// a thin outline around every changed layer, and the item's number once, at the first outline — never on another number.
// A small number tab sitting on top of an outline's corner — outside the outlined place, so it never hides the change.
const TAB = 16;
async function picture(img, size, w, name, marks, area) {
  const h = Math.round(w * size.height / size.width);
  const holder = figma.createFrame();
  holder.name = name;
  holder.resize(w, h);
  holder.cornerRadius = 12;
  holder.clipsContent = true;
  holder.fills = img ? [{ type: "IMAGE", scaleMode: "FILL", imageHash: img.hash }] : [{ type: "SOLID", color: CARD }];
  const k = area && area.width ? w / area.width : 0;
  const dots = [];
  for (const m of k ? marks : []) {
    const boxes = m.boxes.map((b) => ({ x: b.x * k - 2, y: b.y * k - 2, w: Math.max(4, b.w * k + 4), h: Math.max(4, b.h * k + 4) }));
    for (const b of boxes) {
      const r = figma.createFrame();
      r.name = `mark ${m.n}`;
      r.fills = [];
      r.strokes = [{ type: "SOLID", color: ACCENT }];
      r.strokeWeight = 1.5;
      r.cornerRadius = 3;
      holder.appendChild(r);
      r.resize(b.w, b.h);
      r.x = b.x; r.y = b.y;
    }
    // the tab: above the first outline's left corner, or below it when there is no room above
    const first = boxes[0];
    let dx = Math.max(0, Math.min(w - TAB, first.x)), dy = first.y - TAB - 1;
    if (dy < 0) dy = Math.min(h - TAB, first.y + first.h + 1);
    while (dots.some((d) => Math.abs(d.x - dx) < TAB + 2 && Math.abs(d.y - dy) < TAB + 2) && dx < w - TAB) dx += TAB + 2;
    dots.push({ x: dx, y: dy });
    const dot = frame(`${m.n}`, "HORIZONTAL", 0, 0, ACCENT);
    dot.primaryAxisSizingMode = "FIXED"; dot.counterAxisSizingMode = "FIXED";
    dot.primaryAxisAlignItems = "CENTER"; dot.counterAxisAlignItems = "CENTER";
    dot.resize(TAB, TAB);
    dot.cornerRadius = 4;
    holder.appendChild(dot);
    text(dot, String(m.n), 10, "Bold", WHITE);
    dot.x = dx; dot.y = dy;
  }
  return holder;
}

// One change: its number (as on the picture), what it was about, what became of it, the designer's comment.
// A long sentence cut to its first clause, at most n characters; an item ID in brackets at the end is kept.
function short(s, n) {
  const str = String(s || "").replace(/\s+/g, " ").trim();
  const id = (/\(((?:UX|UI|CH)[-A-Z0-9, +]*)\)\s*$/.exec(str) || [])[1];
  let out = str.replace(/\s*\((?:UX|UI|CH)[-A-Z0-9, +]*\)\s*$/, "");
  // the first clause: up to a full stop, «;», «:» or a «, щоб / , so that» explanation
  const stop = out.search(/[.;:](\s|$)|, (щоб|so that|because|бо|адже) /);
  if (stop > 20) out = out.slice(0, stop);
  // «<what> — <details>»: a long enough head says it all
  const dash = out.indexOf(" — ");
  if (dash >= 25) out = out.slice(0, dash);
  if (out.length > n) out = out.slice(0, out.lastIndexOf(" ", n - 1) > 20 ? out.lastIndexOf(" ", n - 1) : n - 1) + "…";
  return id ? `${out} (${id})` : out;
}

// One line under the pictures: the number as on «after», the item, what became of it.
function legendRow(parent, it, n, t, marked) {
  const row = frame(it.fid, "HORIZONTAL", 10, 0, null);
  row.counterAxisAlignItems = "CENTER";
  parent.appendChild(row);
  row.layoutSizingHorizontal = "FILL";
  const dot = frame(`${n}`, "HORIZONTAL", 0, 0, marked ? ACCENT : { r: 0.78, g: 0.78, b: 0.8 });
  dot.primaryAxisSizingMode = "FIXED"; dot.counterAxisSizingMode = "FIXED";
  dot.primaryAxisAlignItems = "CENTER"; dot.counterAxisAlignItems = "CENTER";
  dot.resize(TAB + 4, TAB + 4);
  dot.cornerRadius = 4;
  row.appendChild(dot);
  text(dot, String(n), 11, "Bold", WHITE);
  text(row, it.fid, 14, "Semi Bold", MUTED);
  const title = text(row, short(it.title, 90), 14, "Regular", INK);
  title.layoutGrow = 1;
  title.textAutoResize = "HEIGHT";
  const st = it.status || "";
  text(row, t.status[st] || t.status[""], 14, "Semi Bold", st === "done" ? OK : st === "library" ? MUTED : WARN);
}

function itemCard(parent, it, n, t, marked = true) {
  const card = frame(it.fid, "VERTICAL", 4, 12, CARD);
  card.cornerRadius = 12;
  parent.appendChild(card);
  card.layoutSizingHorizontal = "FILL";
  const head = frame("Head", "HORIZONTAL", 8, 0, null);
  head.counterAxisAlignItems = "CENTER";
  card.appendChild(head);
  if (n != null) {
    const dot = frame(`${n}`, "HORIZONTAL", 0, 0, marked ? ACCENT : { r: 0.78, g: 0.78, b: 0.8 });
    dot.primaryAxisSizingMode = "FIXED"; dot.counterAxisSizingMode = "FIXED";
    dot.primaryAxisAlignItems = "CENTER"; dot.counterAxisAlignItems = "CENTER";
    dot.resize(22, 22);
    dot.cornerRadius = 11;
    head.appendChild(dot);
    text(dot, String(n), 12, "Bold", WHITE);
  }
  text(head, it.fid, 13, "Semi Bold", MUTED);
  const st = it.status || "";
  text(head, t.status[st] || t.status[""], 13, "Semi Bold", st === "done" ? OK : st === "library" ? MUTED : WARN);
  // short and clear: what it was about in one line — the details live in the run, not in the report
  text(card, short(it.title, 90), 15, "Semi Bold", INK, true);
}

// parts: which sections to lay out — {cover, screens, notFixed, needs, problems}; all on when not given.
async function buildReport(r, parts) {
  const on = (k) => !parts || parts[k] !== false;
  for (const style of ["Regular", "Semi Bold", "Bold"]) await figma.loadFontAsync({ family: "Inter", style });
  const t = RT[r.lang] || RT.en;
  const name = `Second Look · ${t.report} ${r.run}`;
  let page = figma.root.children.find((p) => p.name === name);
  if (page) { await page.loadAsync(); for (const c of [...page.children]) c.remove(); }
  else { page = figma.createPage(); page.name = name; }
  await figma.setCurrentPageAsync(page);
  const made = [];
  let y = 0;
  const next = (f) => { made.push(f.id); y += f.height + 80; };

  // cover
  if (on("cover")) {
  const cover = section(page, `${r.run} · ${t.report}`, y);
  text(cover, `Second Look · ${t.report}`, 16, "Semi Bold", MUTED);
  text(cover, `${r.product} — ${r.flow || r.run}`, 48, "Bold", INK, true);
  text(cover, `${r.run} · ${r.date} · ${r.merged ? t.merged : t.notMerged}`, 18, "Regular", MUTED);
  const stats = frame("Stats", "HORIZONTAL", 16, 0, null);
  cover.appendChild(stats);
  const c = r.counts;
  for (const [n, label] of [[c.findings, t.found], [c.approved, t.approved], [`${c.done}/${c.approved}`, t.done], [c.declined, t.declined], [c.deferred, t.deferred]]) {
    const s = frame(label, "VERTICAL", 4, 20, CARD);
    s.cornerRadius = 16;
    stats.appendChild(s);
    text(s, String(n), 40, "Bold");
    text(s, label, 14, "Regular", MUTED);
  }
  next(cover);
  }

  // one sheet per screen (one PDF page each): before | after with numbered marks on the changed places | the list of
  // its changes with the same numbers, each with what became of it
  const items = r.approved || [];
  const placed = new Set();
  const problems = [];   // what could not be laid out — told to the designer, not thrown
  if (on("screens")) {
    for (const s of r.screens || []) {
      const mine = items.filter((it) => onScreen(it, s.key));
      if (!s.before && !s.after && !mine.length) continue;
      mine.forEach((it) => placed.add(it.fid));
      const sheet = section(page, `${t.screen} · ${s.name}`, y);
      text(sheet, `${t.screen} · ${s.name}`, 28, "Bold");
      // one screen's failure must not cost the rest of the report: its sheet says what went wrong, the others are built
      try {
      if (figma.notify) { try { figma.notify(`${t.report}: ${s.name}…`, { timeout: 1500 }); } catch (e) { /* only a hint */ } }
      // A merged run's «after» is the screen as it is in the file now — taken live here, never an older picture
      // (a screenshot saved while Figma Desktop still lagged behind the edits once showed «after» = «before»).
      // At the screen's own size: a bigger export can keep Figma busy so long that the report looks stuck.
      if (r.merged && s.node) {
        try {
          const n = await within(figma.getNodeByIdAsync(s.node), 5000, null);
          const live = n && "exportAsync" in n && n.width > 0 ? await within(n.exportAsync({ format: "PNG", constraint: { type: "SCALE", value: exportScale(n.width, n.height) } }), 15000, null) : null;
          if (live) s.after = live;
        } catch (e) { /* the saved picture stays */ }
      }
      // the marks go on the picture that shows the screen as it is in the file now: «after» when merged, else «before»
      // (an unmerged run: the changed layers are in the working copy — that screen, while it exists, shows where)
      const markOn = r.merged || !s.copyNode ? (r.merged ? "after" : "before") : (s.after ? "after" : "before");
      // only what really changed gets a mark: not done / waiting for the library / unchecked items keep their number in the list only
      const changed = mine.map((it) => (["not done", "library", "cannot check"].includes(it.status) ? Object.assign({}, it, { nodes: [], changed: [] }) : it));
      const boxes = await markBoxes(r.merged ? s.node : (s.copyNode || s.node), changed, s.key);
      const marked = new Set(boxes.map((m) => m.n));
      // just the two screens, before | after; thin blue outlines with numbers on the changed places
      const known = (s.before && pngSize(s.before)) || (s.after && pngSize(s.after));
      const screenW = boxes.screenWidth || (known && known.width) || 402;
      const picW = screenW > 600 ? PIC_W_WIDE : PIC_W;
      const pics = frame("Screens", "HORIZONTAL", 24, 0, null);
      sheet.appendChild(pics);
      for (const [key, label] of [["before", t.before], ["after", t.after]]) {
        if (!s[key]) continue;
        const col = frame(label, "VERTICAL", 8, 0, null);
        pics.appendChild(col);
        text(col, label, 14, "Semi Bold", MUTED);
        const img = figma.createImage(s[key]);
        col.appendChild(await picture(img, pngSize(s[key]) || { width: 402, height: 874 }, picW, `${s.key} · ${label}`, key === markOn ? boxes : [], boxes.area));
      }
      // what the numbers mean: one line each. Blue — marked on «after»; grey — no single place to point at
      if (mine.length) {
        const list = frame(t.changes, "VERTICAL", 8, 0, null);
        sheet.appendChild(list);
        list.layoutSizingHorizontal = "FILL";
        mine.forEach((it, i) => legendRow(list, it, i + 1, t, marked.has(i + 1)));
      }
      } catch (e) {
        const msg = (e && e.message) || String(e);
        problems.push(`${s.name}: ${msg}`);
        text(sheet, `${t.failed}: ${msg}`, 14, "Regular", WARN, true);
      }
      next(sheet);
    }
  }
  // accepted items that sit on no screen of the run (e.g. a kit-wide change)
  const loose = items.filter((it) => !placed.has(it.fid));
  if (on("screens") && loose.length) {
    const ot = section(page, t.otherChanges, y);
    text(ot, `${t.otherChanges} · ${loose.length}`, 28, "Bold");
    loose.forEach((it) => itemCard(ot, it, null, t));
    next(ot);
  }
  // not fixed
  const rest = [...(r.declined || []).map((x) => [x, t.declined]), ...(r.deferred || []).map((x) => [x, t.deferred])];
  if (on("notFixed") && rest.length) {
    const nf = section(page, t.notFixed, y);
    text(nf, `${t.notFixed} · ${rest.length}`, 28, "Bold");
    for (const [it, how] of rest) {
      text(nf, `${it.fid} · ${how} — ${short(it.title, 80)}`, 15, "Regular", INK, true);
    }
    next(nf);
  }

  // what the library (or the original file) needs — the designer's to-do outside this run
  const needs = [[t.needsLibrary, r.needsLibrary || []], [t.needsOriginal, r.needsOriginal || []]].filter(([, l]) => l.length);
  if (on("needs") && needs.length) {
    const nd = section(page, t.needsLibrary, y);
    for (const [title, list] of needs) {
      text(nd, `${title} · ${list.length}`, 28, "Bold");
      list.forEach((line, i) => text(nd, `${i + 1}. ${short(line, 90)}`, 15, "Regular", INK, true));
    }
    next(nd);
  }

  // new problems
  if (on("problems") && (r.problems || []).length) {
    const np = section(page, t.problems, y);
    text(np, t.problems, 28, "Bold");
    for (const p of r.problems) text(np, p, 15, "Regular", INK, true);
    next(np);
  }

  const frames = [];
  for (const id of made) { const n = await within(figma.getNodeByIdAsync(id), 3000, null); if (n) frames.push(n); }
  if (frames.length) figma.viewport.scrollAndZoomIntoView(frames.slice(0, 1));
  return { ok: true, pageId: page.id, pageName: page.name, frameIds: made, warnings: problems };
}

// ── exec: code from the pipeline's agents ──────────────────────────────────
async function exec(code) {
  const fn = new Function("figma", `return (async () => { ${code} })();`);
  const value = await fn(figma);
  try { return JSON.parse(JSON.stringify(value === undefined ? null : value)); } catch (e) { return String(value); }
}

// ── the selection: screens for a new run ───────────────────────────────────
// Top-level frames the designer selected on the canvas (screens), for «Start a run».
const SCREEN_TYPES = ["FRAME", "COMPONENT", "INSTANCE", "SECTION"];
function selection() {
  const all = figma.currentPage.selection;
  const items = all.filter((n) => n.parent && n.parent.type === "PAGE" && SCREEN_TYPES.indexOf(n.type) >= 0)
    .slice(0, 20).map((n) => ({ id: n.id, name: n.name }));
  return { type: "selection", items, other: all.length - items.length };
}
if (typeof figma.on === "function") {
  figma.on("selectionchange", () => figma.ui.postMessage(selection()));
  figma.on("currentpagechange", () => figma.ui.postMessage(selection()));
}

// ── messages from the window ───────────────────────────────────────────────
figma.ui.onmessage = async (m) => {
  if (!m || typeof m !== "object") return;
  const reply = (o) => figma.ui.postMessage(o);
  try {
    if (m.type === "identity") { reply({ type: "identity", doc: docId(), name: figma.root.name }); return reply(selection()); }
    // the window's language: English unless the designer switched to Ukrainian (kept for this designer, in every file)
    if (m.type === "lang:get") {
      let lang = "en";
      try { lang = (figma.clientStorage && (await figma.clientStorage.getAsync("lang"))) === "uk" ? "uk" : "en"; } catch (e) { /* English */ }
      return reply({ type: "lang", lang });
    }
    if (m.type === "lang:set") {
      try { if (figma.clientStorage) await figma.clientStorage.setAsync("lang", m.lang === "uk" ? "uk" : "en"); } catch (e) { /* only this session */ }
      return;
    }
    // «Your turn»: a Figma toast at the bottom of the canvas, seen even with the plugin minimized; «Відкрити» opens it.
    if (m.type === "notify") {
      if (typeof figma.notify === "function") {
        figma.notify(String(m.text || "").slice(0, 140), { timeout: 12000, button: { text: String(m.button || "Open").slice(0, 20), action: () => { figma.ui.postMessage({ type: "expand" }); } } });
      }
      return;
    }
    // «Connect» on the no-bridge screen: Windows starts the bridge through the secondlook:// link (install.ps1).
    // Only this one link: the window can not make the plugin open anything else.
    if (m.type === "open-url") {
      if (m.url !== "secondlook://start") return reply({ type: "open-url:result", ok: false });
      try { figma.openExternal(m.url); return reply({ type: "open-url:result", ok: true }); }
      catch (e) { return reply({ type: "open-url:result", ok: false, error: (e && e.message) || String(e) }); }
    }
    if (m.type === "size") { const s = SIZES[m.mode] || SIZES.narrow; figma.ui.resize(s[0], s[1]); return reply({ type: "size", mode: SIZES[m.mode] ? m.mode : "narrow" }); }
    if (m.type === "focus") return reply(Object.assign({ type: "focus:result", fid: m.fid || null }, await focus(m.ids)));
    if (m.type === "back") return reply(Object.assign({ type: "back:result" }, await back()));
    if (m.type === "report:build") return reply(Object.assign({ type: "report:result" }, await buildReport(m.report, m.parts)));
    if (m.type === "exec") {
      try { return reply({ type: "exec:result", id: m.id, ok: true, value: await exec(m.code) }); }
      catch (e) { return reply({ type: "exec:result", id: m.id, ok: false, error: (e && e.message) || String(e) }); }
    }
  } catch (e) {
    reply({ type: "error", for: m.type, error: (e && e.message) || String(e) });
  }
};
