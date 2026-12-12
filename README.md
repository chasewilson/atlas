# Atlas

**See a codebase as boxes you open in place, and see what changed.**

Atlas works with Claude Code and Codex. In Claude Code, run `/atlas` in a repo. In Codex, ask Atlas to map the current repository. The agent reads the code and groups it by what it *does*,
then a builder adds the facts (real imports, database tables, outside services, git history). The result is a
single interactive page: the app as one box, which opens into frontend / backend / database, then meaningful
groups, then files.

![Opening the app, then the server, then one group](docs/drill.gif)

## What you can do

**Drill down.** Double-click a box to open it in place. Arrows attach to the deepest open box, and arrows
leaving an open box merge at a gateway dot on its border, labelled with how they talk (HTTPS, SQL, actions).
Hover for one line about any box. Drag boxes wherever you like; Atlas remembers where you put them.

**Browse by folder.** Choose **Folders** in the map view selector to explore mapped files in repository
path order. **Architecture** shows the model's boxes, actors and services.

- Double-click a folder to open it. A directory containing only one Go package opens directly to its files.
  Select a box and hover over a connected box to read the relationship labels. Both views support the timeline and file diffs.
- Set `"view": "folders"` in `.atlas/model.json` and rebuild to start new readers in Folders.
  The browser remembers the reader's choice for each map. To link directly to a view, use `?view=folders` or `?view=architecture`.

**See the database.** The datastore holds the real tables: columns, primary and foreign keys, and arrows from
the code that uses each table. Reads Drizzle, JPA `@Entity`, SQL `CREATE TABLE` and Prisma.

![Database box with tables and foreign keys](docs/tables.png)

**See what changed.** A timeline of recent commits runs along the bottom. Pick a commit, or drag across several,
and the boxes that changed light up with `+added −removed` counts, brighter for bigger changes. New arrows show
in green, removed ones dashed. "Open changes" opens just the boxes needed to show the changed files.

![Picking a commit, opening the changes, reading a diff](docs/history.gif)

![A range of five commits, one level open](docs/range.png)

**See what Claude did.** With the plugin installed, every Claude turn that changes code becomes a mark on a
second, purple row above the commits, labelled with what you asked. Pick one (or drag across several) to see what
Claude touched, including work that isn't committed yet, edits made from the shell, and new arrows. The page
rebuilds itself after each turn. Your prompts stay inside `.git/atlas/`, so they're never committed or pushed.

**Read the diff when you want it.** Diffs stay hidden until you ask. Double-click a changed file to see its diff,
then open it in VS Code at the changed line, copy the `git` command, or ask Claude about it.

![Diff card for one file](docs/diff.png)

**Ask Claude.** Right-click any box: *Explain this*, *How does it connect?*, *What's risky here?*, or your own
question. On changed boxes: *Explain this change*. Claude reads the code under the box you ask about, within limits: about 60 KB per
question (whole files for the most connected, outlines for the rest), with secret-looking values masked. Anyone you
share the page with can read that code too. Build with `--no-source` to leave it out. Asking inside the page works when it's published as a
Claude artifact (`/atlas` does this for you); anywhere else, "Copy for Claude Code" gives you a prompt to paste.

## Install for Codex

With Node.js, Git and a local checkout of this fork, run these commands from the Atlas checkout:

```sh
codex plugin marketplace add "$PWD"
codex plugin add atlas@atlas-local
```

Open a **fresh local Codex thread in the repository to map** and enter `$atlas:atlas map this repository`.
For automatic turn recording, review the two Atlas hooks in `/hooks` in the CLI or **Settings → Hooks**
in the desktop app. The skill creates or refreshes `.atlas/model.json`, builds the map and gives you a
loopback viewer URL. The viewer supports drill-down, Git history and on-demand diffs offline.

To refresh an existing map or start its viewer yourself, use the same local checkout:

```sh
node ~/repos/atlas/skills/atlas/codex/atlas.mjs build /path/to/repository --summary
node ~/repos/atlas/skills/atlas/codex/atlas.mjs serve /path/to/repository --open
```

The server prints its loopback URL, opens your browser and runs until Ctrl-C. Set `--port 8123` on the serve command to reuse
an origin and its saved box positions across restarts. A map's generated files and model live under
`.atlas/`, ignored by its own local `.gitignore`. Existing tracked files keep their tracking.
Source export is off by default. To include it locally, set `"source": true` in the model.

Codex records changes visible between prompt submission and turn completion. It compares working-tree
snapshots to capture new, edited or deleted files and omit pre-existing edits that stayed the same.
A branch switch refreshes the map and its Git history. When two sessions edit the same checkout at
the same time, their snapshot ranges can overlap. Linked worktrees keep independent maps and logs.
Each changed turn stores two Git trees under `refs/atlas/turns/` and a short prompt in the worktree's
Git metadata. The map embeds the turn labels and its companion JSON can contain diffs and source.
Keep these files local, including when copying or backing up the repository or using a mirror push.

## Install for Claude Code

```
/plugin marketplace add papapitufo/atlas
/plugin install atlas@atlas
```

Then run `/atlas` in any repo (JS/TS, Java/Kotlin, Go, Python, C/C++, Salesforce Apex and LWC). Run it again later to refresh the map and history.

Installing the plugin also turns on the Claude row. Start a new session afterwards, because hooks load when a
session starts. From then on, each turn that changes code in a repo with an atlas (`.atlas/model.json`) is
recorded, and the local `atlas.html` rebuilds itself. Repos without an atlas are ignored. To update the
published copy, run `/atlas` again.

**From a local clone.** Point Claude Code at the folder instead:

```
git clone https://github.com/papapitufo/atlas ~/atlas
/plugin marketplace add ~/atlas
/plugin install atlas@atlas
```

**Skill only, without the plugin.** You can link `skills/atlas` into `~/.claude/skills/atlas` instead. You get
`/atlas` but no hooks, so add them yourself with `/hooks`, or in `~/.claude/settings.json`:

```json
"hooks": {
  "UserPromptSubmit": [{ "hooks": [{ "type": "command", "command": "node ~/atlas/skills/atlas/turn-hook.mjs start" }] }],
  "Stop":             [{ "hooks": [{ "type": "command", "command": "node ~/atlas/skills/atlas/turn-hook.mjs stop" }] }]
}
```

Don't install both the plugin and the linked skill, or `/atlas` will show up twice.

**What gets stored.** Snapshots are git trees under `refs/atlas/turns/`, and the log is `.git/atlas/turns.jsonl`.
Neither is pushed, and your branch, staged files and stash are never touched. To clear them:
`rm -r .git/atlas && git for-each-ref --format='%(refname)' refs/atlas | xargs -n1 git update-ref -d`.

## How it works

- Claude writes `<repo>/.atlas/model.json`: the **meaning**. Boxes, 1–3 word names, ≤10-word summaries,
  which files each group owns (globs), outside services, people, and links code can't show.
- `skills/atlas/build.mjs` adds the **facts**. It places every file, reads imports, finds tables and
  outside services, reads the last 100 commits, and writes `atlas.html` (the page), `index.json`
  (file → box), `diffs.json` (loaded only when you open a diff) and `source.json` (the code *Ask Claude* reads).
- `skills/atlas/viewer.html` is the page: ELK.js layout, hand-drawn bundled arrows, no framework.

```
node skills/atlas/build.mjs <repo>/.atlas/model.json --summary    # also: --commits N, --since DATE, --no-history, --no-source
```

See `skills/atlas/SKILL.md` for the model schema, and `skills/atlas/examples/shelf.json` for a full example.

## Try it on the demo

The pictures above are of **Shelf**, a small made-up app (neighbours lending books) with a few weeks of history:

```
node demo/make-shelf.mjs /tmp/shelf
node skills/atlas/build.mjs /tmp/shelf/.atlas/model.json
npx serve /tmp/shelf/.atlas        # then open the atlas.html it lists
```

You can also open `atlas.html` straight from disk; everything works except diffs, which browsers won't load
from a local file.

## Updating

Inside Claude Code, open `/plugin` and update Atlas there. From a terminal:

```
claude plugin marketplace update atlas
claude plugin update atlas@atlas
```

Then start a new session. See [CHANGELOG.md](CHANGELOG.md) for what changed.

## Releasing

1. Raise `version` in `.claude-plugin/plugin.json`. Without this, people who already installed Atlas won't get the changes.
2. Add an entry to `CHANGELOG.md`.
3. Commit, then tag and push: `git tag v0.3.0 && git push origin main v0.3.0`.

## License

MIT. See [LICENSE](LICENSE).
