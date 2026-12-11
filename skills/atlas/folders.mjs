// These functions are also embedded in the standalone viewer. They use only their arguments.
export function folderView(data) {
  const folders = new Map(), packages = new Map(), pathOwners = new Map();
  const dirname = path => path.slice(0, Math.max(0, path.lastIndexOf("/")));
  const basename = path => path.slice(path.lastIndexOf("/") + 1);
  function directory(path) {
    if (!folders.has(path)) {
      const node = { id: "dir:" + path, name: basename(path), path, kind: "folder", contents: [] };
      folders.set(path, node);
      if (path) directory(dirname(path)).contents.push(node);
    }
    return folders.get(path);
  }

  const files = new Set();
  const root = directory("");
  root.name = data.name;
  for (const n of data.nodes) {
    if (n.kind === "package") packages.set(n.id, { ...n, contents: [] });
  }
  for (const n of data.nodes) {
    if (n.kind !== "file" && n.kind !== "table") continue;
    if (n.kind === "file") files.add(n.id);
    const dir = directory(dirname(n.path));
    const pkg = n.kind === "file" && packages.get(n.packageId || n.parent);
    if (pkg && !pkg.contents.length) dir.contents.push(pkg);
    (pkg || dir).contents.push({ ...n, name: n.kind === "file" ? basename(n.path) : n.name });
  }

  // Keep the nearest surviving parent selectable for historical files absent at HEAD.
  const historyDirs = new Set();
  for (const events of [data.history?.commits || [], data.history?.turns || []]) for (const event of events) {
    for (const file of event.files) {
      if (files.has(file.n)) continue;
      let dir = dirname(file.p);
      while (dir && !folders.has(dir)) dir = dirname(dir);
      if (dir) historyDirs.add(dir);
    }
  }

  const nodes = [];
  const rank = item => item.kind === "file" || item.kind === "table" ? 1 : 0;
  const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;
  function visit(entry, parent, depth) {
    let n = entry;
    if (n.kind === "folder" && n !== root) {
      // Show a run of single folders in one header, e.g. "src/features/catalog".
      // Keep the repository's top level and avoid combining paths into overlong labels.
      const start = entry.path.length - entry.name.length;
      while (depth > 1 && !historyDirs.has(n.path) && n.contents.length === 1 &&
             n.contents[0].kind === "folder" && n.contents[0].path.length - start <= 32) n = n.contents[0];
      const name = n.path.slice(start);
      // A pure Go package directory doubles as its package box. Its edges, imports and ID survive.
      const pkg = n.contents.length === 1 && n.contents[0].kind === "package" && n.contents[0];
      n = pkg ? { ...pkg, path: n.path, name, summary: "Go package " + pkg.name } : { ...n, name, paths: [n.path + "/"] };
    }
    const { contents, ...node } = n;
    Object.assign(node, { parent, depth });
    nodes.push(node);
    if (n.path && (n.kind === "folder" || n.kind === "package")) pathOwners.set(n.path, n.id);
    if (contents) {
      node.files = 0; node.lines = 0;
      contents.sort((a, b) => rank(a) - rank(b) || compare(a.name, b.name) || compare(a.id, b.id));
      for (const child of contents) {
        const c = visit(child, node.id, depth + 1);
        node.files += c.files || 0;
        node.lines += c.lines || 0;
      }
    }
    return node;
  }
  visit(root, null, 0);
  // Current files retain their IDs. Roll deleted files up to the nearest surviving folder.
  function historyNode(file) {
    if (files.has(file.n)) return file.n;
    for (let dir = dirname(file.p); dir; dir = dirname(dir)) if (pathOwners.has(dir)) return pathOwners.get(dir);
    return null;
  }
  // Directory IDs are view-local. Only nodes present in both maps can carry an architecture edge.
  const shared = new Set(nodes.filter(n => n.kind !== "folder").map(n => n.id));
  const edges = data.edges.filter(e => shared.has(e.s) && shared.has(e.t));
  return { ...data, root: root.id, open: [], nodes, edges, historyNode };
}

// Pack visible siblings in reading order, independent of edge weights. Closed subtrees cost one box.
export function folderLayout(root, children, size, aspect) {
  const gap = 14, padding = 18;
  function arrange(id) {
    const kids = children(id);
    if (!kids.length) {
      const [width, height] = size(id);
      return { id, width, height };
    }
    const boxes = kids.map(arrange);
    const area = boxes.reduce((sum, b) => sum + (b.width + gap) * (b.height + gap), 0);
    const target = boxes.reduce((width, b) => Math.max(width, b.width), Math.ceil(Math.sqrt(area * aspect)));
    let x = 0, y = id === root ? 20 : 50, rowHeight = 0, width = 0;
    for (const box of boxes) {
      if (x && x + box.width > target) { y += rowHeight + gap; x = 0; rowHeight = 0; }
      box.x = padding + x; box.y = y;
      x += box.width + gap; rowHeight = Math.max(rowHeight, box.height);
      width = Math.max(width, box.x + box.width + padding);
    }
    return { id, children: boxes, width, height: y + rowHeight + padding };
  }
  return arrange(root);
}
