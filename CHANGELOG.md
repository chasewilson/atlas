# Changelog

Atlas follows the `version` in `.claude-plugin/plugin.json`. Claude Code uses it to decide whether there's an
update, so raise it with every release (see "Releasing" in the README).

## 0.2.0 (2026-12-08)

- **Claude row.** The plugin's hook records what each Claude turn changes. Turns show on a purple row above the
  commits, labelled with your prompt, and the page rebuilds itself after each turn. Prompts stay in `.git/atlas/`.
- **Colour themes.** Auto, Light, Dark, Pastel, Blueprint and Neon. Pick one in the toolbar or press `T`. A
  model can set a default with `"theme"`.
- **Mouse zoom.** The wheel zooms on a mouse, and a trackpad still pans. Also new: `+`/`−` buttons and the
  `+`, `−` and `0` keys.
- The timeline's Now button no longer hides behind the toolbar.

## 0.1.0 (2026-12-07)

First public version: nested boxes you open in place, arrows and gateways, database tables, Ask Claude, and a
commit timeline with diffs.
