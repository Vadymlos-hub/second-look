# Second Look

A Figma plugin for the AI design-audit pipeline (`pipeline-starter-kit`). [Українською](README.uk.md)

**Download:** [the latest release](https://github.com/Vadymlos-hub/second-look/releases/latest) → «Second-Look-….zip» (not «Code → Download ZIP»).

```
Figma Desktop: the Second Look plugin  ⇄  the bridge on your computer (localhost:8791)  ⇄  the project folder + your Claude Code
```

Nothing to pay for: the AI part is done by your own Claude Code with your subscription.

## What it does

- **Runs from the plugin.** Select the screens (up to 3 per run on Claude Pro, up to 5 on Max — more would run into the subscription's usage limit mid-run), press «Start run». Audit → triage → edits in a working copy → check →
  merge into the original. Claude Code works in the background; the plugin shows what it is doing and calls you only
  for your decisions (triage, the result before the merge, a question it can't answer itself).
- **Triage in the plugin.** Every finding with the problem, the proposal and «Show on the canvas» (and back).
  Proposals come after the problems, in their own block — they are optional.
- **Report page.** «Second Look · Report Run N» in your file: before and after for every screen, the changed places
  outlined and numbered, what was not fixed, what the library needs. PDF: File → Export frames to PDF.
- **Projects.** One project per Figma file, set up by a short wizard (file → product → design system → rules).
  A design system can come from the file itself, a Figma library (read-only), a tokens file or Storybook.
- **Language.** English by default; Project tab → Language switches the plugin to Ukrainian and back.
  Every new run speaks that language too: findings, Claude's messages, the report.

## Install (once)

**Before you start:** Figma Desktop, and Claude Code signed in with your Claude account, with the Figma connector turned on.
Node.js is installed by the installer itself if it is missing.

1. **Unzip** «Second-Look.zip» anywhere (e.g. into Documents).
2. **Double-click «Install Second Look».** It checks what is installed, asks where to keep your projects
   (Documents\Second Look by default — each project is a folder with its findings, decisions, before/after pictures and
   log), starts the bridge (and from now on with Windows), and copies the plugin's path for Figma.
3. **In Figma Desktop:** Plugins → Development → Import plugin from manifest… → **Ctrl+V** → Open.
4. **Run the plugin** in your design file (Plugins → Development → Second Look) → **New project**. Claude does the rest.

**On a Mac** it's the same, with these names: double-click **«Install Second Look.command»** (projects go to
Documents/Second Look by default, the bridge starts with every login); in Figma's file window press **Cmd+Shift+G**,
**Cmd+V**, Enter, Open. If macOS says it can't verify the developer: System Settings → Privacy & Security → **Open Anyway**
(or in Terminal type `bash `, drag «install.sh» into the window, press Enter). Node.js comes from Homebrew if it is missing;
without Homebrew the installer opens nodejs.org. Remove the autostart: `bash install.sh --uninstall`.

No administrator rights, no commands to type. Run the installer again any time — it keeps your settings and projects.

If the bridge doesn't run and the plugin's «Start the bridge» button didn't help, double-click **«Start Second Look»**.
Remove the autostart: `powershell -ExecutionPolicy Bypass -File .\install.ps1 -Uninstall` (your projects stay).
