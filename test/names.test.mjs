// File boxes keep short group-relative names as before; long Maven paths shrink to the class name.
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
  assert.equal(n["app/books/page.tsx"], "app/books/page");
  assert.equal(n["app/books/[id]/page.tsx"], "app/books/[id]/page");
  assert.equal(n["app/api/loans/route.ts"], "app/api/loans/route");
  assert.equal(n["lib/loans.ts"], "lib/loans");
});

test("short paths keep their folders, as before; long non-JVM paths keep folder + name", () => {
  const n = names({
    "lib/notify/send.ts": "export const s = 1;",
    "emails/due-tomorrow.tsx": "export const e = 1;",
    "src/features/billing/components/invoice/InvoiceTable.tsx": "export const t = 1;",
    "src/features/billing/components/invoice/[id]/page.tsx": "export const p = 1;",
  }, [{ id: "g", name: "G", paths: ["**"] }]);
  assert.equal(n["lib/notify/send.ts"], "lib/notify/send");
  assert.equal(n["emails/due-tomorrow.tsx"], "emails/due-tomorrow");
  assert.equal(n["src/features/billing/components/invoice/InvoiceTable.tsx"], "invoice/InvoiceTable");
  assert.equal(n["src/features/billing/components/invoice/[id]/page.tsx"], "invoice/[id]/page");
});

test("a group in one folder shows bare names; a lone generic name keeps its folder", () => {
  const n = names({
    "src/components/Button.tsx": "export const b = 1;",
    "src/components/Nav.tsx": "export const n = 1;",
    "src/db/index.ts": "export const d = 1;",
  }, [{ id: "c", name: "C", paths: ["src/components/**"] }, { id: "d", name: "D", paths: ["src/db/**"] }]);
  assert.equal(n["src/components/Button.tsx"], "Button");
  assert.equal(n["src/db/index.ts"], "db/index");
});

test("every name in a group is unique", () => {
  const n = names({
    "a/x/util.ts": "export const a = 1;",
    "b/x/util.ts": "export const b = 1;",
    "a/y/util.ts": "export const c = 1;",
  }, [{ id: "g", name: "G", paths: ["**"] }]);
  assert.equal(new Set(Object.values(n)).size, 3, JSON.stringify(n));
});

test("JVM files in one group share one style: all class names once any name shrinks", () => {
  const n = names({
    "src/main/java/com/x/Controllers/ProblemController.java": J("com.x.Controllers", "ProblemController"),
    "src/main/java/com/x/Controllers/UserController.java": J("com.x.Controllers", "UserController"),
    "src/main/java/com/x/Controllers/UserProblemController.java": J("com.x.Controllers", "UserProblemController"),
    "src/main/java/com/x/Configurations/RestConfig.java": J("com.x.Configurations", "RestConfig"),
  }, [{ id: "api", name: "API", paths: ["**"] }]);
  assert.deepEqual(Object.values(n).sort(), ["ProblemController", "RestConfig", "UserController", "UserProblemController"]);
});
