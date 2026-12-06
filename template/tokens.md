# tokens.md — {{PRODUCT}}

> Filled by `/pipeline setup` from the local variables and styles of the Figma file; the designer confirms. Source of truth — Figma (or the «Source of truth» section below, if it is a tokens file / Storybook).
> On every `/pipeline new` the orchestrator compares this file with the variables in Figma and adds new ones.

## Color variables (how to use)

Color tokens: **{{COLOR_TOKENS}}**. Layers: <e.g. Brand (palette) → Alias → **{{SEMANTIC_COLLECTION}}** (semantics)>. On layouts — only **{{SEMANTIC_COLLECTION}}**. <If colors are paint styles (`styles`): list the paint styles here by group (name → hex) and say which ones are for text, surfaces, borders, status.>

| Group | Tokens (name → reference) |
|---|---|
| Surface | … |
| Border | … |
| Text | … |
| Icon | … |

## Grid

- Layout width, columns, gutter, margin: …

## Spacing (variables, collection `…`)

| Token | px |
|---|---|

## Radii (variables, collection `…`)

| Token | px |
|---|---|

## Typography (text styles)

| Style | Font | Size | Line height |
|---|---|---|---|

## Effects

- …

## Rules of use

- Colors — only {{SEMANTIC_COLLECTION}} variables; spacing and radii — only variables; text — only text styles.

## Designer decisions

- Are all component states drawn: …
- Exceptions (e.g. logo without a text style): …
