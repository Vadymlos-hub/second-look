# ux-rules.md — UX audit rules for {{PRODUCT}}

> Status: template — `/pipeline setup` adapts it to the product; change it by hand or with `/pipeline rules "<what to change>"`.
> Every finding of the UX auditor must reference a **rule code** from this file (`H3`, `P2`, `G1`…). No code — not a finding.
> The UX auditor assesses **logic and clarity** (what the user understands, whether they reach the goal, whether they can make a mistake). Visuals — colors, contrast, spacing, fonts, component states — belong to the UI auditor (`rules/ui-rules.md`).

## H — Nielsen's heuristics (base)

Use the heuristic that describes the essence of the problem **most precisely** (not the same one out of habit).

| Code | Rule | What is violated |
|---|---|---|
| **H1** | Visibility of system status | the user does not know what is going on / what happened after an action / where they are in the process |
| **H2** | Match between the system and the real world | language, terms, order differ from the user's world; unclear words or icons |
| **H3** | User control and freedom | no exit, cancel, Undo, editing; the user is locked into one path |
| **H4** | Consistency and standards | the same things look / are named / behave differently; familiar conventions are broken |
| **H5** | Error prevention | the interface makes it easy to take a wrong or harmful action |
| **H6** | Recognition rather than recall | the user has to remember information from elsewhere because it is not shown nearby |
| **H7** | Flexibility and efficiency of use | no shortcuts for frequent actions, extra steps |
| **H8** | Aesthetic and minimalist design | extra or competing information gets in the way of the main thing |
| **H9** | Help users recognize, diagnose and recover from errors | error messages are unclear or do not say what to do |
| **H10** | Help and documentation | an explanation is missing where it is needed |

## P — Product principles (from `task.md`)

> Filled by `/pipeline setup` if «Nielsen + product principles» was chosen: each principle from `task.md` → a separate rule with a checkable wording.

| Code | Rule | What is violated |
|---|---|---|

## G — Team guidelines

> Filled by `/pipeline setup` from the guidelines the person provided (brand book, design principles, writing rules) or by `/pipeline rules`.

| Code | Rule | What is violated | Source |
|---|---|---|---|

## Audit scope

- Propose missing states / screens (section «Missing states / screens»): **yes**
- Maximum findings: **10** in the main table, **3** missing states — a ceiling, not a target: only real problems, 0 is a valid result

## Severity (Nielsen's scale)

- **4 — catastrophe:** the user cannot complete the flow or can take a harmful action without understanding it.
- **3 — major:** the user gets stuck, makes a mistake or loses a lot of time; happens often.
- **2 — minor:** gets in the way, but the user copes.
- **1 — cosmetic:** fix if there is time.
