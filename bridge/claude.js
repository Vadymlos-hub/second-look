// claude.js — runs the designer's own Claude Code (their subscription, their login) in a kit folder.
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");

// The claude executable: SECOND_LOOK_CLAUDE, then PATH, then where its installers put it. On a Mac the bridge runs
// under launchd with a bare PATH (/usr/bin:/bin…), so the usual homes are looked at too: the native installer's
// ~/.local/bin and ~/.claude/local, Homebrew, npm's global bin.
function findClaude(env = process.env, platform = process.platform) {
  if (env.SECOND_LOOK_CLAUDE) return env.SECOND_LOOK_CLAUDE;
  const names = platform === "win32" ? ["claude.exe", "claude.cmd"] : ["claude"];
  const dirs = String(env.PATH || env.Path || "").split(path.delimiter).filter(Boolean);
  const home = os.homedir();
  dirs.push(path.join(home, ".local", "bin"));
  if (platform !== "win32") dirs.push(path.join(home, ".claude", "local"), "/opt/homebrew/bin", "/usr/local/bin", path.join(home, ".npm-global", "bin"));
  for (const d of dirs) for (const n of names) {
    const p = path.join(d, n);
    try { if (fs.statSync(p).isFile()) return p; } catch (e) { /* next */ }
  }
  return null;
}

// Environment for the child: drop markers of a Claude Code session the bridge itself may run in.
function childEnv() {
  const env = { ...process.env };
  for (const k of ["CLAUDECODE", "CLAUDE_CODE_ENTRYPOINT"]) delete env[k];
  // the pipeline's scripts run as «node rules/…»: the node that runs this bridge is always on the child's PATH
  // (under launchd on a Mac the PATH is bare)
  const key = Object.keys(env).find((k) => k.toUpperCase() === "PATH") || "PATH";
  const nodeDir = path.dirname(process.execPath);
  const parts = String(env[key] || "").split(path.delimiter).filter(Boolean);
  if (!parts.includes(nodeDir)) env[key] = [nodeDir, ...parts].join(path.delimiter);
  return env;
}

// `claude -p "<prompt>"` in the kit folder → {ok, text}. The kit's CLAUDE.md, skills and agents load there.
function run(kitDir, prompt, { model = "sonnet", timeoutMs = 240000 } = {}) {
  const exe = findClaude();
  if (!exe) return Promise.resolve({ ok: false, text: "Claude Code not found" });
  return new Promise((resolve) => {
    const child = spawn(exe, ["-p", prompt, "--model", model], { cwd: kitDir, env: childEnv(), stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    let out = "", err = "";
    child.stdout.on("data", (d) => { out += d; });
    child.stderr.on("data", (d) => { err += d; });
    const timer = setTimeout(() => { child.kill(); resolve({ ok: false, text: "timeout" }); }, timeoutMs);
    child.on("error", (e) => { clearTimeout(timer); resolve({ ok: false, text: e.message }); });
    child.on("close", (code) => {
      clearTimeout(timer);
      const text = out.trim();
      resolve(code === 0 ? { ok: true, text } : { ok: false, text: (text || err.trim()).slice(-1500) });
    });
  });
}

const askStatus = (kitDir) => run(kitDir, "/pipeline status");

module.exports = { findClaude, childEnv, run, askStatus };
