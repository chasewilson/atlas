// File boxes are named by the least that tells them apart: long Maven paths shrink to the class name.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const build = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "skills", "atlas", "build.mjs");

function names(tree, children) {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), "atlas-names-"));
  for (const [f, text] of Object.entries(tree)) {
    fs.mkdirSync(path.dirname(path.join(repo, f)), { recursive: true });
    fs.writeFileSync(path.join(repo, f), text);
  }
  fs.mkdirSync(path.join(repo, ".atlas"));
  fs.writeFileSync(path.join(repo, ".atlas", "model.json"), JSON.stringify({ name: "n", root: { id: "w", kind: "world", name: "n", children } }));
  const r = spawnSync(process.execPath, [build, path.join(repo, ".atlas", "model.json"), "--no-history", "--no-source", "--out", path.join(repo, "out.html")], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  const data = JSON.parse(fs.readFileSync(path.join(repo, "out.html"), "utf8").match(/const DATA=(.*?)<\/script>/s)[1].trim().replace(/;$/, ""));
  fs.rmSync(repo, { recursive: true, force: true });
  return Object.fromEntries(data.nodes.filter((n) => n.kind === "file").map((n) => [n.path, n.name]));
}

const J = (pkg, cls) => `package ${pkg};\npublic class ${cls} {}\n`;
const W = "OrderService-webapp/src/main/java/com/acme/orders/web";
const P = "OrderService-presentation/src/main/java/com/acme/orders";
const maven = names({
  [`${W}/OrderServiceSpringConfig.java`]: J("com.acme.orders.web", "OrderServiceSpringConfig"),
  [`${W}/ErrorMapper.java`]: J("com.acme.orders.web", "ErrorMapper"),
  [`${P}/rest/ProductResource.java`]: J("com.acme.orders.rest", "ProductResource"),
  [`${P}/rest/ErrorMapper.java`]: J("com.acme.orders.rest", "ErrorMapper"),
  [`${P}/web/Startup.java`]: J("com.acme.orders.web", "Startup"),
  [`OrderService-core/src/main/java/com/acme/orders/web/Startup.java`]: J("com.acme.orders.web", "Startup"),
}, [{ id: "wiring", name: "App wiring", paths: ["**"] }]);

test("Maven classes are named by class name alone when unique", () => {
  assert.equal(maven[`${W}/OrderServiceSpringConfig.java`], "OrderServiceSpringConfig");
  assert.equal(maven[`${P}/rest/ProductResource.java`], "ProductResource");
});

test("clashing classes get the nearest differing folder", () => {
  assert.equal(maven[`${W}/ErrorMapper.java`], "web/ErrorMapper");
  assert.equal(maven[`${P}/rest/ErrorMapper.java`], "rest/ErrorMapper");
});

test("same package in two modules: the module, minus the shared prefix, with the middle skipped", () => {
  assert.equal(maven[`${P}/web/Startup.java`], "presentation/…/Startup");
  assert.equal(maven[`OrderService-core/src/main/java/com/acme/orders/web/Startup.java`], "core/…/Startup");
});

test("generic file names keep their folder (and route params)", () => {
  const n = names({
    "app/page.tsx": "export default function P() {}",
    "app/books/page.tsx": "export default function P() {}",
    "app/books/[id]/page.tsx": "export default function P() {}",
    "app/api/loans/route.ts": "export async function GET() {}",
    "lib/loans.ts": "export const x = 1;",
  }, [{ id: "web", name: "Web", paths: ["app/**", "lib/**"] }]);
  assert.equal(n["app/page.tsx"], "app/page");
  assert.equal(n["app/books/page.tsx"], "books/page");
  assert.equal(n["app/books/[id]/page.tsx"], "books/[id]/page");
  assert.equal(n["app/api/loans/route.ts"], "loans/route");
  assert.equal(n["lib/loans.ts"], "loans");
});

test("every name in a group is unique", () => {
  const n = names({
    "a/x/util.ts": "export const a = 1;",
    "b/x/util.ts": "export const b = 1;",
    "a/y/util.ts": "export const c = 1;",
  }, [{ id: "g", name: "G", paths: ["**"] }]);
  assert.equal(new Set(Object.values(n)).size, 3, JSON.stringify(n));
});
