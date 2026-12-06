// report.js — the data of a run's report, for the plugin to lay out as a page in the Figma file
// («Second Look · Report R01»). Texts come from the kit's files; before/after screenshots as base64 PNG.
"use strict";
const fs = require("fs");
const path = require("path");
const kit = require("./kit");

const cells = (l) => l.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((s) => s.trim());

// 06_verify.md → {fid: {verdict, evidence, comment}} and the «New problems» lines.
function verify(kitDir, nn) {
  const runFile = path.join(kitDir, "runs", `run-${nn}`, "verify", "06_verify.md");
  const file = fs.existsSync(runFile) ? runFile : null;
  const out = { items: {}, problems: [] };
  if (!file) return out;
  let section = "";
  const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^## /.test(line)) { section = line.toLowerCase(); continue; }
    // not a table row, the separator, or a header row (the one right above the separator)
    if (!/^\|/.test(line) || /^\|\s*:?-/.test(line) || /^\|\s*:?-/.test(lines[i + 1] || "")) continue;
    const c = cells(line);
    if (/verdict/.test(section) && /^(UX|UI|CH)/.test(c[0])) {
      out.items[c[0]] = { should: c[1] || "", verdict: (c[2] || "").toLowerCase(), evidence: c[3] || "", comment: c[4] === "—" ? "" : (c[4] || "") };
    } else if (/new problem/.test(section) && c.join("").trim()) {
      out.problems.push(c.filter(Boolean).join(" · "));
    }
  }
  return out;
}

// The id of the original screen frame: the first «· node <id>» of its passport (the root frame line).
function screenNode(kitDir, key) {
  for (const f of [path.join(kitDir, "screens", `${key}.spec.md`)]) {
    try { const m = /· node (\d+:\d+)/.exec(fs.readFileSync(f, "utf8")); if (m) return m[1]; } catch (e) { /* no passport */ }
  }
  return null;
}

// 05_changes.md of this run: the status of each item in «Done», and the «Needed in the library / original» lists.
function changes(kitDir, nn) {
  const own = path.join(kitDir, "runs", `run-${nn}`, "05_changes.md");
  const root = path.join(kitDir, "05_changes.md");
  let text = "";
  for (const f of [own, root]) {
    try {
      const t = fs.readFileSync(f, "utf8");
      const m = /Run:\s*R0*(\d+)/.exec(t);
      if (!m || +m[1] === +nn) { text = t; break; }
    } catch (e) { /* not there */ }
  }
  // changed: the layers each item really changed — «done» in the working copy, «merged» in the original
  const out = { status: {}, library: [], original: [], changed: { done: {}, merged: {} }, copyScreens: {} };
  if (!text) return out;
  let section = "";
  const add = (to, fid, cell) => { if (/^(UX|UI|CH)/.test(fid)) to[fid] = [...new Set([...(to[fid] || []), ...nodeIds(cell)])]; };
  for (const line of text.split(/\r?\n/)) {
    if (/^## /.test(line)) { section = line.toLowerCase(); continue; }
    // the header: «Screens in copy: Home Chat 7003:3515, Library 7003:3567»
    const sc = /^\s*-\s*Screens in copy:\s*(.*)$/i.exec(line);
    if (sc && !section) {
      for (const part of sc[1].split(/,\s*/)) { const m = /^(.*?)\s+(\d+:\d+)\s*$/.exec(part.trim()); if (m) out.copyScreens[m[1].trim()] = m[2]; }
      continue;
    }
    if (/^## merged/.test(section)) {
      if (!/^\|/.test(line) || /^\|\s*:?-/.test(line) || /^\|\s*Row\s*\|/i.test(line)) continue;
      const c = cells(line);
      add(out.changed.merged, (c[0] || "").split(/[\s(]/)[0], c[1]);
      continue;
    }
    if (/^## done|^##\s*done/.test(section) || /done/.test(section) && !/needed|noticed|merged/.test(section)) {
      if (!/^\|/.test(line) || /^\|\s*:?-/.test(line) || /Plan #/.test(line)) continue;
      const c = cells(line);
      const fid = (c[0] || "").split(/[\s(]/)[0];
      const st = (c[7] || "").toLowerCase();
      add(out.changed.done, fid, c[2]);
      if (/^(UX|UI|CH)/.test(fid) && st) out.status[fid] = /^done|confirmed/.test(st) ? "done" : /library/.test(st) ? "library" : /not done/.test(st) ? "not done" : out.status[fid] || st;
    } else if (/needed in the library/.test(section) || /needed in the original/.test(section)) {
      const m = /^\s*-\s+(.*)$/.exec(line);
      if (!m || m[1].trim() === "…") continue;
      const item = m[1].replace(/^\(batch \d+\)\s*/i, "").trim();
      (/library/.test(section) ? out.library : out.original).push(item);
    }
  }
  return out;
}

// Layer IDs in a cell of the changes table: «Row / Charterparty 4973:6710», `I4973:6576;336:2848`. Not a property
// («Modified#4217:31»), a variable («VariableID:7013:1474») or the tail of a shortened path («…;4807:775»).
function nodeIds(cell) {
  const out = [];
  const re = /(^|[^#\w:;…])(I?\d+:\d+(?:;\d+:\d+)*)(?![\w:])/g;
  let m;
  while ((m = re.exec(String(cell || "")))) if (!out.includes(m[2])) out.push(m[2]);
  return out;
}

function png(file) {
  try { return fs.readFileSync(file).toString("base64"); } catch (e) { return null; }
}

function build(kitDir, nn) {
  const st = kit.state(kitDir, nn);
  if (!st.run) throw new kit.KitError("no run");
  const r = st.run;
  const base = path.join(kitDir, "runs", `run-${r.nn}`);
  const merged = st.log.some((row) => new RegExp(`^R0*${+r.nn}\\s+MERGED`).test(row.stage))
    || kit.logRows(kitDir).some((row) => new RegExp(`^R0*${+r.nn}\\s+MERGED`).test(row.stage));
  const v = verify(kitDir, r.nn);
  const ch = changes(kitDir, r.nn);
  // the verifier's verdict, corrected by what came later: an item that waits for the library is «library»; one the
  // verifier saw as «not done» but that the run then confirmed and merged (0 differences) is «done»
  const statusOf = (fid) => {
    const verdict = ((v.items[fid] || {}).verdict || "").toLowerCase(), exec = ch.status[fid] || "";
    if (exec === "library") return "library";
    if (merged && exec === "done" && /not done|cannot check/.test(verdict)) return "done";
    return verdict || exec;
  };
  const dec = r.decisions;
  const pick = (d) => r.findings.filter((f) => (dec[f.fid] || {}).decision === d);
  const item = (f) => ({
    fid: f.fid, group: f.group, sev: f.sev ?? null, title: f.title || "", screen: f.screen || "", frame: f.frame,
    proposal: f.proposal || "", why: f.why || "", reason: (dec[f.fid] || {}).reason || "",
    verdict: (v.items[f.fid] || {}).verdict || "", evidence: (v.items[f.fid] || {}).evidence || "",
    comment: (v.items[f.fid] || {}).comment || "", nodes: f.nodes || [],
    // where the edit really landed (not where the auditor saw the problem): the original after a merge, else the working copy
    changed: ((merged ? ch.changed.merged[f.fid] : null) || ch.changed.done[f.fid] || []).map((id) => ({ id })),
    // what happened to it: the verifier's word when there is one, else the executor's status (library = waits for the library)
    status: statusOf(f.fid),
  });
  const screens = r.screens.map((key, i) => {
    const first = (...files) => { for (const f of files) { const b = png(f); if (b) return b; } return null; };
    return {
      key, name: r.screenNames[i] || key,
      before: first(path.join(base, "screens-before", `${key}.png`), path.join(base, "verify", "before", `${key}.png`)),
      after: first(path.join(base, "merged", `${key}.png`), path.join(base, "verify", "after", `${key}.png`)),
      // the original screen in the file: a merged run's «after» is taken live from it when the report is built
      node: screenNode(kitDir, key),
      // the same screen in the working copy (while it exists): where the changed layers of an unmerged run are
      copyNode: ch.copyScreens[r.screenNames[i]] || null,
    };
  });
  return {
    product: st.product, lang: st.lang, run: r.run, nn: r.nn, flow: r.flow, date: r.date, merged,
    counts: {
      findings: r.findings.length,
      ux: r.findings.filter((f) => f.group === "UX" || f.group === "UX-S").length,
      ui: r.findings.filter((f) => f.group === "UI").length,
      ideas: r.findings.filter((f) => f.group === "UI-P").length,
      approved: pick("approve").length, declined: pick("decline").length, deferred: pick("defer").length,
      done: Object.values(v.items).filter((x) => x.verdict === "done").length,
    },
    approved: pick("approve").map(item), declined: pick("decline").map(item), deferred: pick("defer").map(item),
    problems: v.problems, screens, needsLibrary: ch.library, needsOriginal: ch.original,
  };
}

module.exports = { build, verify };
