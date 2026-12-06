// guard-library.js — a Claude Code hook (PreToolUse, see .claude/settings.json): the design-system LIBRARY file is
// read-only for the pipeline. Any Figma tool that could change a file is refused when it targets the library file —
// for the orchestrator and for every agent, whatever the instructions say. Reading the library stays allowed.
// The library file: pipeline.config.json → library_file_key (set by /pipeline setup when the kit lives in a library).
// Claude Code passes the tool call as JSON on stdin; exit 2 with a message on stderr = the call is blocked.
const fs = require('fs');
const path = require('path');

// tools that only read — allowed on the library file
const READ_ONLY = new Set(['get_metadata', 'get_screenshot', 'get_design_context', 'get_variable_defs', 'search_design_system',
  'get_libraries', 'create_session', 'whoami', 'get_code_connect_map', 'get_figjam', 'send_feedback']);

let raw = '';
process.stdin.on('data', (d) => { raw += d; });
process.stdin.on('end', () => {
  let call = {};
  try { call = JSON.parse(raw || '{}'); } catch (e) { process.exit(0); }
  const tool = String(call.tool_name || '');
  if (!/^mcp__.*figma/i.test(tool)) process.exit(0);
  const short = tool.split('__').pop();
  if (READ_ONLY.has(short)) process.exit(0);
  let cfg = {};
  try {
    const dir = process.env.CLAUDE_PROJECT_DIR || call.cwd || process.cwd();
    cfg = JSON.parse(fs.readFileSync(path.join(dir, 'pipeline.config.json'), 'utf8'));
  } catch (e) { process.exit(0); }
  const lib = String(cfg.library_file_key || '').trim();
  if (!lib) process.exit(0);
  const input = call.tool_input || {};
  const target = String(input.fileKey || input.file_key || '');
  if (target !== lib) process.exit(0);
  process.stderr.write(`Blocked: ${lib} is the design-system library (${cfg.library_name || 'library file'}). The pipeline never changes the library — `
    + `no edits, no new variants or components. Work on the screens file; anything the library itself needs goes to «Needed in the library» in 05_changes.md.`);
  process.exit(2);
});
