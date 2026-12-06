# ExampleProduct — AI design-audit pipeline

This folder is a semi-automated design-audit pipeline. AI finds problems and makes the edits, the designer makes the decisions.
Start and continue with `/pipeline` (details in `.claude/skills/pipeline/SKILL.md`). The first time — `/pipeline setup`.

## About the product (details — in `task.md`)

(Filled in at setup: what the product is, for whom, the platform and the screen size, the design principles if any — in the project language.)

## Pipeline user

A product designer. Talk to them only in the project language — `pipeline.config.json` → `language` (`en` / `uk`; English unless they chose Ukrainian) — simply and briefly, without technical details of the scripts; offer decisions as forms with buttons. Stop only where the decision is the designer's (triage, the result in the working copy before merge, a real problem); every other step goes on by itself, without «press Continue» and without confirmations (everything as automated as possible).

## Limits

- Subscription profile — `plan` in `pipeline.config.json` (`pro` / `max`). On `max` the limits below, introduced for the Pro quota, are lifted: Opus for the audits, complex edits and the verifier (mechanical roles stay on Sonnet), parallel independent steps, up to 5 screens. Models per role — `models` in the config, changed with `/pipeline models` (details — «Subscription profile and models» in SKILL.md).
- Agents (on `pro`) — one at a time. Exception: if `pipeline.config.json` has `"parallel_audits": true` — the UX and UI audits run at the same time, after the passports are taken by script (on since 2026-12-01; faster; the same number of tokens, but the subscription quota is used up faster). Edits in Figma — always one at a time.
- Screens — in batches within one flow, not more than `max_screens_per_run` (default 3 on `pro`, 5 on `max`) per run.
- Do not read large files without need; agents return short summaries, full reports — in files.

## Files

| File | Who writes | Who reads |
|---|---|---|
| `task.md`, `tokens.md`, `screens/` | designer (+ orchestrator during setup) | auditors |
| `rules/taste.md` | how good product design looks here (restraint, the product's own means, no generic «AI» look) — shared by the auditors, the executor and the verifier; pipeline code, updated with it | ux-auditor, ui-auditor, executor, verifier |
| `rules/ux-rules.md`, `rules/ui-rules.md` | audit rules: set up by `/pipeline setup`, changed by `/pipeline rules` | auditors |
| `01_ux_audit.md` | ux-auditor (Opus by default) | orchestrator, designer |
| `02_ui_audit.md` | ui-auditor (Sonnet on Pro, Opus on Max) | orchestrator, designer |
| Triage board https://claude.ai/artifact/second-look-example-board | orchestrator adds findings (script `rules/board.js`; `ArtifactData` for the claude.ai board), **the designer makes the decisions** (buttons on the page or `[x]` in `03_triage_board.md`) | orchestrator at STOP 3 |
| `04_triage.md` | orchestrator (script) carries the decisions over from the board | executor |
| `05_changes.md` | executor | designer, verifier (only the list of items) |
| `verify_prompt.md` | shared verifier prompt (Claude, Codex CLI or ChatGPT — `verifier` in the config) | orchestrator |
| `06_verify.md` | verifier | orchestrator |
| `rules/*.js` | scripts: `screen-spec.js` (screen passport, with the layer id on every line), `locate.js` (points each finding at its layers for the plugin), `strip-ids.js` (removes the layer ids from the verifier's passport copies), `make-sandbox.js`, `board.js`, `insert-batch.js`, `fill-verify.js`, `compare-screens.js` (merge check and working copy freshness), `component-usage.js` (other screens with changed components), `screen-vars.js` (variables bound on the screens, incl. library ones), `check-spec.js` (passport fingerprint check), `copy-ignore.js` (carries «> Ignore» lines to the after-passports), `copy-refs.js` (before deleting the working copy: nothing outside it uses its components), `shot.js` (PNG screenshots through the Second Look plugin, no download), `figma-run.js` (runs any read-only Figma script above through the Second Look plugin — the script is not retyped; fallback use_figma), `rebind.js` (a project made from another project: puts this file and product in place of the old ones, run by setup), `guard-library.js` (hook: blocks Figma writes to the library file), `checkpoint.js` (restore point in the Figma version history through the plugin, before a merge), `log.js` (appends a log row with the real time), `archive-run.js` (copies the previous run's files to `runs/run-NN/` before a new run), `kit-parts.js` (readable kit reference: the components on the batch screens), `kit-pairs.js` (changed components before/after for the verifier), `pack-kit.js` (packs a folder into a zip that unpacks the same on any OS), `apply-config.js`; source of truth: `figma-vars.js`, `tokens-import.js`, `storybook-index.js` | orchestrator, spec-writer |
| `log.md` | orchestrator, a row per step — only via `node rules/log.js` (real time) | everyone |
| `runs/run-NN/` | run archive | — |

## Unchangeable rules

- **Delete nothing.** Before a new run, the old files are archived to `runs/run-NN/`.
- The auditors do not see each other's output, the triage or the log.
- The executor takes **only** accepted items and works **only on the copy pages** `UI KIT-pipeline-copy-R<NN>` and `Visual-pipeline-copy-R<NN>` (the orchestrator creates them with `rules/make-sandbox.js` right after the findings go to the board, while the designer does the triage; only the screens under review + the whole UI KIT are copied). It does not touch the original pages. It does not change existing variables and styles — it only creates new ones when an accepted item needs it.
- **No plan to approve:** everything accepted at triage is executed right away in the working copy — simple items on Sonnet, complex ones on Opus (on `max` — everything on Opus). On «Accept» the designer may briefly write how to do it; if there are several options, the executor picks the best one and says which. Fixes — via `/pipeline change` at READY.
- One working copy per run. The original changes only with `/pipeline merge` (after READY and the designer's decision); after a successful merge check the orchestrator deletes the working copy pages of this run — only with the designer's consent: their answer from setup is recorded here («always» — delete without asking after a successful merge check and `copy-refs.js`; «ask every time» — ask first). Until setup records it: ask.
- **A design-system library is read-only.** When `pipeline.config.json` has `library_file_key`, the kit lives in that library file: the pipeline only takes components, variables and styles from it — never edits it, never adds components or variants, never publishes it (a hook, `rules/guard-library.js`, blocks Figma write tools on it). What the library needs is listed in «Needed in the library» for the designer (designer, 2026-12-03).
- The designer decides: triage (with a «how to do it» comment), the result in the working copy before merge.
- Final states of a run: **READY**, **MERGED**, **CLOSED** or **BLOCKED** (with the reason in `log.md`).

## Figma

FileKey `SecondLookExampleFileKey0`. Components page (UI KIT) `90001:1`, kit reference frame `90002:1`, screens page (Visual) `90003:1`.
Screens — in `pipeline.config.json` → `screens` (file name → frame name); on every `/pipeline new` the orchestrator finds them by name.
Source of truth for the design system — `pipeline.config.json` → `source_of_truth` (`figma`, `tokens-file` or `storybook`); screens and edits — always in Figma. If the source is not Figma — reference values are in `tokens.md`, «Source of truth» section; token matches — `token-map.json`.
Colors — variables of the **Mapped** collection (the semantic layer designers use); color tokens of this file: **variables** (`styles` — colors are paint styles, see `tokens.md`). Before `use_figma` always load the `figma:figma-use` skill.
