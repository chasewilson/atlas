import { test } from "node:test";
import assert from "node:assert/strict";
import { folderLayout, folderView } from "../skills/atlas/folders.mjs";

const file = (path, lines) => ({ id: "f:" + path, name: "from model", kind: "file", path, files: 1, lines, parent: "code" });
const paths = ["z.js", "app/lib/io/read.js", "app/notes.md", "app/lib/io/write.js", "schema/db.js"];
const records = paths.map((p, i) => file(p, i + 1));
const table = { id: "t:books", name: "books", kind: "table", path: "schema/db.js", columns: [] };
const edge = { s: records[1].id, t: records[3].id, w: 1, l: ["uses"] };
const data = {
  root: "world", name: "Sample", open: ["code"],
  nodes: [...records, table, { id: "world", kind: "world" }, { id: "code", kind: "group" }],
  edges: [edge, { s: "code", t: records[0].id, w: 1, l: [] }],
};

test("folders contain mapped files and tables in deterministic path order", () => {
  const view = folderView(data);
  const find = id => view.nodes.find(n => n.id === id);
  const children = id => view.nodes.filter(n => n.parent === id);
  assert.deepEqual(children(view.root).map(n => n.name), ["app", "schema", "z.js"]);
  assert.deepEqual(children("dir:app").map(n => n.name), ["lib/io", "notes.md"]);
  const io = find("dir:app/lib/io");
  assert.deepEqual(children(io.id).map(n => n.name), ["read.js", "write.js"]);
  assert.equal(io.files, 2);
  assert.equal(io.lines, 6);
  assert.equal(find(view.root).files, 5);
  assert.equal(find(view.root).lines, 15);
  assert.equal(find(table.id).parent, "dir:schema");
  assert.equal(find(records[0].id).depth, 1);
  assert.deepEqual(view.edges, [edge]);
  assert.deepEqual(folderView({ ...data, nodes: [...data.nodes].reverse() }).nodes, view.nodes);
  assert.equal(records[0].parent, "code");
  assert.equal(folderView({ root: "empty", name: "Empty", nodes: [], edges: [] }).nodes.length, 1);
});

test("changes follow current files or the closest surviving historical folder", () => {
  const removed = { n: "code", p: "app/lib/old/removed.js" };
  const lost = { n: "code", p: "gone/file.js" };
  const view = folderView({ ...data, history: { commits: [{ files: [removed, lost] }] } });
  assert.equal(view.historyNode({ n: records[1].id, p: paths[1] }), records[1].id);
  assert.equal(view.historyNode(removed), "dir:app/lib");
  assert.equal(view.historyNode(lost), null);
  assert.ok(view.nodes.some(n => n.id === view.historyNode(removed)));
});

test("folder packing lays out only open children in alphabetical reading order", () => {
  const view = folderView(data);
  const open = new Set([view.root, "dir:app"]);
  function children(id) { return open.has(id) ? view.nodes.filter(n => n.parent === id).map(n => n.id) : []; }
  const graph = folderLayout(view.root, children, () => [130, 52], 1.6);
  const assertBoxes = box => {
    const kids = box.children || [];
    assert.deepEqual(kids.map(n => n.id), children(box.id));
    for (let i = 0; i < kids.length; i++) {
      const current = kids[i];
      assert.ok(current.x >= 0 && current.y >= 0 && current.x + current.width <= box.width && current.y + current.height <= box.height);
      for (const earlier of kids.slice(0, i)) {
        assert.ok(current.y >= earlier.y + earlier.height || current.y === earlier.y && current.x >= earlier.x + earlier.width);
      }
      assertBoxes(current);
    }
  };
  assertBoxes(graph);
  assert.equal(graph.children[0].children.length, 2);
});
