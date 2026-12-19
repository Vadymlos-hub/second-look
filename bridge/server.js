// server.js — the Second Look bridge. Runs on the designer's computer, next to Figma Desktop.
//
//   plugin window (Figma) ⇄ WebSocket ws://localhost:8791/plugin ⇄ this bridge ⇄ the kit folder + Claude Code
//
// HTTP (local tools and the pipeline's agents):
//   GET  /status                       -> {version, plugins: [{doc, name}]}
//   POST /exec {code, timeout?, doc?}  -> runs Figma Plugin API code in that file: {ok, value} | {ok:false, error}
// WebSocket messages from the plugin window: hello, kit:load, kit:pick, kit:decide, kit:finish, claude:status,
// report:data, exec:result. Replies: {type, …} as documented next to each handler below.
//
// Only loopback: the Host header must be localhost / 127.0.0.1 / [::1], and a browser page from any web
// origin is refused (the plugin window's origin is "null").
"use strict";
const http = require("http");
const os = require("os");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { WebSocketServer } = require("ws");
const kit = require("./kit");
const claude = require("./claude");
const report = require("./report");
const { createRunner, setLang: setRunnerLang } = require("./runner");
const project = require("./project");

const VERSION = require("../package.json").version;
const ROOT = path.resolve(__dirname, "..");
// The pipeline that comes with Second Look (the package's «pipeline» folder) and where new projects go when
// second-look.json says nothing else: «DocumentsSecond Look» — the installer asks and writes the designer's choice.
const BUNDLED_KIT = path.join(ROOT, "pipeline");
const DEFAULT_PROJECTS = path.join(os.homedir(), "Documents", "Second Look");

function createBridge(opts = {}) {
  const port = opts.port ?? 8791;
  const configFile = opts.configFile || path.join(ROOT, "second-look.json");
  const dataDir = opts.dataDir || path.join(os.homedir(), ".second-look");
  const askClaude = opts.askClaude || claude.askStatus;
  // pipeline steps run by the designer's Claude Code in the background; every plugin on that kit sees the job
  const runner = opts.runner || createRunner({
    spawnClaude: opts.spawnClaude,
    onUpdate: (p, job) => {
      for (const [ws, info] of plugins) if (info.kit === p && ws.readyState === 1) ws.send(JSON.stringify({ type: "job", job }));
    },
  });
  const PROMPTS = { continue: "/pipeline", merge: "/pipeline merge" };
  const allowedHosts = new Set([`localhost:${port}`, `127.0.0.1:${port}`, `[::1]:${port}`]);

  const plugins = new Map();   // ws -> {doc, name}
  const pending = new Map();   // exec id -> {resolve, timer}
  const queues = new Map();    // doc -> Promise (one exec at a time per file)
  const asking = new Set();    // kits with a /pipeline status in flight

  // ── kits ──
  function kits() {
    const cfg = kit.readJson(configFile, {}) || {};
    const names = kit.readJson(namesFile(), {}) || {};
    // each project with what the designer recognises it by: product, its Figma file, how many runs, the latest one
    return (cfg.kits || []).map((p) => path.resolve(String(p))).filter(kit.isKit)
      .map((p) => {
        const c = kit.config(p), rows = kit.logRows(p), list = kit.runs(p);
        const last = rows.length ? rows[rows.length - 1].date : "";
        return { path: p, product: c.PRODUCT || path.basename(p), file: names[p] || "", source: c.source_of_truth || "figma",
                 setup: !!(c.FILE_KEY && c.KIT_PAGE_ID && !c.rebind_from && rows.some((r) => /^SETUP(\s|$)/.test(r.stage))),
                 runs: list.length, last };
      })
      .sort((a, b) => String(b.last).localeCompare(String(a.last)));
  }
  // the Figma file name each project was last opened in (the plugin knows names, the kit only the file key)
  const namesFile = () => path.join(dataDir, "file-names.json");
  function rememberName(p, name) {
    if (!p || !name) return;
    const all = kit.readJson(namesFile(), {}) || {};
    if (all[p] === name) return;
    all[p] = name;
    kit.writeJson(namesFile(), all);
  }
  // The kit new projects are made from and kept in step with: «templateKit» in second-look.json, else the first kit listed.
  function templateKit() {
    const cfg = kit.readJson(configFile, {}) || {};
    const first = (cfg.kits || []).map((x) => path.resolve(String(x))).find(kit.isKit);
    if (cfg.templateKit) return path.resolve(cfg.templateKit);
    return kit.isKit(BUNDLED_KIT) ? BUNDLED_KIT : first;
  }
  // before a step: the project's pipeline code as new as the template's (its product files stay as they are)
  function syncProject(p) {
    const src = templateKit();
    if (!src || !p) return;
    try { const n = project.syncCode(src, p); if (n) console.log(`[second-look] ${p}: pipeline code updated (${n} files)`); }
    catch (e) { console.error("[second-look] code update failed:", e.message); }
  }
  const pickedFile = () => path.join(dataDir, "kits-by-file.json");
  function kitFor(doc, wanted) {
    const known = kits().map((k) => k.path);
    if (wanted) {
      const p = path.resolve(String(wanted));
      if (!known.includes(p)) throw new kit.KitError("unknown kit");
      return p;
    }
    const picked = (kit.readJson(pickedFile(), {}) || {})[doc || ""];
    if (known.includes(picked)) return picked;
    // a file nobody connected has no project: never guess (a wrong project means edits in another file)
    return opts.singleKitFallback && known.length === 1 ? known[0] : null;
  }
  function remember(doc, p) {
    if (!doc) return;
    const all = kit.readJson(pickedFile(), {}) || {};
    all[doc] = p;
    kit.writeJson(pickedFile(), all);
  }

  // ── live updates: the orchestrator writes log.md and runs/…; every plugin on that kit gets the new state ──
  const watchers = new Map();   // kit path -> {list: [fs.FSWatcher], timer}
  function broadcast(p) {
    for (const [ws, info] of plugins) {
      if (info.kit !== p || ws.readyState !== 1) continue;
      try { ws.send(JSON.stringify({ type: "kit:state", kits: kits(), state: kit.state(p, info.run), live: true })); } catch (e) { /* closed meanwhile */ }
    }
  }
  function watchKit(p) {
    if (watchers.has(p)) return;
    const w = { list: [], timer: null };
    const fire = () => { clearTimeout(w.timer); w.timer = setTimeout(() => broadcast(p), opts.watchDelay ?? 300); };
    try { w.list.push(fs.watch(p, (ev, name) => { if (String(name) === "log.md") fire(); })); } catch (e) { /* no watch: the plugin still reloads on demand */ }
    try { w.list.push(fs.watch(path.join(p, "runs"), { recursive: true }, fire)); } catch (e) { /* idem */ }
    watchers.set(p, w);
  }

  // ── exec: Figma code from agents, run in the plugin of that file ──
  function pluginFor(doc) {
    const live = [...plugins.entries()].filter(([ws, i]) => ws.readyState === 1 && i.doc);
    if (doc) return live.find(([, i]) => i.doc === doc || i.name === doc) || null;
    return live.length === 1 ? live[0] : null;
  }
  function exec(code, { doc, timeout = 30 } = {}) {
    const target = pluginFor(doc);
    if (!target) return Promise.resolve({ status: doc ? 404 : 409, body: { ok: false, error: doc ? "file not connected" : "no file or several files connected: pass doc" } });
    const [ws, info] = target;
    const run = () => new Promise((resolve) => {
      const id = crypto.randomUUID();
      const timer = setTimeout(() => { pending.delete(id); resolve({ status: 504, body: { ok: false, error: "timeout" } }); }, timeout * 1000);
      pending.set(id, { resolve: (r) => { clearTimeout(timer); resolve(r); } });
      ws.send(JSON.stringify({ type: "exec", id, code: String(code), timeout }));
    });
    const prev = queues.get(info.doc) || Promise.resolve();
    const next = prev.then(run, run);
    queues.set(info.doc, next);
    return next;
  }

  // ── HTTP ──
  const guard = (req) => allowedHosts.has(String(req.headers.host || "").toLowerCase())
    && (!req.headers.origin || req.headers.origin === "null");
  const send = (res, status, body) => { res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" }); res.end(JSON.stringify(body)); };
  const handle = (req, res) => {
    if (!guard(req)) return send(res, 403, { ok: false, error: "forbidden" });
    if (req.method === "GET" && req.url === "/status") {
      // kit: the project this file is connected to — scripts run from a kit pick «their» file by it
      return send(res, 200, { version: VERSION, plugins: [...plugins.values()].filter((i) => i.doc).map(({ doc, name }) => ({ doc, name, kit: kitFor(doc) })) });
    }
    if (req.method === "POST" && req.url === "/exec") {
      let raw = "";
      req.on("data", (c) => { raw += c; if (raw.length > 4e6) req.destroy(); });
      req.on("end", async () => {
        let b;
        try { b = JSON.parse(raw || "{}"); } catch (e) { return send(res, 400, { ok: false, error: "bad json" }); }
        if (typeof b.code !== "string" || !b.code) return send(res, 400, { ok: false, error: "code required" });
        const timeout = Math.min(Math.max(Number(b.timeout) || 30, 1), 600);
        const r = await exec(b.code, { doc: b.doc, timeout });
        send(res, r.status, r.body);
      });
      return;
    }
    send(res, 404, { ok: false, error: "not found" });
  };

  // ── WebSocket ──
  const wss = new WebSocketServer({ noServer: true, maxPayload: 32 * 1024 * 1024 });
  const upgrade = (req, socket, head) => {
    if (req.url !== "/plugin" || !guard(req)) { socket.destroy(); return; }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws));
  };
  // Both loopback addresses: on Windows `localhost` tries ::1 first, and with only 127.0.0.1 every
  // connection would wait for that attempt to fail.
  const servers = [http.createServer(handle), http.createServer(handle)];
  for (const s of servers) s.on("upgrade", upgrade);
  const server = servers[0];
  wss.on("connection", (ws) => {
    plugins.set(ws, { doc: null, name: null });
    ws.on("close", () => plugins.delete(ws));
    ws.on("message", async (data) => {
      let m;
      try { m = JSON.parse(String(data)); } catch (e) { return; }
      if (!m || typeof m !== "object") return;
      const info = plugins.get(ws) || {};
      const reply = (o) => { if (ws.readyState === 1) ws.send(JSON.stringify(o)); };
      const sendState = (p, nn, extra = {}) => {
        if (p) { info.kit = p; info.run = nn; plugins.set(ws, info); watchKit(p); rememberName(p, info.name); }
        reply({ type: "kit:state", kits: kits(), state: p ? kit.state(p, nn) : null, file: info.name || null, ...extra });
      };
      const nn = typeof m.run === "string" && /^\d\d$/.test(m.run) ? m.run : null;
      try {
        switch (m.type) {
          case "hello":                     // {doc, name, lang?} -> {type:"hello", version}
            info.doc = typeof m.doc === "string" ? m.doc.slice(0, 64) : null;
            info.name = typeof m.name === "string" ? m.name.slice(0, 200) : null;
            if (m.lang) setRunnerLang(m.lang);   // the window's language: Claude's progress lines and button names follow it
            plugins.set(ws, info);
            return reply({ type: "hello", version: VERSION });
          case "lang":                      // {lang} — the designer switched the window's language
            setRunnerLang(m.lang);
            return;
          case "kit:load": {                // {kit?, run?} -> kit:state, then the kit's current job
            const p = kitFor(info.doc, m.kit);
            sendState(p, nn);
            if (p) reply({ type: "job", job: runner.get(p) });
            return;
          }
          case "kit:pick": {                // {kit, link?} -> kit:state (remembered for this file)
            const p = kitFor(info.doc, m.kit);
            // connecting a file to an existing project: it must be that project's file (else the edits go elsewhere)
            if (m.link !== undefined) {
              const key = project.fileKeyOf(m.link);
              if (!key) throw new kit.KitError("bad link");
              if (key !== kit.config(p).FILE_KEY) throw new kit.KitError("other file");
            }
            remember(info.doc, p);
            return sendState(p, null);
          }
          case "project:create": {          // {name, link, product?, source?, sourceRef?} -> kit:state, then the setup job
            const key = project.fileKeyOf(m.link);
            if (!key) throw new kit.KitError("bad link");
            const same = kits().find((k) => kit.config(k.path).FILE_KEY === key);
            if (same) throw new kit.KitError("file has project: " + same.product);
            const cfg = kit.readJson(configFile, {}) || {};
            const source = templateKit();
            if (!source || !kit.isKit(source)) throw new kit.KitError("no kit to copy");
            const dir = cfg.projectsDir ? path.resolve(cfg.projectsDir) : (opts.projectsDir || DEFAULT_PROJECTS);
            const name = String(m.name || info.name || "").trim().slice(0, 80);
            // the new project speaks the window's language (English unless the designer chose Ukrainian)
            const lang = m.lang === "uk" || m.lang === "en" ? m.lang : (kit.config(source).language || "en");
            // the design system in a library file: its key, checked here (it must be another file)
            let libraryKey = "";
            if (m.source === "library") {
              libraryKey = project.fileKeyOf(m.sourceRef) || "";
              if (!libraryKey) throw new kit.KitError("bad library link");
              if (libraryKey === key) throw new kit.KitError("library is this file");
            }
            const p = project.createProject({ source, dir, name, fileKey: key, language: lang, libraryKey });
            cfg.kits = [...(cfg.kits || []), p.split(path.sep).join("/")];
            kit.writeJson(configFile, cfg);
            remember(info.doc, p);
            const inputs = path.join(p, "inputs");
            const saveInput = (name, text) => { const t = String(text || "").trim().slice(0, 500000); if (!t) return ""; fs.mkdirSync(inputs, { recursive: true }); fs.writeFileSync(path.join(inputs, name), t + "\n"); return `inputs/${name}`; };
            const productFile = saveInput("product.md", m.product);
            const rulesFile = saveInput("team-rules.md", m.teamRules);
            const wcag = m.wcag === "AAA" ? "WCAG 2.2 AAA" : "WCAG 2.2 AA";
            sendState(p, null);
            // the pages of the open file: setup compares them with the file of the link
            let pages = [];
            try { const r = await exec("return figma.root.children.map((p) => ({ id: p.id, name: p.name }))", { doc: info.doc, timeout: 20 }); if (r.body.ok) pages = r.body.value || []; } catch (e) { /* setup asks */ }
            const src = { library: `a Figma library in another file (read-only for the pipeline): ${String(m.sourceRef || "").slice(0, 500)} — library_file_key ${libraryKey}`, figma: "Figma (variables and components of this file)", tokens: `a tokens file: ${String(m.sourceRef || "").slice(0, 500)}`, storybook: `Storybook: ${String(m.sourceRef || "").slice(0, 500)}` }[m.source] || "not chosen yet — ask";
            const prompt = ["/pipeline setup", "",
              "Started from the Second Look plugin (a new project). Already answered there — do not ask again:",
              `- language: ${lang || "not chosen yet — ask"}`,
              `- Figma file link: ${String(m.link).slice(0, 500)}`,
              `- the plugin is open in the file «${info.name || "?"}», its pages: ${pages.map((x) => `${x.name} ${x.id}`).join(", ") || "unknown"}`,
              `- product name: ${name}`,
              `- what the product is and for whom: ${productFile ? `in ${productFile} (the designer's own words — read all of it)` : "not given — ask"}`,
              `- accessibility level: ${wcag}; platform: decide from the screen sizes; UX audit frame: Nielsen's heuristics${rulesFile ? " + the team's rules" : ""}`,
              `- the team's own rules / guidelines: ${rulesFile ? `in ${rulesFile} — turn them into numbered rules (step 6a), show the list and ask «Add these rules?» with options` : "none given"}`,
              `- source of truth: ${src}`].join("\n");
            info.kit = p; plugins.set(ws, info);
            runner.start(p, { command: "setup", prompt });
            return;
          }
          case "kit:models": {              // {role, model: null|"opus"|"sonnet"} -> kit:state (the «Проєкт» tab)
            const p = kitFor(info.doc, m.kit);
            if (!p) throw new kit.KitError("no kit");
            const ROLES = ["ux_auditor", "ui_auditor", "passports", "executor_simple", "executor_complex", "verifier"];
            if (!ROLES.includes(m.role) || ![null, "opus", "sonnet"].includes(m.model ?? null)) throw new kit.KitError("bad model");
            const file = path.join(p, "pipeline.config.json");
            const c = kit.readJson(file, {}) || {};
            c.models = { ...(c.models || {}), [m.role]: m.model ?? null };
            kit.writeJson(file, c);
            return sendState(p, nn, { saved: "models" });
          }
          case "kit:decide": {              // {run, fid, decision, reason} -> kit:state {saved}
            const p = kitFor(info.doc, m.kit);
            if (!p) throw new kit.KitError("no kit");
            kit.decide(p, nn, String(m.fid || ""), m.decision ?? null, m.reason);
            return sendState(p, nn, { saved: m.fid });
          }
          case "kit:finish": {              // {run} -> kit:state {finished}
            const p = kitFor(info.doc, m.kit);
            if (!p) throw new kit.KitError("no kit");
            kit.finish(p, nn);
            sendState(p, nn, { finished: nn });
            // {continue: true}: the edits start at once — no second button after «Завершити тріаж»
            if (m.continue) {
              info.kit = p; plugins.set(ws, info);
              try { syncProject(p); runner.start(p, { command: "continue", prompt: PROMPTS.continue }); } catch (e) { /* busy: the running step goes on */ }
            }
            return;
          }
          case "claude:status": {           // -> claude:busy, later claude:status {ok, text}
            const p = kitFor(info.doc, m.kit);
            if (!p) throw new kit.KitError("no kit");
            if (asking.has(p)) return;
            asking.add(p);
            reply({ type: "claude:busy" });
            askClaude(p).then((r) => r, (e) => ({ ok: false, text: String(e && e.message || e) }))
              .then((r) => { asking.delete(p); reply({ type: "claude:status", ok: !!r.ok, text: String(r.text || "") }); });
            return;
          }
          case "job:start": {               // {action: new|continue|merge|change, nodes?, text?} -> job (and job updates while it runs)
            const p = kitFor(info.doc, m.kit);
            if (!p) throw new kit.KitError("no kit");
            let prompt;
            if (m.action !== "setup" && !kit.state(p).setup) throw new kit.KitError("not set up");
            if (m.action === "setup") prompt = "/pipeline setup\n\nStarted from the Second Look plugin: continue the setup of this project where it stopped (read pipeline.config.json and task.md first).";
            else if (m.action === "new") prompt = `/pipeline new ${kit.screenLinks(p, m.nodes).join(" ")}`;
            else if (PROMPTS[m.action]) prompt = PROMPTS[m.action];
            else if (m.action === "rules") {    // an audit rule to add or change, in the designer's words («Проєкт» tab)
              const text = String(m.text || "").replace(/["\r\n]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 1500);
              if (!text) throw new kit.KitError("empty answer");
              prompt = `/pipeline rules "${text}"`;
            }
            else if (m.action === "product") {  // a change to the product description («Проєкт» tab)
              const text = String(m.text || "").trim().slice(0, 20000);
              if (!text) throw new kit.KitError("empty answer");
              prompt = ["Started from the Second Look plugin: the designer changes the product description of this project.",
                "Update task.md with what follows — keep its structure and headings, change only what the text says, remove any ❓ it answers.",
                "Then say in one line what changed.", "", text].join("\n");
            }
            else if (m.action === "change") {   // the designer's fix at READY, in their own words
              const text = String(m.text || "").replace(/["\r\n]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 1500);
              if (!text) throw new kit.KitError("empty answer");
              prompt = `/pipeline change "${text}"`;
            }
            else throw new kit.KitError("unknown action");
            info.kit = p; plugins.set(ws, info);
            // one language: a new run speaks the window's language — findings, Claude's messages, the report
            // (a run already under way keeps the language it started in)
            if (m.action === "new" && (m.lang === "en" || m.lang === "uk")) {
              const cf = path.join(p, "pipeline.config.json");
              const c = kit.readJson(cf, null);
              if (c && c.language !== m.lang) { c.language = m.lang; kit.writeJson(cf, c); }
            }
            try { syncProject(p); runner.start(p, { command: m.action, prompt }); }
            catch (e) { throw new kit.KitError(e.message === "busy" ? "busy" : e.message); }
            return;
          }
          case "job:answer": {              // {text} -> the answer into the same Claude session
            const p = kitFor(info.doc, m.kit);
            const last = p && runner.get(p);
            if (!last || !last.sessionId) throw new kit.KitError("nothing to answer");
            const text = String(m.text || "").trim().slice(0, 2000);
            if (!text) throw new kit.KitError("empty answer");
            try { runner.start(p, { command: "answer", prompt: text, resume: last.sessionId }); }
            catch (e) { throw new kit.KitError(e.message === "busy" ? "busy" : e.message); }
            return;
          }
          case "job:stop": {                // stops the running step (the log keeps what was done)
            const p = kitFor(info.doc, m.kit);
            if (p) runner.stop(p);
            return;
          }
          case "job:dismiss": {             // the designer read the last message
            const p = kitFor(info.doc, m.kit);
            if (p && runner.dismiss(p)) reply({ type: "job", job: null });
            return;
          }
          case "kit:board": {               // {board} -> kit:state (triage in the plugin: "plugin")
            const p = kitFor(info.doc, m.kit);
            if (!p) throw new kit.KitError("no kit");
            kit.setBoard(p, m.board);
            return sendState(p, nn);
          }
          case "report:data": {             // {run} -> report:data {report} (texts and before/after images)
            const p = kitFor(info.doc, m.kit);
            if (!p) throw new kit.KitError("no kit");
            return reply({ type: "report:data", report: report.build(p, nn) });
          }
          case "exec:result": {             // {id, ok, value|error} from the plugin
            const w = pending.get(m.id);
            if (!w) return;
            pending.delete(m.id);
            return w.resolve(m.ok ? { status: 200, body: { ok: true, value: m.value ?? null } }
                                  : { status: 500, body: { ok: false, error: String(m.error || "error") } });
          }
          default:
            return;
        }
      } catch (e) {
        if (!(e instanceof kit.KitError)) console.error(`[bridge] ${m.type} failed:`, e);
        reply({ type: "error", for: m.type, error: e instanceof kit.KitError ? e.message : "internal error" });
        if (m.type === "kit:decide" || m.type === "kit:finish") {
          try { const p = kitFor(info.doc, m.kit); if (p) sendState(p, nn); } catch (e2) { /* nothing more to say */ }
        }
      }
    });
  });

  return {
    server, wss, kits, exec, runner, configFile, templateKit,
    listen: () => new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(port, "127.0.0.1", () => {
        const p = server.address().port;
        allowedHosts.add(`localhost:${p}`); allowedHosts.add(`127.0.0.1:${p}`); allowedHosts.add(`[::1]:${p}`);
        servers[1].once("error", () => resolve(p));   // no IPv6 here: 127.0.0.1 alone is fine
        servers[1].listen(p, "::1", () => resolve(p));
      });
    }),
    close: () => new Promise((resolve) => {
      for (const w of watchers.values()) { clearTimeout(w.timer); for (const x of w.list) x.close(); }
      watchers.clear();
      for (const ws of wss.clients) ws.terminate();
      wss.close();
      let left = servers.length;
      for (const s of servers) { if (s.listening) s.close(() => { if (!--left) resolve(); }); else if (!--left) resolve(); }
    }),
  };
}

module.exports = { createBridge, VERSION };

if (require.main === module) {
  const port = Number(process.env.SECOND_LOOK_PORT) || 8791;
  const b = createBridge({ port });
  b.listen().then((p) => {
    console.log(`[second-look] bridge ${VERSION} on http://localhost:${p}`);
    console.log(`[second-look] kits: ${b.kits().map((k) => `${k.product} (${k.path})`).join(", ") || "none — add paths to second-look.json"}`);
  }, (e) => { console.error(`[second-look] cannot listen on ${port}: ${e.message}`); process.exit(1); });
}
