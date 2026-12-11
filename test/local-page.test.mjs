import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const build = fileURLToPath(new URL("../skills/atlas/build.mjs", import.meta.url));

test("local viewer runs offline, including for a new repository with no commits", (t) => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), "atlas-local-"));
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  execFileSync("git", ["init", "-q", repo]);
  const dir = path.join(repo, ".atlas");
  fs.mkdirSync(dir);
  const modelPath = path.join(dir, "model.json");
  const model = { name: "Library", root: { id: "app", name: "Library", paths: ["**"] } };
  fs.writeFileSync(modelPath, JSON.stringify(model));
  fs.writeFileSync(path.join(repo, "library.js"), "export const available = true;\n");
  fs.writeFileSync(path.join(dir, "diffs.json"), "{}");
  fs.writeFileSync(path.join(dir, "source.json"), "{}");
  execFileSync(process.execPath, [build, modelPath, "--local"]);
  const html = fs.readFileSync(path.join(dir, "atlas.html"), "utf8");
  assert.doesNotMatch(html, /(?:src|href)="https?:\/\//);
  assert.match(html, /<script src="elk.js">/);
  assert.ok(fs.statSync(path.join(dir, "elk.js")).size > 0);
  assert.ok(!fs.existsSync(path.join(dir, "source.json")));
  assert.ok(!fs.existsSync(path.join(dir, "diffs.json")));
  const data = JSON.parse(html.match(/const DATA=(.*?)<\/script>/s)[1]);
  assert.deepEqual(data.history.commits, []);
  assert.equal(data.nodes.find(n => n.kind === "file").path, "library.js");
});

test("a local build maps its checkout and ordinary files", t => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "atlas-local-root-"));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  const repo = path.join(temp, "app");
  const dir = path.join(repo, ".atlas");
  fs.mkdirSync(dir, { recursive: true });
  const neighbor = path.join(temp, "neighbor");
  fs.mkdirSync(neighbor);
  fs.writeFileSync(path.join(neighbor, "neighbor.js"), "export const neighbor = true;");
  fs.writeFileSync(path.join(repo, "app.js"), "export const app = true;");
  fs.symlinkSync(path.join(neighbor, "neighbor.js"), path.join(repo, "link.js"));
  const file = path.join(dir, "model.json");
  fs.writeFileSync(file, JSON.stringify({
    name: "Library", repo: neighbor, root: { id: "app", name: "Library", paths: ["**"] },
  }));
  execFileSync(process.execPath, [build, file, "--local", "--no-history"]);
  const index = JSON.parse(fs.readFileSync(path.join(dir, "index.json")));
  assert.deepEqual(index, { "app.js": "app" });
});
