// runner.js — runs pipeline steps with the designer's own Claude Code, in the background, from the plugin.
//
// One job at a time per kit: `claude -p --output-format stream-json` in the kit folder (its CLAUDE.md, the /pipeline
// skill and the agents load there). The orchestrator does one step and stops at a manual point, so each button
// in the plugin is one job: «Start a run» = /pipeline new <links>, «Continue» = /pipeline, «Merge» = /pipeline merge.
// When the orchestrator needs an answer it ends its message with an ```options block (no forms in the background);
// the answer goes back into the same session with --resume.
//
// Idea from Figmosha's chat.py (MIT, Denys Osadchyi): stream-json events → short activity lines, buttons from a
// fenced block in the reply. The code here is Second Look's own.
"use strict";
const path = require("path");
const crypto = require("crypto");
const { spawn } = require("child_process");
const claude = require("./claude");

// What the orchestrator and its agents need, and nothing that reaches outside the kit's own work.
const ALLOWED_TOOLS = [
  "Read", "Write", "Edit", "Glob", "Grep", "Skill", "Agent", "Task", "TodoWrite",
  "Bash(node *)", "Bash(codex *)", "PowerShell(node *)", "PowerShell(codex *)",   // Windows: Claude Code also has a PowerShell tool
  // archiving the previous run's files («copy, not move», nothing is deleted)
  "Bash(cp *)", "Bash(mkdir *)", "Bash(ls *)",
  "PowerShell(Copy-Item *)", "PowerShell(New-Item *)", "PowerShell(Test-Path *)", "PowerShell(Get-ChildItem *)",
  // looking at files (read-only)
  "Bash(cat *)", "Bash(head *)", "Bash(tail *)", "PowerShell(Get-Content *)",
  "mcp__plugin_figma_figma", "mcp__claude_ai_Figma",
];

// The window's language (the designer's choice in the plugin, told on hello / on a switch): the progress lines and the
// names of the plugin's buttons Claude points at are in it. The pipeline's own texts follow the project's language.
let uiLang = "en";
function setLang(lang) { uiLang = lang === "uk" ? "uk" : "en"; }
const BUTTONS = {
  en: { cont: "Resume run", project: "the Project tab", finish: "Finish triage", merge: "Merge into the original" },
  uk: { cont: "Продовжити прогін", project: "вкладка «Проєкт»", finish: "Завершити тріаж", merge: "Злити в оригінал" },
};
function systemPrompt(lang = uiLang) {
  const b = BUTTONS[lang] || BUTTONS.en;
  return [
    "You run in the background for Second Look, a Figma plugin. The designer reads your last message in a narrow panel and",
    "cannot see the terminal. AskUserQuestion and other forms are not available here. Wherever the pipeline says to ask",
    "with a form: write the question in one or two short sentences, then put the choices (2 to 4, the recommended one",
    "first) in a fenced block that starts with ```options, one choice per line, and stop. The designer's answer comes as",
    "the next message. Ask only where the pipeline truly needs the designer's decision; never stop between steps just to",
    "have «Continue» pressed — go on in the same call. Keep the last message short: at most 4 lines, in the pipeline",
    "language; the first line is the result in one sentence; no file names, no technical lists. Write the description of",
    "every Agent, Bash, PowerShell and Figma call in the pipeline language too: the designer sees it as progress.",
    `The plugin's buttons are named exactly like this (name them so, even when you write in another language): «${b.cont}», «${b.finish}», «${b.merge}», ${b.project}.`,
    `Instead of «run /pipeline» say «press «${b.cont}» in the plugin»; instead of /pipeline models, /pipeline rules or editing task.md`,
    `point to ${b.project} in the plugin — never name a slash command or a file. After «${b.finish}» in the plugin the edits start`,
    `by themselves: never ask to press «${b.cont}» after the triage. Instead of «/pipeline merge» say «press «${b.merge}»».`,
    "The triage board is the Second Look plugin itself.",
    "The plugin is open in the designer's Figma file: take every PNG screenshot with `node rules/shot.js <id> <file> … --max N`",
    "(no download needed); use get_screenshot only when it exits with 3. Run every shell command on its own: one plain `node rules/…` (or one allowed command) per call — no loops, no chains with ;, &&, || or pipes, no redirections; they are refused here. Archive with `node rules/archive-run.js`, copy files with the Read and Write tools. Never ask the designer to do technical work",
    "(save files, take screenshots, run or allow commands, copy anything): that is your job. If a tool or command is not",
    "allowed here, do not ask the designer to work around it: say in one plain sentence what could not be done and stop.",
  ].join(" ");
}
const SYSTEM = systemPrompt("en");

// The kit's scripts in the designer's words.
const SCRIPT_NAMES = {
  "screen-spec": ["Figma: screen passport", "Figma: паспорт екрана"], "make-sandbox": ["Figma: creating the working copy", "Figma: створює робочу копію"],
  "compare-screens": ["Figma: comparing screens", "Figma: порівнює екрани"],
  "copy-refs": ["Figma: checking whether the working copy can be removed", "Figma: перевіряє, чи можна прибрати робочу копію"],
  "component-usage": ["Figma: looking for other screens with the changed components", "Figma: шукає інші екрани зі зміненими компонентами"],
  "kit-parts": ["Figma: UI KIT components on the screens", "Figma: компоненти UI KIT на екранах"],
  "kit-pairs": ["Figma: changed components before and after", "Figma: змінені компоненти до і після"],
  "screen-vars": ["Figma: variables on the screens", "Figma: змінні на екранах"], shot: ["Figma: screen pictures", "Figma: знімки екранів"],
  checkpoint: ["Figma: saving a restore point", "Figma: зберігає точку відновлення"], locate: ["Linking findings to layers", "Прив'язує знахідки до шарів"],
  board: ["Preparing findings for triage", "Готує знахідки для тріажу"], "check-spec": ["Checking the passports", "Перевіряє паспорти"],
  log: ["Writing the step to the log", "Записує крок у журнал"],
};

// One short line for a tool call (what the designer sees under «Claude працює»).
function activityLine(block, lang = uiLang) {
  const T = (en, uk) => (lang === "uk" ? uk : en);
  const name = String(block.name || "tool");
  const inp = block.input && typeof block.input === "object" ? block.input : {};
  let line;
  if (name === "Bash" || name === "PowerShell") {
    const cmd = String(inp.command || "");
    const inFigma = /figma-run\.js\s+rules\/([\w-]+)\.js/.exec(cmd);
    const script = inFigma || /node\s+rules\/([\w-]+)\.js/.exec(cmd);
    const known = script && SCRIPT_NAMES[script[1]] && T(...SCRIPT_NAMES[script[1]]);
    line = inp.description || (known ? known : script ? `${T("Script", "Скрипт")} ${script[1]}` : T("Looking through the project files", "Переглядає файли проєкту"));
  }
  else if (name === "Agent" || name === "Task") line = `${T("Agent", "Агент")} ${inp.subagent_type || ""}: ${inp.description || ""}`.replace(/:\s*$/, "");
  else if (/use_figma$/.test(name)) line = `Figma: ${inp.description || T("reading or changing the file", "читає або змінює файл")}`;
  else if (/get_screenshot$/.test(name)) line = T("Figma: screen picture", "Figma: знімок екрана");
  else if (/^mcp__/.test(name)) line = `Figma: ${name.split("__").pop()}`;
  else if (inp.file_path) line = `${(lang === "uk" ? { Read: "Читає", Write: "Пише", Edit: "Редагує" } : { Read: "Reading", Write: "Writing", Edit: "Editing" })[name] || name} ${path.basename(String(inp.file_path))}`;
  else if (name === "Skill") line = `${T("Skill", "Навичка")} ${inp.skill || inp.command || ""}`.trim();
  else line = name;
  line = line.split(/\s+/).join(" ").trim();
  return line.length > 120 ? line.slice(0, 119) + "…" : line;
}

// «You've hit your 5-hour limit · resets 10:50pm (Europe/Berlin)» → {resets: "10:50pm (Europe/Berlin)"}; null otherwise.
function limitOf(text) {
  const t = String(text || "");
  if (!/(hit|reached) your [^.\n]{0,40}limit|usage limit/i.test(t)) return null;
  const m = /resets? (?:at )?([^\n.]{1,60})/i.exec(t);
  return { resets: m ? m[1].trim() : null };
}

// The ```options block out of a reply → {text, options}.
function parseReply(text) {
  const options = [];
  const clean = String(text || "").replace(/```options[ \t]*\r?\n([\s\S]*?)```[ \t]*/g, (_, body) => {
    for (const l of body.split(/\r?\n/)) { const o = l.replace(/^[-*\d.)\s]+/, "").trim(); if (o) options.push(o); }
    return "";
  });
  return { text: clean.trim(), options: options.slice(0, 4) };
}

function createRunner({ onUpdate = () => {}, spawnClaude, findClaude = claude.findClaude } = {}) {
  const jobs = new Map();   // kit -> job

  function publicJob(j) {
    if (!j) return null;
    const { child, buf, ...rest } = j;
    return { ...rest, activity: j.activity.slice(-5) };
  }
  let throttle = new Map();
  function update(j, now) {
    clearTimeout(throttle.get(j.kit));
    if (now) { onUpdate(j.kit, publicJob(j)); return; }
    throttle.set(j.kit, setTimeout(() => onUpdate(j.kit, publicJob(j)), 250));
  }

  function onEvent(j, ev) {
    if (ev.session_id) j.sessionId = ev.session_id;
    if (ev.type === "assistant") {
      for (const b of (ev.message && ev.message.content) || []) {
        if (b.type === "text" && b.text && b.text.trim()) j.lastText = b.text;
        else if (b.type === "tool_use") { j.activity.push({ text: activityLine(b), at: Date.now() }); j.activity.splice(0, j.activity.length - 20); }
      }
      update(j);
    } else if (ev.type === "result") {
      const raw = typeof ev.result === "string" && ev.result.trim() ? ev.result : j.lastText;
      const { text, options } = parseReply(raw);
      j.reply = text; j.options = options;
      j.error = ev.is_error ? (text || "Claude Code stopped with an error") : null;
      const lim = limitOf(raw);
      if (lim) j.limit = lim;
      j.denied = (ev.permission_denials || []).map((d) => d.tool_name).filter(Boolean);
      j.costUsd = ev.total_cost_usd ?? null;
    }
  }

  function start(kitDir, { command, prompt, resume } = {}) {
    const cur = jobs.get(kitDir);
    if (cur && cur.status === "running") throw new Error("busy");
    const exe = (spawnClaude ? "claude" : findClaude());
    if (!exe) throw new Error("Claude Code not found");
    const args = ["-p", "--output-format", "stream-json", "--verbose", "--permission-mode", "acceptEdits",
                  "--append-system-prompt", systemPrompt(), "--allowedTools", ALLOWED_TOOLS.join(",")];
    if (resume) args.push("--resume", resume);
    const j = { id: crypto.randomUUID(), kit: kitDir, command, status: "running", startedAt: Date.now(), endedAt: null,
                activity: [], sessionId: resume || null, lastText: "", reply: "", options: [], error: null, denied: [], costUsd: null, buf: "" };
    const child = (spawnClaude || ((a, o) => spawn(exe, a, o)))(args, { cwd: kitDir, env: claude.childEnv(), stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
    j.child = child;
    jobs.set(kitDir, j);
    child.stdin.end(String(prompt));                  // the prompt via stdin: no argument parsing around it
    child.stdout.on("data", (d) => {
      j.buf += d;
      let i;
      while ((i = j.buf.indexOf("\n")) >= 0) {
        const line = j.buf.slice(0, i).trim(); j.buf = j.buf.slice(i + 1);
        if (!line) continue;
        try { onEvent(j, JSON.parse(line)); } catch (e) { /* not a JSON line */ }
      }
    });
    let err = "";
    child.stderr.on("data", (d) => { err = (err + d).slice(-2000); });
    const finish = (code, failure) => {
      if (j.status !== "running") return;
      // the subscription's usage limit ran out: a state of its own (nothing is broken, it goes on after the reset)
      if (!j.limit) { const lim = limitOf(err) || limitOf(j.lastText); if (lim) j.limit = lim; }
      j.status = j.stopped ? "stopped" : j.limit ? "limit" : (failure || (code !== 0 && !j.reply) || j.error) ? "failed" : "done";
      if (j.status === "failed" && !j.error) j.error = failure || err.trim().split(/\r?\n/).slice(-3).join(" ") || `exit ${code}`;
      j.endedAt = Date.now();
      update(j, true);
    };
    child.on("error", (e) => finish(null, e.message));
    child.on("close", (code) => finish(code));
    update(j, true);
    return publicJob(j);
  }

  function stop(kitDir) {
    const j = jobs.get(kitDir);
    if (!j || j.status !== "running") return false;
    j.stopped = true;
    try { j.child.kill(); } catch (e) { /* already gone */ }
    return true;
  }

  return { start, stop, get: (kitDir) => publicJob(jobs.get(kitDir)), dismiss: (kitDir) => { const j = jobs.get(kitDir); if (j && j.status !== "running") { jobs.delete(kitDir); return true; } return false; } };
}

module.exports = { createRunner, activityLine, parseReply, limitOf, ALLOWED_TOOLS, SYSTEM, systemPrompt, setLang };
