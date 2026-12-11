import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const build = fileURLToPath(new URL("../skills/atlas/build.mjs", import.meta.url));
const chrome = process.env.CHROME_BIN || ["chromium", "google-chrome", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"]
  .find(cmd => spawnSync(cmd, ["--version"]).status === 0);

// Run inside the generated viewer after its first layout. The delivery box sits across the API → Storage arrow.
async function inspect() {
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const box = id => document.querySelector(`.n[data-id="${id}"]`);
  const stage = document.getElementById("stage");
  const point = id => {
    const rect = box(id).getBoundingClientRect();
    return { clientX: rect.left + 12, clientY: rect.top + 16 };
  };
  function snapshot() {
    const chips = [...document.querySelectorAll(".lb")];
    const names = [...document.querySelectorAll(".n b, .n .th")];
    const overlaps = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    const collisions = chips.flatMap((chip, i) => [...names, ...chips.slice(0, i)]
      .filter(el => overlaps(chip.getBoundingClientRect(), el.getBoundingClientRect()))
      .map(el => [chip.textContent, el.textContent]));
    return { labels: chips.map(chip => chip.textContent), collisions, edges: document.querySelectorAll(".e[marker-end],.e[marker-start]").length };
  }
  while (!box("api")?.style.left || document.querySelector(".n.new")) await wait(20);
  const idle = snapshot();
  stage.dispatchEvent(new PointerEvent("pointerup", point("api")));
  const selected = snapshot();
  stage.dispatchEvent(new PointerEvent("pointermove", point("storage")));
  await wait(400);
  const detail = [...document.querySelectorAll("#tip.on p")].map(row => row.textContent);
  dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
  const result = document.createElement("output");
  result.id = "observations";
  result.textContent = JSON.stringify({ idle, selected, detail, cleared: snapshot() });
  document.body.append(result);
}

test("import details stay inspectable when edge labels would cover box names", { skip: !chrome && "Set CHROME_BIN to run the browser test" }, t => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "atlas-labels-"));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  const dir = path.join(temp, ".atlas");
  fs.mkdirSync(dir);
  const model = {
    name: "Parcel", open: ["delivery"],
    root: { id: "root", name: "Parcel", kind: "world", children: [
      { id: "api", name: "API" }, { id: "delivery", name: "Delivery", children: [{ id: "clock", name: "Clock" }] },
      { id: "storage", name: "Storage" }, { id: "workers", name: "Workers" }, { id: "gateway", name: "Gateway" },
    ] },
    links: [
      { from: "api", to: "storage", label: "module import" }, { from: "api", to: "storage", label: "test import" },
      { from: "storage", to: "api", label: "imports" },
      { from: "api", to: "workers", label: "import" }, { from: "api", to: "workers", label: "imports" },
      { from: "workers", to: "gateway", label: "import" }, { from: "workers", to: "gateway", label: "module import" },
      { from: "workers", to: "gateway", label: "HTTPS" },
    ],
  };
  fs.writeFileSync(path.join(dir, "model.json"), JSON.stringify(model));
  execFileSync(process.execPath, [build, path.join(dir, "model.json"), "--local", "--no-history"]);
  const page = path.join(dir, "atlas.html");
  const placed = { api: { x: 18, y: 40 }, delivery: { x: 378, y: 52 }, storage: { x: 760, y: 40 },
    workers: { x: 18, y: 300 }, gateway: { x: 760, y: 300 } };
  const html = fs.readFileSync(page, "utf8")
    .replace("<head>", () => `<head><script>localStorage.setItem("atlas:Parcel:placed", '${JSON.stringify(placed)}')</script>`)
    .replace("</body>", () => `<script>(${inspect})()</script></body>`);
  fs.writeFileSync(page, html);
  const dom = execFileSync(chrome, ["--headless", "--no-first-run", "--disable-background-networking", "--force-prefers-reduced-motion",
    "--window-size=1600,1000", `--user-data-dir=${path.join(temp, "profile")}`, "--virtual-time-budget=5000", "--dump-dom", pathToFileURL(page).href],
  { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 30000 });
  const result = dom.match(/<output id="observations">(.*?)<\/output>/s);
  assert.ok(result, "the viewer rendered and handled the interaction");
  const { idle, selected, detail, cleared } = JSON.parse(result[1]);
  assert.deepEqual(idle, { labels: ["HTTPS"], collisions: [], edges: 3 });
  assert.deepEqual(selected, { labels: ["import · imports", "HTTPS"], collisions: [], edges: 3 });
  assert.deepEqual(detail, ["API → Storage · module import · test import", "Storage → API · imports"]);
  assert.deepEqual(cleared, idle);
});
