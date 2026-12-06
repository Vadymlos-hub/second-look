# taste.md — how good product design looks here (for the auditors, the executor and the verifier)

Short on purpose: read «For everyone», the platform section that fits the product (its platform is in `task.md` / the «Product parameters» of `rules/ui-rules.md`; both if it has both) and your own section. These rules are general — they hold for any product and any design system. The product's own design (its screens, kit / library, tokens, brand) is the reference: these rules never override it, they only say how to stay in it. Adapted from the Impeccable skill (Apache-2.0, «Operate» mode, «quieter», «distill», native iOS notes) and Emil Kowalski's design-engineering notes, rewritten for auditing and editing existing mobile screens in Figma.

## For everyone

- **This is a product, not a poster.** The user is in a task. Earned familiarity beats expression: a fluent user should trust every screen at once and never pause at a «subtly off» element. The tool disappears into the task.
- **Refine, do not redesign.** Keep the product's identity, behaviour, copy and everything outside the item. A fix must look as if the product's own designer made it.
- **The product's world first.** Before judging or changing anything, look at how the product already does it — the same kind of element on other screens, the kit or library component and its states, the tokens. Consistency is a virtue: if the same thing looks different in two places, one of them is wrong.
- **Restraint, not a ban.** Every element earns its place. Adding is right when the user really lacks something (feedback after an action, a step, information to decide, a way back); before adding, check whether changing, moving or removing what is there solves it as well. Do not pile several new elements onto one screen.
- **Hierarchy through subtlety.** One obvious primary action per screen. Order by size, weight and space before colour and boldness. Things that are not primary recede (secondary styles, neutral colours) — never make everything equally loud.
- **Cohesion.** A new element matches the personality of the rest: the same radii, stroke weights, spacing rhythm, text styles and icon style.
- **Accessibility stays — done the system's way.** Contrast, target sizes and states are real requirements. Meet them with the product's means, in this order: an existing state / variant → a same-role token one step stronger at the same stroke weight → the product's surfaces, fills or spacing. If only a crude fix would meet it, say «needs a design-system decision» — do not make it crude.

### Never (the generic «AI» look)

These are bans on **adding** what the product does not have. If the product's own design system deliberately uses something from this list (a brand with gradients, glass, heavy outlines, a neo-brutalist style), it is the product's language — keep to it and do not «fix» it.

- Strokes thicker than the system uses for that kind of element; borders, outlines or dividers added «for visibility».
- Colours outside the palette, full-saturation accents on inactive things, grey text on a coloured surface (use a darker shade of that colour).
- Decoration the product does not have: glow, gradients, gradient text, glass / blur, hard offset shadows, coloured side stripes on cards or alerts.
- Cards inside cards; a card around something that only needs spacing; a row of identical «icon + heading + text» cards standing in for real content.
- Badges, labels or eyebrows above headings that add nothing; emoji or a foreign icon set instead of the product's icons.
- Reinventing a standard control or pattern for flavour (custom switches, odd form fields, a modal where inline would do).

## Mobile screens (iOS / Android apps)

- Respect the platform's patterns (iOS / Android): content inside the safe area, a tab bar for 2–5 top-level sections (sections, not actions), a navigation stack for depth, a sheet for a self-contained sub-task, the system back gesture untouched, platform controls (switch, segmented control, pickers, action sheets, swipe actions) rather than look-alikes.
- Tap targets ≥ 44×44 (iOS pt / 48 dp on Android) with breathing room between adjacent ones.
- One tint / accent colour drives interactive elements; it is not decoration.
- The tell of a weak mobile screen is «ported from a website»: web-shaped buttons, hover-dependent affordances, bespoke card stacks where a grouped list belongs.

## Web and desktop screens (sites, web apps, dashboards, tools)

- Standard navigation the user already knows: a top bar and / or a side nav, tabs, breadcrumbs for depth; one clear primary action per view.
- Targets at least 24×24 px (WCAG 2.2), comfortably larger for primary actions; a visible focus state on everything interactive (keyboard users); hover never the only way to reveal an action.
- Density is allowed where the user works with data (tables, panels, settings) — consistency and scanability matter more than air there. Long reading text keeps a comfortable line length (roughly 60–80 characters).
- Layout that holds at the widths the product supports: what collapses, what wraps, what scrolls is part of the design, not an accident.
- The tell of a weak web screen is a «template look»: a hero with a big number and three stat cards, rows of identical feature cards, a modal for something that could be inline.

## UX audit

- A finding is worth it only if a user would really feel it on this flow. The limit is a ceiling; zero findings is a valid result.
- Name the user's problem, not a missing widget. The proposal fixes that problem with the smallest change that works, using an existing component or pattern of the product (name it).
- Simplicity is removing obstacles, not features: never propose removing information the user needs to decide, and do not hide a key action to make a screen «cleaner».
- Missing states: prioritise the ones this flow really reaches (an error the user can cause, an empty list they will see, loading they will wait through).

## UI audit

- Judge against the product, not against taste in general: a finding says how this element differs from how the product does the same thing elsewhere (token, style, component state, spacing scale) — with evidence from the passport.
- Fixes in the order of «For everyone → Accessibility». Never propose anything from «Never».
- Too loud is a problem too: several equally bold elements competing, too many colours or sizes, heavy strokes, extreme spacing jumps. The usual fix is to quiet things down — fewer weights, neutral colours, thinner or no lines, more consistent spacing — not to add.

## Edits

- **Reference first.** Before creating an element or changing a look, find the closest existing one in the product and build from it (its instance or its structure); match its stroke weights, radii, paddings, text styles, colours. Note the reference: «based on <element / screen>».
- **Smallest change that does the item.** Leave everything outside the item as it is.
- **Quiet over loud.** When in doubt between two options, take the one that adds less visual weight.
- **One look at anything new** (a new element or a changed look): one screenshot of the area next to its reference; if it does not look like the product — fix it once.

## Verification

An edit that does not look like the product is a new problem even when the item is «done»: a stroke heavier than the same kind of element elsewhere, a radius / spacing / text style the product does not use, decoration from «Never», a screen that became visibly busier, a key piece of information removed.
