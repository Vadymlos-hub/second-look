# ui-rules.md — UI audit rules for {{PRODUCT}}

> Status: template — review the rules for your design system (names of token groups, scales, styles) and write «confirmed <date>» here.
> Every finding of the UI auditor must reference a **rule code** from this file (e.g. `T3`, `A1`). No code — not a finding.
> **Priority of sources:** 1) your system — `tokens.md` and Figma variables; 2) WCAG 2.2; 3) UI basics; 4) selected rules from impeccable. If rules conflict — the higher one wins.
> Component reference: `rules/ui-kit.png` (screenshot of the UI KIT page from Figma) or `rules/ui-kit/` (Storybook). If a component on the screen differs from the kit — that is finding `C3`.

## Product parameters (set by `/pipeline setup`, changed by `/pipeline rules`)

| Parameter | Value | What it affects |
|---|---|---|
| Accessibility level | **WCAG 2.2 AA** | A1: AA — text ≥ 4.5:1 (large ≥ 3:1); AAA — text ≥ 7:1 (large ≥ 4.5:1) |
| Platform | **desktop** | A4: desktop — target ≥ 24×24 px; mobile / both — ≥ 44×44 px |
| Minimum body text | **16 px** | Ty2 |
| Volume | up to 10 findings, up to 3 proposals (a ceiling, not a target) | report limit |

Read the thresholds in the rules below **from this table** if they differ from the examples in the text.

## What the auditor gets

- `task.md` — who the user is and what they do (to understand what matters on the screen);
- `tokens.md` — tokens and rules of use;
- `screens/<screen>.png` — how it looks;
- `screens/<screen>.spec.md` — **screen passport**: for each element — text style, {{SEMANTIC_COLLECTION}} color token, spacing, radius, and what is NOT bound. Take exact values from here, not «by eye» from the screenshot;
- `rules/ui-kit.png` (or `rules/ui-kit/`) — reference of components and their states.

---

## T — Tokens (your system, highest priority)

| Code | Rule | How to check |
|---|---|---|
| **T1** | Colors — only variables of the **{{SEMANTIC_COLLECTION}}** collection. Not lower layers (palette / alias), not hardcode. **If the file keeps colors as paint styles** (color tokens: **{{COLOR_TOKENS}}**) — only paint styles from `tokens.md`; a style is not a violation, a color without a style is. | passport: color without a token or from another collection |
| **T2** | The token matches the role: `Text/*` — text, `Surface/*` — backgrounds, `Border/*` — borders and dividers, `Icon/*` — icons (or the corresponding groups of your system from tokens.md). | passport: element role ↔ token group |
| **T3** | Same role — same token on all screens and in all instances (all source tags, all placeholders, all section labels…). | passport: compare identical elements |
| **T4** | Spacing (padding, gap) — only from the spacing scale in tokens.md (e.g. multiples of 4). | passport: value without a variable or outside the scale |
| **T5** | Radii — only from the radius scale in tokens.md. | passport |
| **T6** | Text — only text styles from tokens.md. Shadows — only effect styles. | passport: text without a style, shadow without a style |
| **T7** | Color semantics are stable and match tokens.md (e.g. Error — error / deletion, Success — success, Warning — warning, Primary — only interactive actions). | screenshot + passport |

## A — Accessibility (WCAG 2.2)

| Code | Rule | Threshold |
|---|---|---|
| **A1** | Contrast of text against its background | ≥ 4.5:1; large text (≥ 24px or ≥ 18.66px bold) ≥ 3:1. Placeholders too — 4.5:1 (AAA — see «Product parameters») |
| **A2** | Contrast of important non-text elements: input border, icon without a label, button edge, focus indicator, selection state | ≥ 3:1 against the adjacent color |
| **A3** | Color is not the only carrier of meaning (High/Medium, before/after, selected item) | there is also a shape, text, icon or underline |
| **A4** | Target size | ≥ 24×24px (preferably 44×44 for main actions; see «Product parameters») |
| **A5** | Visible focus state for every interactive element | present in the kit / on the screen |

Compute contrast from the **hex in the passport** (WCAG relative luminance formula), show the number, e.g. «3.9:1 < 4.5:1».

## Ty — Typography

| Code | Rule | Source |
|---|---|---|
| **Ty1** | The hierarchy reads without reading the text: heading, body, labels, metadata differ at first glance. Adjacent roles are not too similar in size/weight. | basics + impeccable |
| **Ty2** | Body text for reading — at least 16px (see «Product parameters»). 12–14px — only labels, metadata, dense lists. | impeccable (16px body floor) |
| **Ty3** | Line length of body text — 45–75 characters (up to ~90 is acceptable in a dense interface). | impeccable |
| **Ty4** | The same role has the same style on all screens. | impeccable |
| **Ty5** | Accent / display font — only where tokens.md allows it (e.g. logo and large headings). | tokens.md |

## L — Grid, spacing, grouping

| Code | Rule | Source |
|---|---|---|
| **L1** | The grid from tokens.md (layout width, columns, gutter, margin); elements are aligned to shared edges. | tokens.md |
| **L2** | Identical components have identical inner padding. | basics |
| **L3** | Proximity: related things are closer to each other than to unrelated ones; more space above a section heading than below it. | impeccable |
| **L4** | Rhythm: alternating dense and airy intervals, not one spacing everywhere. | impeccable |
| **L5** | «Squint test»: if you blur the screen, the main element, the secondary one and the main groups are visible in the right order. | impeccable (squint test) |

## C — Components and states

| Code | Rule | Source |
|---|---|---|
| **C1** | An interactive element has states: default, hover, focus, pressed, disabled. | basics + impeccable |
| **C2** | Fields and lists have: empty, loading, error (a field — also filled). Actions with a result — success / done. | impeccable |
| **C3** | A component on the screen = the component in the kit: the same look, no local «touch-ups». | basics |
| **C4** | Not more than one primary action in one area. | basics |
| **C5** | A selected / active state differs by more than a shade (see A3). | basics |

## V — Visual cleanliness (selected from impeccable)

| Code | Rule |
|---|---|
| **V1** | A shadow has an offset and a soft blur; a shadow only shows depth or state, not decoration. |
| **V2** | Do not nest a card in a card. |
| **V3** | No colored side stripe (border-left/right > 1px) on cards, list items, alerts. |
| **V4** | Icons — from one set: the same style, stroke width, size within a role. No emoji instead of icons. |
| **V5** | Secondary text on a colored background — a shade of that color or of the main text, not a neutral grey. |

---

## X — Team rules

> Filled by `/pipeline setup` (from the person's guidelines) and by `/pipeline rules "<rule>"`. Numbering X1, X2… Severity — in the column (default 2).

| Code | Rule | How to check | Severity | Source |
|---|---|---|---|---|

## D — Drift from the source of truth (only if `source_of_truth` ≠ figma)

| Code | Rule | How to check |
|---|---|---|
| **D1** | The value of a Figma variable = the value of the token in the source of truth. | `tokens.md`, «Source of truth» section: rows with ⚠ — drift; a finding if the variable is used on the screen (passport) |
| **D2** | An element on the screen uses a variable that has a matching source token; a color/spacing without a matching token is a finding. | passport + «Source of truth»: a variable with «—» in the token column or a value that is not among the tokens |
| **D3** | A component on the screen looks like the Storybook reference (sizes, spacing, radii, states). | `rules/ui-kit/<story>.png` against the screenshot and passport |

Proposed fix for D1–D3: **in Figma** bring it to the source of truth (not the other way round). If the right fix is to change the value of an existing variable, it goes to «Needed in the original» (the executor does not change existing variables).

## Severity (UI)

| Level | When |
|---|---|
| **4 — catastrophe** | important text cannot be read or an action cannot be taken: A1 fails on the main action or body text, no A5 on a key element |
| **3 — major** | any other WCAG violation (A1–A5); wrong color semantics that changes the meaning (T7); a missing state without which the flow breaks (C2) |
| **2 — minor** | values outside tokens (T1–T6), inconsistency (T3, Ty4, C3, L2), broken hierarchy (Ty1, L5), drift from the source of truth (D1–D3; level 3 if it changes meaning or contrast) |
| **1 — cosmetic** | V1–V5, small alignment issues (L1), rhythm (L4) |

## Findings and proposals — two different types

**Finding** (`UI-01…`, main table) — a violation of a rule from this file. The rule code is mandatory. The fix — within tokens: name a specific {{SEMANTIC_COLLECTION}} token, text style, value from the spacing scale.

**Proposal** (`UI-P01…`, separate «Proposals» section) — an idea that goes beyond the rules and the current system: comparison with a standard or best practice, a new palette or shade, different typography, a different component pattern. Allowed, but:
- it is **not a violation** and has no severity — only «Value» (high / medium / low) and «Cost of change» (small / medium / large: how many screens and tokens it touches);
- **reasoning** is mandatory: which problem of the user it solves on this screen (not «prettier»);
- **example** is mandatory: the name of a standard or product and what exactly to look at there (e.g. «Material 3 — Chips, Selected state»; «GitHub — diff in a pull request: labels and −/+ signs»). A link — only if you are sure; otherwise write «link needs checking». Do not invent URLs;
- not more than **5** proposals per batch; proposals do not replace findings.

## What the UI auditor does NOT do

- Does not assess the logic of the flow, copy, clarity of actions — that is the UX auditor.
- Does not pass off taste as a violation: anything not backed by a rule with a code is a proposal, not a finding.
- If a value is visible neither in the passport nor on the screenshot — «needs check», no inventions.
