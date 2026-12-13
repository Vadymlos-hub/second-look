// kit.js — Second Look's view of a pipeline kit folder (pipeline-starter-kit).
//
// The kit stays the source of truth. This module reads its log, runs and findings and writes the
// designer's triage decisions in the shape `node rules/board.js triage NN --decisions
// runs/run-NN/board/decisions-plugin` reads (pipeline.config.json → board: "plugin").
"use strict";
const fs = require("fs");
const path = require("path");

const DECISIONS = ["approve", "decline", "defer"];
const GROUP_ORDER = { "UX": 0, "UX-S": 1, "UI": 2, "UI-P": 3 };
// Log stages after which the triage of that run is closed (the orchestrator took it).
const TAKEN = /^R(\d+)\s+(S3|E1|E2|V-|S4|READY|BLOCKED|MERGE|CLOSED)/;

class KitError extends Error {}

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch (e) { return fallback; }
}
// Through a temp file, so a reader never sees half a file. On Windows the old file is sometimes held for a moment by
// another program (antivirus, the search indexer, Claude reading it): the rename then fails with EBUSY / EPERM /
// EACCES. It is tried again a few times with a short pause; if the file stays held, it is written in place — the
// designer's decision is never lost to a busy file (it once took several clicks to save one).
const BUSY = new Set(["EBUSY", "EPERM", "EACCES"]);
const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
function writeJson(file, data, { tries = 8, wait = 25 } = {}) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const text = JSON.stringify(data, null, 2);
  const tmp = file + ".tmp";
  fs.writeFileSync(tmp, text);
  for (let i = 0; ; i++) {
    try { fs.renameSync(tmp, file); return; }
    catch (e) {
      if (!BUSY.has(e.code)) throw e;
      if (i >= tries - 1) break;
      pause(wait * (i + 1));
    }
  }
  // still held: write in place (short and whole), then tidy up the temp file
  for (let i = 0; ; i++) {
    try { fs.writeFileSync(file, text); break; }
    catch (e) { if (!BUSY.has(e.code) || i >= tries - 1) { try { fs.unlinkSync(tmp); } catch (x) { /* gone */ } throw e; } pause(wait * (i + 1)); }
  }
  try { fs.unlinkSync(tmp); } catch (e) { /* held too — harmless, replaced next time */ }
}

function isKit(dir) {
  return fs.existsSync(path.join(dir, "pipeline.config.json"))
    && fs.existsSync(path.join(dir, ".claude", "skills", "pipeline"));
}

function config(kit) { return readJson(path.join(kit, "pipeline.config.json"), {}) || {}; }

function logRows(kit) {
  let text;
  try { text = fs.readFileSync(path.join(kit, "log.md"), "utf8"); } catch (e) { return []; }
  const rows = [];
  for (const line of text.split(/\r?\n/)) {
    if (!/^\|\s*\d{4}-\d{2}-\d{2}/.test(line)) continue;
    const c = line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((s) => s.trim());
    while (c.length < 6) c.push("");
    rows.push({ date: c[0], stage: c[1], who: c[2], what: c[3], next: c[4],
                waiting: c[5] === "—" || c[5] === "-" ? "" : c[5] });
  }
  return rows;
}

// Run numbers that have a triage board: ["01", "02", …].
function runs(kit) {
  const base = path.join(kit, "runs");
  if (!fs.existsSync(base)) return [];
  return fs.readdirSync(base)
    .map((d) => /^run-(\d\d)$/.exec(d))
    .filter((m) => m && fs.existsSync(path.join(base, m[0], "board", "findings")))
    .map((m) => m[1]).sort();
}

const board = (kit, nn) => path.join(kit, "runs", `run-${nn}`, "board");

function findingKey(f) {
  const m = /(\d+)$/.exec(f.fid || "");
  return [GROUP_ORDER[f.group] ?? 9, m ? +m[1] : 0];
}

function findings(kit, nn) {
  const dir = path.join(board(kit, nn), "findings");
  const out = [];
  for (const f of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
    if (!f.endsWith(".json")) continue;
    const d = readJson(path.join(dir, f));
    if (d && d.fid) out.push(d);
  }
  return out.sort((a, b) => { const x = findingKey(a), y = findingKey(b); return x[0] - y[0] || x[1] - y[1]; });
}

function decisionsIn(dir) {
  const out = {};
  if (!fs.existsSync(dir)) return out;
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith(".json")) {
        let j = readJson(p);
        if (j && j.data) j = j.data;
        if (j && j.fid) out[j.fid] = j;
      }
    }
  };
  walk(dir);
  return out;
}

// fid -> {decision, reason, source}. The plugin's own decisions win over older board exports.
function decisions(kit, nn) {
  const out = {};
  for (const [src, dir] of [["board", "decisions"], ["plugin", "decisions-plugin"]]) {
    for (const [fid, d] of Object.entries(decisionsIn(path.join(board(kit, nn), dir)))) {
      out[fid] = { decision: d.decision ?? null, reason: d.reason || "", source: src };
    }
  }
  return out;
}

// open: decisions can change · submitted: the designer finished · taken: the orchestrator took it
function runStatus(kit, nn, rows = logRows(kit)) {
  for (const r of rows) {
    const m = TAKEN.exec(r.stage);
    if (m && +m[1] === +nn) return "taken";
  }
  const st = (readJson(path.join(board(kit, nn), "plugin-status.json"), {}) || {}).status;
  if (st === "submitted" || st === "taken") return st;
  const rs = (readJson(path.join(board(kit, nn), "run.json"), {}) || {}).status;
  return ["open", "submitted", "taken"].includes(rs) ? rs : "open";
}

// Screen key ("07_browse-exchangers", and its "07") -> frame name in Figma.
function screenNames(run) {
  const out = {};
  (run.screens || []).forEach((k, i) => {
    const n = (run.screenNames || [])[i];
    if (!n) return;
    out[k] = n;
    const m = /^(\d\d)/.exec(k);
    if (m) out[m[1]] = n;
  });
  return out;
}

// ── progress: the seven steps a designer sees, from the log's stage codes ──
// Codes per SKILL.md: R<N> S1, UX, UI, SANDBOX, S2, T-wait, S3, E1-split, E2-apply, V-run, V-wait, V-done, S4,
// READY, MERGE-START, MERGE-CHECK, MERGED, CLOSED, BLOCKED.
const PHASES = [
  { key: "audit", who: "claude", codes: ["S1", "UX", "UI"] },
  { key: "copy", who: "claude", codes: ["SANDBOX", "S2"] },
  { key: "triage", who: "you", codes: ["T-wait"] },
  { key: "edits", who: "claude", codes: ["S3", "E1-split", "E2-apply"] },
  { key: "verify", who: "claude", codes: ["V-run", "V-wait", "V-done"] },
  { key: "review", who: "you", codes: ["S4", "READY"] },
  { key: "merge", who: "claude", codes: ["MERGE-START", "MERGE-CHECK", "MERGED", "CLOSED"] },
];
const phaseOf = (code) => PHASES.findIndex((p) => p.codes.includes(code));
const when = (date) => { const t = Date.parse(String(date).replace(" ", "T")); return Number.isNaN(t) ? null : t; };

// The working minutes between `from` and `to`: the gaps between the log rows, without the pauses —
// a gap longer than PAUSE minutes is the run waiting (a limit, a break), not working.
const PAUSE = 20;
function activeMinutes(rows, from, to) {
  const times = rows.map((r) => when(r.date)).filter((t) => t !== null && t >= from && t < to).sort((a, b) => a - b);
  times.push(to);
  let ms = 0;
  for (let i = 1; i < times.length; i++) { const d = times[i] - times[i - 1]; if (d <= PAUSE * 60000) ms += d; }
  return Math.round(ms / 60000);
}

// The progress of one run: the latest in the log, or the one asked for (history).
function progress(kit, rows = logRows(kit), wanted = null) {
  const runRows = rows.map((r) => ({ ...r, m: /^R(\d+)\s+(\S+)/.exec(r.stage) })).filter((r) => r.m);
  if (!runRows.length) return null;
  const n = wanted && runRows.some((r) => +r.m[1] === +wanted) ? wanted : runRows[runRows.length - 1].m[1];
  const mine = runRows.filter((r) => +r.m[1] === +n);
  const last = mine[mine.length - 1];
  const code = last.m[2];
  const finished = code === "MERGED" || code === "CLOSED";
  const blocked = code === "BLOCKED";
  const ref = blocked ? [...mine].reverse().find((r) => r.m[2] !== "BLOCKED") : last;
  let cur = ref ? phaseOf(ref.m[2]) : 0;
  if (cur < 0) cur = 0;
  // V-wait: the verifier is ChatGPT by hand, so the step waits for the designer
  const waitsForYou = code === "V-wait";
  const start = PHASES.map((p) => { const r = mine.find((x) => p.codes.includes(x.m[2])); return r ? when(r.date) : null; });
  const phases = PHASES.map((p, i) => {
    const status = finished || i < cur ? "done" : i === cur ? (blocked ? "blocked" : "current") : "todo";
    const next = start.slice(i + 1).find((t) => t !== null) ?? (finished ? when(last.date) : null);
    // Claude's steps: working time only (a used-up limit or a night between two rows is not work)
    const minutes = status !== "done" || start[i] === null || next === null ? null
      : p.who === "claude" ? activeMinutes(mine, start[i], next) : Math.max(0, Math.round((next - start[i]) / 60000));
    return { key: p.key, who: p.key === "verify" && waitsForYou && status === "current" ? "you" : p.who, status, minutes, startedAt: start[i] };
  });
  return {
    nn: String(n).padStart(2, "0"), run: `R${String(n).padStart(2, "0")}`, finished, blocked,
    current: finished ? null : PHASES[cur].key, last: { stage: last.stage, what: last.what, next: last.next, waiting: last.waiting, date: last.date },
    phases,
  };
}

// How long each step usually takes, in minutes: the average over this kit's earlier runs, else typical Pro values.
const TYPICAL = { audit: 12, copy: 2, edits: 15, verify: 5, merge: 5 };
function typicalMinutes(kit, rows = logRows(kit)) {
  const nums = [...new Set(rows.map((r) => (/^R(\d+)\s/.exec(r.stage) || [])[1]).filter(Boolean))];
  const sums = {};
  for (const n of nums) {
    const p = progress(kit, rows, n);
    for (const ph of (p && p.phases) || []) {
      if (ph.status === "done" && ph.minutes != null && ph.minutes > 0) (sums[ph.key] = sums[ph.key] || []).push(ph.minutes);
    }
  }
  const out = { ...TYPICAL };
  for (const [k, v] of Object.entries(sums)) if (TYPICAL[k] !== undefined) out[k] = Math.round(v.reduce((a, b) => a + b, 0) / v.length);
  return out;
}

function state(kit, nn) {
  const asked = nn;
  const cfg = config(kit);
  const rows = logRows(kit);
  const all = runs(kit);
  if (nn && !all.includes(nn)) nn = null;
  nn = nn || all[all.length - 1] || null;
  const out = {
    kit: path.resolve(kit), product: cfg.PRODUCT || path.basename(kit), lang: cfg.language || "en",
    plan: cfg.plan || null, board: cfg.board || null, log: rows.slice(-6), progress: progress(kit, rows, asked),
    // set up for its file yet? (a new project is not until /pipeline setup has written its SETUP row)
    setup: !!(cfg.FILE_KEY && cfg.KIT_PAGE_ID && !cfg.rebind_from && rows.some((r) => /^SETUP(\s|$)/.test(r.stage))),
    fileKey: cfg.FILE_KEY || "", source: cfg.source_of_truth || "figma",
    // for the «Проєкт» tab: where the design system lives and which model does each role
    library: cfg.library_file_key ? (cfg.library_name || "Figma") : "", models: cfg.models || {},
    typical: typicalMinutes(kit, rows),
    runs: all.map((r) => {
      const info = readJson(path.join(board(kit, r), "run.json"), {}) || {};
      // how the run ended, in the log: merged into the original, closed without merge, stopped on a problem — or still going
      const ends = rows.filter((x) => new RegExp(`^R0*${+r}\\s+(MERGED|CLOSED|BLOCKED)\\b`).test(x.stage)).map((x) => x.stage.split(/\s+/)[1]);
      const outcome = ends.includes("MERGED") ? "merged" : ends.includes("CLOSED") ? "closed" : ends.includes("BLOCKED") ? "blocked" : "active";
      return { nn: r, run: info.run || `R${r}`, flow: info.flow || "", date: info.date || "", status: runStatus(kit, r, rows),
               screens: (info.screens || []).length, screenNames: info.screenNames || [], outcome };
    }),
    run: null,
  };
  if (nn) {
    const info = readJson(path.join(board(kit, nn), "run.json"), {}) || {};
    const names = screenNames(info);
    const fs_ = findings(kit, nn).map((f) => {
      const key = String(f.screen || "");
      const m = /^(\d\d)/.exec(key);
      return { ...f, frame: names[key] || (m ? names[m[1]] : null) || null, nodes: Array.isArray(f.nodes) ? f.nodes : [] };
    });
    out.run = {
      nn, run: info.run || `R${nn}`, flow: info.flow || "", date: info.date || "",
      screens: info.screens || [], screenNames: info.screenNames || [],
      status: runStatus(kit, nn, rows), findings: fs_, decisions: decisions(kit, nn),
    };
  }
  return out;
}

function checkOpen(kit, nn) {
  if (!runs(kit).includes(nn)) throw new KitError("unknown run");
  if (runStatus(kit, nn) !== "open") throw new KitError("triage closed");
}

function decide(kit, nn, fid, decision, reason = "") {
  checkOpen(kit, nn);
  if (decision !== null && !DECISIONS.includes(decision)) throw new KitError("bad decision");
  if (!findings(kit, nn).some((f) => f.fid === fid)) throw new KitError("unknown finding");
  writeJson(path.join(board(kit, nn), "decisions-plugin", `r${nn}_${fid}.json`), {
    decision, fid, reason: String(reason || "").slice(0, 2000), runKey: `r${nn}`, updatedAt: new Date().toISOString(),
  });
}

// Findings that still need a decision (proposals UI-P are optional).
function missing(kit, nn) {
  const dec = decisions(kit, nn);
  return findings(kit, nn).filter((f) => f.group !== "UI-P" && !(dec[f.fid] || {}).decision).map((f) => f.fid);
}

function finish(kit, nn) {
  checkOpen(kit, nn);
  const left = missing(kit, nn);
  if (left.length) throw new KitError("missing: " + left.join(", "));
  writeJson(path.join(board(kit, nn), "plugin-status.json"), { status: "submitted", at: new Date().toISOString() });
}

// Where the triage happens: "plugin" (Second Look), "artifact" (claude.ai page) or "file" (markdown).
// Only this one key of pipeline.config.json changes.
function setBoard(kit, board) {
  if (!["plugin", "artifact", "file"].includes(board)) throw new KitError("bad board");
  const file = path.join(kit, "pipeline.config.json");
  const cfg = readJson(file, null);
  if (!cfg) throw new KitError("no config");
  cfg.board = board;
  writeJson(file, cfg);
}

// Links to the chosen screens for `/pipeline new`: the file key comes from the kit's config.
function screenLinks(kit, ids) {
  const key = config(kit).FILE_KEY;
  if (!key) throw new KitError("no file key");
  const ok = (Array.isArray(ids) ? ids : []).filter((id) => /^\d+:\d+$/.test(String(id))).slice(0, 10);
  if (!ok.length) throw new KitError("no screens");
  return ok.map((id) => `https://www.figma.com/design/${key}/?node-id=${id.replace(":", "-")}`);
}

module.exports = { KitError, isKit, config, logRows, setBoard, screenLinks, runs, findings, decisions, runStatus, progress, state, decide, missing, finish, readJson, writeJson };
