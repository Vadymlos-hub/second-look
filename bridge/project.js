// project.js — a new project (a kit of its own) for another Figma file / product.
//
// A project is a kit folder: the pipeline's agents, skill and scripts plus this product's settings and history. A new one
// is made from an existing kit (the newest pipeline code) without that kit's product: no runs, screens, audits or log,
// and the product files (task.md, tokens.md, audit rules) start from the blank templates in second-look/template/.
// Values that the old kit has baked into its files (file key, page ids, product name, colour tokens) are listed in
// pipeline.config.json → rebind_from; /pipeline setup replaces them with the new file's values (rules/rebind.js).
"use strict";
const fs = require("fs");
const path = require("path");

const TEMPLATE = path.resolve(__dirname, "..", "template");
// never copied: the old product's runs, screens, findings and anything generated from its file
const SKIP_DIRS = new Set(["runs", "screens", "node_modules", ".git", "ui-kit-parts", "ui-kit"]);
const SKIP_FILE = (rel) => /^0\d_.*\.md$/.test(rel) || ["log.md", "queue.md", "token-map.json", "pipeline.config.json",
  "task.md", "tokens.md"].includes(rel)
  || /^rules[\\/](ui-kit\.png|figma-vars\.json|storybook-stories\.json|ux-rules\.md|ui-rules\.md)$/.test(rel)
  || /^rules[\\/]uk[\\/]/.test(rel) || /^rules[\\/]_/.test(rel);
const BAKED = ["FILE_KEY", "KIT_PAGE_ID", "KIT_FRAME_ID", "VISUAL_PAGE_ID", "PRODUCT", "BOARD_URL", "SEMANTIC_COLLECTION", "COLOR_TOKENS"];

const slug = (s) => String(s || "").normalize("NFKD").replace(/[^\w\s.-]/g, "").trim().replace(/[\s.]+/g, "-").toLowerCase().slice(0, 40) || "project";

function copyDir(from, to, skip = true, root = from) {
  fs.mkdirSync(to, { recursive: true });
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    const src = path.join(from, e.name), dst = path.join(to, e.name);
    const rel = path.relative(root, src);
    if (e.isDirectory()) { if (!skip || !SKIP_DIRS.has(e.name)) copyDir(src, dst, skip, root); }
    else if (!skip || !SKIP_FILE(rel)) fs.copyFileSync(src, dst);
  }
}

// {source: kit to take the code from, dir: where projects live, name: product name, fileKey?, language?} -> new kit path
function createProject({ source, dir, name, fileKey = "", language = "", libraryKey = "" }) {
  if (!name || !String(name).trim()) throw new Error("no name");
  const old = JSON.parse(fs.readFileSync(path.join(source, "pipeline.config.json"), "utf8"));
  let dest = path.join(dir, slug(name)), n = 2;
  while (fs.existsSync(dest)) dest = path.join(dir, `${slug(name)}-${n++}`);
  copyDir(source, dest);
  copyDir(TEMPLATE, dest, false);   // blank product files: task.md, tokens.md, log.md, audit rules
  for (const d of ["runs", "screens"]) fs.mkdirSync(path.join(dest, d), { recursive: true });
  const cfg = {
    PRODUCT: String(name).trim(), FILE_KEY: fileKey, KIT_PAGE_ID: "", KIT_FRAME_ID: "", VISUAL_PAGE_ID: "",
    SEMANTIC_COLLECTION: "", COLOR_TOKENS: "", FIGMA_MCP: old.FIGMA_MCP || "", BOARD_URL: "",
    language: language || old.language || "", board: "plugin", verifier: old.verifier || "claude",
    source_of_truth: "figma", tokens_file: "", storybook_url: "", plan: old.plan || "pro",
    library_file_key: libraryKey, library_name: "",
    parallel_audits: old.parallel_audits ?? null, max_screens_per_run: null,
    models: { ux_auditor: null, ui_auditor: null, passports: null, executor_simple: null, executor_complex: null, verifier: null },
    screens: {},
    rebind_from: Object.fromEntries(BAKED.filter((k) => old[k]).map((k) => [k, old[k]])),
  };
  fs.writeFileSync(path.join(dest, "pipeline.config.json"), JSON.stringify(cfg, null, 2) + "\n");
  return dest;
}

// Keep a project's pipeline code as new as the kit it was made from: agents, skill, scripts, prompts. Product files
// (config, log, task, tokens, audit rules, CLAUDE.md, runs, screens) stay. The fresh copies carry the source kit's
// values, so they are rebound to this project's file and product right away (its own rules/rebind.js).
// Returns the number of files updated (0: already current).
const SYNC_SKIP = (rel) => SKIP_FILE(rel) || rel === "CLAUDE.md" || /^README/.test(rel) || /^triage-board[\\/]/.test(rel);
function syncCode(source, dest) {
  if (path.resolve(source) === path.resolve(dest)) return 0;
  const cfgFile = path.join(dest, "pipeline.config.json");
  const cfg = JSON.parse(fs.readFileSync(cfgFile, "utf8"));
  if (cfg.rebind_from) return 0;                        // still being set up: setup rebinds it
  const old = JSON.parse(fs.readFileSync(path.join(source, "pipeline.config.json"), "utf8"));
  const changed = [];
  const walk = (from) => {
    for (const e of fs.readdirSync(from, { withFileTypes: true })) {
      const src = path.join(from, e.name), rel = path.relative(source, src);
      if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) walk(src); continue; }
      if (SYNC_SKIP(rel)) continue;
      const dst = path.join(dest, rel);
      // compare after rebinding: the project's copy differs from the source only by its own values
      let text = fs.readFileSync(src, "utf8");
      text = rebindText(text, old, cfg, e.name);
      let cur = null; try { cur = fs.readFileSync(dst, "utf8"); } catch (x) { /* new file */ }
      if (cur === text) continue;
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.writeFileSync(dst, text);
      changed.push(rel);
    }
  };
  walk(source);
  return changed.length;
}

// The same replacements as the kit's rules/rebind.js, for one file's text (old project's values → this project's).
function rebindText(text, old, cfg, name) {
  if (name === "rebind.js") return text;
  const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const id = (v) => new RegExp(`(?<![\\d:])${esc(v)}(?![\\d])`, "g");
  const rules = {
    FILE_KEY: (v) => new RegExp(esc(v), "g"), BOARD_URL: (v) => new RegExp(esc(v), "g"),
    KIT_PAGE_ID: id, KIT_FRAME_ID: id, VISUAL_PAGE_ID: id,
    PRODUCT: (v) => new RegExp(`(?<![\\w-])${esc(v)}(?![\\w-])`, "g"),
    SEMANTIC_COLLECTION: (v) => new RegExp(`(?<![\\w/-])${esc(v)}(?!\\w)`, "g"),
    COLOR_TOKENS: (v) => new RegExp(`'${esc(v)}' === 'styles'|(?<=(?:[Cc]olor tokens of this file|color tokens are|color tokens|токени кольорів): \\*\\*)${esc(v)}(?=\\*\\*)|(?<=color tokens are \\*\\*)${esc(v)}(?=\\*\\*)`, "g"),
  };
  for (const k of BAKED) {
    const from = old[k], to = cfg[k];
    if (!from || from === to || to === undefined || (k === "BOARD_URL" && !to)) continue;
    text = text.replace(rules[k](from), (m) => (k === "COLOR_TOKENS" && m.startsWith("'") ? `'${to}' === 'styles'` : String(to)));
  }
  return text;
}

// The file key from a Figma link: figma.com/design/<key>/… (a branch: …/branch/<branchKey>/…), or null.
function fileKeyOf(link) {
  const m = /figma\.com\/(?:design|file)\/([0-9a-zA-Z]{22,128})(?:\/branch\/([0-9a-zA-Z]{22,128}))?/.exec(String(link || ""));
  return m ? (m[2] || m[1]) : null;
}

// Has /pipeline setup finished for this kit? (a SETUP row in the log and a file in the config)
function isSetUp(kitDir, cfg, rows) {
  return !!(cfg && cfg.FILE_KEY && cfg.KIT_PAGE_ID && !cfg.rebind_from && rows.some((r) => /^SETUP\b/.test(r.stage)));
}

module.exports = { createProject, syncCode, rebindText, fileKeyOf, isSetUp, slug, TEMPLATE, SKIP_FILE, SKIP_DIRS, BAKED };
