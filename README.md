# Atlas

A Claude Code plugin. `/atlas` maps a codebase as nested boxes you open in place: the app, then
frontend / backend / database, then meaningful groups, then files. Arrows come from real imports, and arrows
leaving an open box merge at a gateway dot on its border. Hover shows one line. Drag boxes where you like. A timeline of recent commits lights up what changed,
and right-clicking a box asks Claude about it.

## Install

```
/plugin marketplace add papapitufo/atlas
/plugin install atlas@atlas
```

Then run `/atlas` in any repo (JS/TS, Java/Kotlin, Python).

## How it works

- Claude writes `<repo>/.atlas/model.json`: the **meaning**. Boxes, names, ≤10-word summaries, which files
  each group owns (globs), outside services, people, and links code can't show.
- `skills/atlas/build.mjs` adds the **facts**. It places every file, reads imports, detects outside services,
  and writes `<repo>/.atlas/atlas.html` (the page) and `index.json` (file → group), plus `diffs.json` (per-commit diffs, loaded on demand).
- `skills/atlas/viewer.html` is the page: ELK.js layout, hand-drawn bundled edges, drag to rearrange.

```
node skills/atlas/build.mjs <repo>/.atlas/model.json --summary
```

See `skills/atlas/SKILL.md` for the model schema, and `skills/atlas/examples/shelf.json` for a full example.
