# AI design-audit pipeline — starter kit

*Українська версія — [README.uk.md](README.uk.md).*

A semi-automated pipeline for Claude Code + Figma. AI agents find problems in your layouts and make the edits; the designer makes the decisions at key points. The kit is not tied to any product: you plug in your own product description, rules and Figma file IDs (`/pipeline setup` does this). The pipeline speaks **English or Ukrainian** — you choose on the first question of setup.

## How it works

```
/pipeline new <links to screens>   (one flow or separate screens)
  UX auditor (Opus) + UI auditor (Sonnet)
  → TRIAGE: the designer marks «accept / decline / defer» (a reason is optional)
    (on a claude.ai board or in a markdown file)
  → everything accepted is executed right away on a copy of the file (simple — Sonnet, complex — Opus);
    on «Accept» you can briefly say how to do it; the copy is prepared while you triage
  → verifier (Claude, Codex CLI or ChatGPT; sees only «before/after») → READY
/pipeline merge   → merge into the original + node-by-node check
```

The original Figma pages do not change until `merge`: agents work on copy pages (the «working copy»). All intermediate files (audits, triage with decline reasons, «before → after», verdicts, log) are kept in `runs/`.

## What you need

- **Claude Code** (desktop app, CLI or IDE) and a Claude subscription. On **Pro** the pipeline runs in an economical mode (one agent at a time, Sonnet for some steps, up to 3 screens). On **Max** set `plan: "max"` — the limits are lifted: Opus for the audits, complex edits and the verifier (better quality where judgement matters; mechanical roles stay on Sonnet — faster), parallel independent steps, up to 5 screens.
- **Figma connector** in Claude (MCP with the `use_figma` tool) and a Figma file you can edit.
- **Node.js** — for the scripts in `rules/`. Check: `node -v` in a terminal; if missing — the installer from nodejs.org.
- Optional: **Codex CLI** (`npm i -g @openai/codex`, then `codex login`) — if you want a verifier from another model family.
- Recommended: colors in the file as **variables** with a separate semantic layer (e.g. Brand → Alias → Semantic), spacing and radii as variables, text as styles. Colors as **paint styles** (no color variables) also work: `setup` notices it and checks colors against the styles.

## Installation

> **The first time — on a copy of your Figma file** (File → Duplicate). The pipeline does not touch the original pages until `merge`, but a copy is calmer for a first try.

1. Unzip the archive into any folder and open **the folder itself** in Claude Code as the working directory. In the Claude app: new chat → the environment picker under the input → **+ New environment** → choose the unzipped `pipeline-starter-kit` folder (in the CLI — run `claude` in that folder).
   Inside there is a hidden `.claude` folder (agents and the `/pipeline` command) — do not move it. On a Mac, to see hidden files in Finder: **Cmd + Shift + .**
2. Connect the Figma connector (in the claude.ai connector settings or with `/mcp`).
3. Type **`/pipeline setup`**. Claude will:
   - ask which language to use (English / Українська);
   - find your Figma connector and plug it into the agents;
   - ask for the link to the file, find the components and screens pages, read the variables and styles;
   - ask about the source of truth (Figma, a tokens file from code, Storybook) and the audit rules;
   - fill in `tokens.md` and, from a few answers, `task.md` (product, users, flows, success criteria);
   - set up the triage board (your own claude.ai page or a markdown file) and the verifier;
   - ask about the subscription and write `pipeline.config.json`, then substitute the values into all files (`node rules/apply-config.js`).
4. Start a **new chat in the same folder** (or restart Claude Code) — so the agents pick up your Figma connector — and start the first run: `/pipeline new <links to screens>`. The triage board opens by itself when the first findings are ready.

## Everyday use and several projects

- **The pipeline lives in the folder, not in the chat.** Everything about your product — settings, rules, the log, the run archive — is kept in the folder's files. A new chat in the same folder continues the same project: no need to repeat `setup`. `/pipeline` with no arguments reads `log.md` and continues where it stopped; `/pipeline new …` starts a new run. A fresh chat per run is handy — it is faster and uses less quota.
- **Several products — several folders.** Unzip the same archive again into another folder (e.g. `Pipelines/Product-A`, `Pipelines/Product-B`) and run a separate `setup` there. Each folder has its own Figma file, rules, triage board and log — the projects do not interfere. Just open the chat in the right product's folder.
- **Updating** the kit is done in each folder separately (see «Updating» below); your data is not changed.

## Settings in `pipeline.config.json`

| Key | What it is |
|---|---|
| `COLOR_TOKENS` | `variables` — colors in the file are variables (the `SEMANTIC_COLLECTION` collection); `styles` — colors are paint styles (set by `setup`) |
| `PRODUCT`, `FILE_KEY`, `KIT_PAGE_ID`, `KIT_FRAME_ID`, `VISUAL_PAGE_ID`, `SEMANTIC_COLLECTION`, `FIGMA_MCP`, `BOARD_URL` | filled by `setup`; substituted into the files once |
| `language` | `en` or `uk` — the language of the conversation, reports and the board |
| `board` | `artifact` — triage board as a claude.ai page (buttons, progress, archive); `file` — markdown file `03_triage_board.md` where you put `[x]` (works without claude.ai artifacts) |
| `verifier` | `claude` — the Claude agent (works out of the box); `codex` — Codex CLI, another model family (more independent); `chatgpt` — manual: you upload the folder to ChatGPT and paste the answer |
| `screens` | screen file name → frame name in Figma (screens are found by name, IDs may change) |
| `plan` | Claude subscription: `pro` (economical mode) or `max` (lifts the Pro limits: Opus for the audits, complex edits and the verifier, parallel independent steps, up to 5 screens) |
| `models` | model of each role (UX / UI auditor, passports, simple / complex edits, verifier); `null` = by profile. Change with `/pipeline models` |
| `parallel_audits` | `null` — by profile; `false` — agents one at a time; `true` — the UX audit and screen passports run at the same time |
| `source_of_truth` | where the design-system reference comes from: `figma`, `tokens-file` or `storybook` (see «Source of truth» below) |
| `tokens_file`, `storybook_url` | path to the tokens file and the address of the published Storybook (if that source was chosen) |
| `max_screens_per_run` | how many screens per run (`null` — by profile: 3 on pro, 5 on max) |

**Does running one at a time save tokens?** No — in total the agents spend the same number of tokens. The difference is elsewhere: in parallel it is faster, but the subscription quota (a window of several hours) runs out faster. That matters on Pro, not on Max.
Only independent work can run in parallel: the audits. Executors and the merge always go one at a time — they write to one Figma file and to shared components, parallel writes would conflict. Real token savings come from things already built in: continuing the same agent between batches (does not reload the Figma context), scripts instead of retyping, the right model for the job (Sonnet / Opus).

## Models

By default the subscription profile chooses the model of each role — Opus where the work is judgement, Sonnet where it is mechanical:

| Role | Pro | Max |
|---|---|---|
| UX auditor | Opus | Opus |
| UI auditor | Sonnet | Opus |
| Screen passports | Sonnet | Sonnet |
| Simple edits | Sonnet | Sonnet |
| Complex edits | Opus | Opus |
| Verifier (Claude) | Sonnet | Opus |

Want something else — `/pipeline models`: it shows the table, explains what each choice changes, warns about risky ones (e.g. Haiku for passports) and saves only after your «yes».

## Progress and notifications

During a run the pipeline writes one line before each long step — «Step 6 of 9 · edits, batch 2 of 3 · ~3 min» — and sends a desktop notification when it needs you (triage is ready, the result is ready, a question). So you can do other things meanwhile. The notification works in the Claude desktop app out of the box; in the terminal (CLI) turn on notifications in Claude Code settings (`/config` → notifications) if you want them. At the end it tells you how long the run took.

## Triage board

Two options (`board`, chosen in `setup`):

- **claude.ai page** (`artifact`) — your own private page: findings grouped by screen, «Accept / Decline / Defer» buttons, an optional «How to do it» field, progress, archive of past reviews, readable rule names. Needs Claude Code signed in with a claude.ai account.
- **Markdown file** (`file`) — `03_triage_board.md` in the project. Every finding is a card with the line `Decision: [ ] accept [ ] decline [ ] defer` and `Comment:`. Put `x` in one box (a comment is optional — how to fix, or why you declined), save, run `/pipeline`. Works in any editor and any Claude Code setup.

You can also give decisions in the chat — the pipeline carries them over.

## Verifier

After the edits an independent verifier compares «before» and «after» (screenshots + screen passports) and gives a verdict per item plus new problems. It never sees the executor's report.

| `verifier` | Who checks | Notes |
|---|---|---|
| `claude` | the `verifier` agent (fresh context) | works out of the box; the same model family as the executor, so the check is not fully independent |
| `codex` | Codex CLI (OpenAI), run by the pipeline itself, read-only | more independent; needs a paid ChatGPT plan, `codex` installed and signed in — `setup` detects it and recommends it if it is ready. **Experimental:** not yet tested in a full run |
| `chatgpt` | ChatGPT in the browser, manually | the pipeline prepares a zip and the prompt; you paste the answer into `06_verify.md` |

All three use the same prompt `verify_prompt.md` and the same answer format.

## Source of truth for the design system

Screens and edits are **always in Figma**, but the «correct» tokens and components can come from different places (`source_of_truth` in `pipeline.config.json`, set up by `/pipeline setup`):

| Source | Tokens from | Component reference from |
|---|---|---|
| `figma` (default) | Figma variables | the UI KIT page in Figma |
| `tokens-file` | a tokens file from code: W3C / Style Dictionary JSON, Tokens Studio JSON, CSS variables (`tokens_file`) | UI KIT in Figma |
| `storybook` | the tokens file (`tokens_file`), if any | stories of the published Storybook (`storybook_url`; screenshots need a browser in the session) |

If the source is not Figma, the pipeline matches code tokens to Figma variables (`token-map.json`: automatically by name + your corrections) and looks for **drifts** (rules D1–D3 in `rules/ui-rules.md`), e.g.: «in code `color.text.secondary` = #5B5B5B, in Figma `Text/secondary` = #666666». A fix always brings **Figma to the source of truth**; the pipeline never changes the values of existing variables on its own — it proposes them to you.

Scripts: `rules/figma-vars.js` (export Figma variables), `rules/tokens-import.js` (read the tokens file and compare), `rules/storybook-index.js` (list of Storybook stories).

## Audit rules

The auditors work from two rules files — you do not have to edit them by hand:

- `rules/ux-rules.md` — logic and clarity: Nielsen's heuristics (H1–H10), your product principles (P), your guidelines (G), audit scope (whether to propose missing states and screens);
- `rules/ui-rules.md` — visuals: product parameters (WCAG AA or AAA, desktop / mobile, minimum text), tokens, accessibility, typography, grid, component states, your rules (X), drifts from the source of truth (D).

**How to set them up:**
1. `/pipeline setup` asks with a form: accessibility level, platform, UX audit frame, whether to propose missing states, whether you have your own guidelines. Claude turns guidelines (a file or a link) into numbered rules and shows them for confirmation.
2. `/pipeline rules "<what to change>"` — any time: «buttons always have an icon», «switch to WCAG AAA», «do not propose new screens». Claude shows how the file will change and writes it only after your «yes».
3. **Decision memory:** if at triage you decline findings with the same reason several times (3+), the pipeline offers to turn it into a rule — so the auditors stop proposing it. Nothing is added without your «yes»; critical findings (level 4) are never hidden.

## What to adapt

| File | What it is | Change it? |
|---|---|---|
| `task.md` | product, users, flows, success criteria | required (done by `setup`) |
| `tokens.md` | the design system in plain language | required (done by `setup`) |
| `rules/ux-rules.md` | UX audit rules: Nielsen's heuristics, product principles, your guidelines, audit scope | set up by `setup`, then `/pipeline rules` |
| `rules/ui-rules.md` | UI audit rules: parameters (WCAG AA/AAA, platform, minimum text), tokens, typography, grid, states, your rules (X) | set up by `setup`, then `/pipeline rules` |
| `.claude/agents/*.md` | agents: instructions of each role | optional, for advanced users: your own heuristics and rules (models are set in `pipeline.config.json` → `models` / `/pipeline models`) |
| `CLAUDE.md` | project memory: rules, language, limits | add your principles and the consent to delete the working copy |
| `.claude/skills/pipeline/SKILL.md` | orchestrator logic: stages, stops | only if you change the process |

## Commands

| Command | What it does |
|---|---|
| `/pipeline setup` | first-time setup |
| `/pipeline new <links to screens>` | new run: screens of one flow **or** separate screens of one product (each with its own goal); links to frames or frame names. More screens than the limit — the pipeline asks: the first ones now and the rest next run, choose which, or all at once; `/pipeline new` without links then takes the waiting ones |
| `/pipeline` | continue from where it stopped (e.g. after the triage) |
| `/pipeline merge` | merge the result into the original (first it saves — or asks you to save — a restore point «Before pipeline R<NN>» in Figma version history) |
| `/pipeline change "<description>" <screen>` | the designer's own edit without an audit (through the working copy and the check); at READY it fixes the current result in the same working copy |
| `/pipeline rules "<what to change>"` | add / change / remove an audit rule, e.g. «buttons always have an icon» or «switch to WCAG AAA» |
| `/pipeline models` | see / change which model does each role (with warnings for risky choices) |
| `/pipeline status` | where we are now |

## Updating to a newer kit

Your own data — `pipeline.config.json`, `CLAUDE.md`, `task.md`, `tokens.md`, `rules/ux-rules.md`, `rules/ui-rules.md`, `log.md`, `runs/`, `screens/` — is never overwritten. To take a newer kit, unzip it next to your pipeline and run from your pipeline folder:

```
node rules/update-kit.js --from <path to the new pipeline-starter-kit folder>
```

It copies the new engine (orchestrator, agents, scripts, board, verifier prompt, READMEs), fills in your settings, adds new config keys with their defaults and saves the old engine files to `runs/kit-backup-<date_time>/`. Add `--dry` to see what would change first. If the triage board changed, ask Claude to republish it — the link stays the same.

**Sharing your version of the kit.** To pack a folder into a zip that unpacks the same on Windows, macOS and Linux: `node rules/pack-kit.js <folder> <out.zip>` (only Node is needed).

**Board theme (optional).** To give the triage board your product's colors and fonts, create `triage-board/theme.html` with two parts: `<!-- HEAD -->` (e.g. Google Fonts links) and `<!-- CSS -->` (the `:root` color/font tokens, as in the board's THEME block). `update-kit.js` applies it to every new version of the board.

## Limitations

- **Component libraries.** The pipeline expects components in the same file. If components live in a separate library, they cannot be edited from the product file — such edits go to «Needed in the original». Library variables (e.g. spacing) are found through the screens and can be bound, but not changed.
- **Large files.** The working copy holds only the screens under review (not the whole page) and the whole components page — fast even in files with hundreds of frames. Right after it is created the pipeline compares the copy with the original node by node. If a shared component changes, before the merge the pipeline lists the other screens on **all pages** where it is used (they are not visible in the working copy — review them yourself); the verifier gets the changed components themselves before/after, so the check does not grow with the number of screens.
- **One flow (or one set of separate screens) and up to 3 screens per run** (5 on Max; mobile screens are smaller — 4 is fine). This is not about model strength — even Opus on Max gets worse with more screens, for three reasons: (1) each audit gives at most 12 findings, so on 10 screens that is about one per screen — medium problems simply do not make it into the report (completeness drops, not the quality of each finding); (2) the UI auditor reads every element of every screen with its tokens — on many screens attention to details blurs; (3) triage grows: 3 screens ≈ 30 cards ≈ 10–15 min, 10 screens ≈ 100 cards, and tired decisions are worse than any AI mistake. Several small runs are better than one big one: you see the result after each, and the next run already learns from your decisions. You can still raise the limit yourself — `max_screens_per_run` in `pipeline.config.json` — knowing these costs.
- **The Claude verifier** is not fully independent (same model family as the executor). For a more independent check choose `codex` or `chatgpt`.
- **Codex CLI** is experimental: described, but not yet tested in a full run. CLI flags can change between versions, so the pipeline checks `codex exec --help` before running.
- **Subscription quota:** on Pro one run of 3 screens uses a noticeable part of the session limit (a window of a few hours); in tests a run sometimes hit the limit midway. Nothing is lost — everything is in the files: wait for the limit to reset and type `/pipeline`, it continues from the same step.
- **Time:** roughly 60–65 min for 3 screens on `pro` from start to merge, including your triage (~15–30 min, depending on the number of findings). Faster on `max` (parallel steps, bigger batches). Complex edits (new components and states) take the longest.
- The kit is built from a pipeline tested on a real file, but `setup` on a new file runs for the first time on your side — if something goes wrong, `log.md` shows at which step.

## What's inside

- `.claude/agents/` — `ux-auditor`, `ui-auditor`, `executor` (simple and complex edits, merge), `verifier`, `spec-writer` (takes screen «passports»; each one is checked against its fingerprint by `rules/check-spec.js`). Which model runs each role — see «Models».
- `.claude/skills/pipeline/` — the `/pipeline` orchestrator.
- `rules/` — audit rules (`rules/uk/` — the same in Ukrainian) and scripts: screen passport and its check (and carrying «Ignore» lines to the after-passport), working copy (and the check that nothing outside it depends on it before deleting), comparing screens, other screens with changed components, variables used on screens, board (page and file), readable kit reference (only the components on the screens) and changed components before/after for the verifier, batch log, the run log (`log.js` — real time in every row), verifier prompt, config substitution, source of truth.
- `triage-board/triage.html` — the triage board page (English / Ukrainian; published at the first triage, when the first findings are ready, if you choose the claude.ai board).
- `verify_prompt.md` — the verifier prompt.
- `task.md`, `tokens.md`, `CLAUDE.md`, `log.md` — templates filled by `setup`.
