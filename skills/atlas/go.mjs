// Read Go headers and module metadata without running project code, resolving downloads, or selecting a build platform.
import fs from "node:fs";
import path from "node:path";
const { dirname, join } = path.posix;

function unquote(s) {
  if (s.startsWith("`")) return s.slice(1, -1).replace(/\r/g, "");
  if (!s.startsWith('"')) return s;
  return s.slice(1, -1).replace(/\\(?:x([\da-fA-F]{2})|u([\da-fA-F]{4})|U([\da-fA-F]{8})|([0-7]{3})|(.))/g,
    (_, x, u, U, oct, literal) => {
      if (literal) return ({ a: "\x07", b: "\b", f: "\f", n: "\n", r: "\r", t: "\t", v: "\v", "\\": "\\", '"': '"' })[literal] ?? "\0";
      const code = parseInt(x || u || U || oct, oct ? 8 : 16);
      return code <= 0x10ffff && !(oct && code > 255) ? String.fromCodePoint(code) : "\0";
    });
}

// Only the package clause and leading import declarations can introduce Go imports.
// Stop at the first other declaration. Comments, quoted paths and raw strings are single tokens.
function header(text) {
  const tokens = /\s+|\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|("(?:\\.|[^"\\\n])*"|`[^`]*`|[\p{L}_][\p{L}\p{Nd}_]*|.)/guy;
  function next() {
    let m;
    while ((m = tokens.exec(text))) if (m[1]) return m[1];
    return null;
  }
  if (next() !== "package") return null;
  const name = next();
  if (!name || !/^[\p{L}_][\p{L}\p{Nd}_]*$/u.test(name)) return null;
  const imports = new Set();
  let t = next();
  while (t === ";" || t === "import") {
    if (t === ";") { t = next(); continue; }
    t = next();
    const group = t === "(";
    if (group) t = next();
    while (t && (!group || t !== ")")) {
      if (group && t === ";") { t = next(); continue; }
      if (/^[\p{L}_.]/u.test(t)) t = next(); // named, blank, or dot import
      if (!t || !/^["`]/.test(t)) return { name, imports };
      imports.add(unquote(t));
      t = next();
      if (!group) break;
    }
    if (group && t === ")") t = next();
  }
  return { name, imports };
}

function manifest(repo, file, text) {
  const dir = dirname(file), requires = new Map(), replaces = new Map(), uses = [];
  let module, group;
  // Resolve only against directories present in our file index. An absolute path or "../"
  // replacement can point outside the checkout; it never becomes a filesystem read.
  const rel = p => path.relative(repo, path.resolve(repo, dir, p)).split(path.sep).join("/") || ".";
  for (const line of text.split(/\r?\n/)) {
    const words = (line.match(/"(?:\\.|[^"\\])*"|`[^`]*`|\/\/.*|[()]|[^\s()]+/g) || []);
    if (words.at(-1)?.startsWith("//")) words.pop();
    if (!words.length) continue;
    if (words[0] === ")") { group = null; continue; }
    const directive = group || words.shift();
    if (words[0] === "(") { group = directive; continue; }
    const [a, b, c, d] = words.map(unquote);
    if (!a) continue;
    if (directive === "module") module = a;
    if (directive === "use") uses.push(rel(a));
    if (directive === "require" && b) requires.set(a, b);
    if (directive === "replace") {
      const version = b === "=>" ? "" : b, target = b === "=>" ? c : d;
      if (!target || (version && c !== "=>")) continue;
      const local = /^(?:\.{1,2})(?:\/|$)/.test(target) || path.isAbsolute(target);
      if (!replaces.has(a)) replaces.set(a, new Map());
      replaces.get(a).set(version, local ? rel(target) : null);
    }
  }
  return { dir, module, requires, replaces, uses };
}

// Go module versions are canonical semantic versions, including pseudo-versions.
function compareVersion(a, b) {
  const parts = v => v.slice(1).split("+")[0].match(/^(\d+)\.(\d+)\.(\d+)(?:-(.*))?$/);
  const x = parts(a), y = parts(b);
  if (!x || !y) return a.localeCompare(b);
  for (let i = 1; i <= 3; i++) if (+x[i] !== +y[i]) return +x[i] - +y[i];
  if (!x[4] || !y[4]) return Number(!x[4]) - Number(!y[4]);
  const xs = x[4].split("."), ys = y[4].split(".");
  for (let i = 0; i < Math.min(xs.length, ys.length); i++) {
    if (xs[i] === ys[i]) continue;
    const nx = /^\d+$/.test(xs[i]), ny = /^\d+$/.test(ys[i]);
    if (nx && ny) return xs[i].length - ys[i].length || (xs[i] < ys[i] ? -1 : 1);
    if (nx !== ny) return nx ? -1 : 1;
    return xs[i] < ys[i] ? -1 : 1;
  }
  return xs.length - ys.length;
}

function bindings(members, work, modules) {
  const roots = new Map(), versions = new Map(), replacedDirs = new Set(), rulesByName = new Map();
  const addRequires = m => {
    for (const [name, v] of m.requires) if (!versions.has(name) || compareVersion(v, versions.get(name)) > 0) versions.set(name, v);
  };
  for (const m of members) {
    roots.set(m.module, m.dir); addRequires(m);
    for (const name of m.replaces.keys()) {
      if (!rulesByName.has(name)) rulesByName.set(name, []);
      rulesByName.get(name).push(m);
    }
  }
  const mainModules = new Set(roots.keys()), releases = new Set();
  const lookup = (manifest, name, version) => {
    const rules = manifest?.replaces.get(name);
    return rules?.has(version) ? rules.get(version) : rules?.get("");
  };
  // Only main modules and the workspace control replacements. A dependency's own
  // requirements provide additional version evidence, but its replaces are ignored.
  let added;
  do {
    added = false;
    for (const [name, version] of versions) {
      if (mainModules.has(name)) continue;
      let target = lookup(work, name, version);
      releases.delete(name);
      if (target === undefined) {
        const choices = new Set((rulesByName.get(name) || []).map(m => lookup(m, name, version)).filter(v => v !== undefined));
        if (!choices.size) releases.add(name);
        target = choices.size === 1 ? choices.values().next().value : null;
      }
      roots.set(name, target);
      if (modules.has(target) && !replacedDirs.has(target)) {
        replacedDirs.add(target);
        addRequires(modules.get(target));
        added = true;
      }
    }
  } while (added);
  return { roots, releases, resolutions: new Map() };
}

function ancestor(dir, map) {
  while (!map.has(dir) && dir !== ".") dir = dirname(dir);
  return map.get(dir);
}
function commonOwner(ids, nodes) {
  let a = nodes.get(ids[0]);
  for (const id of ids.slice(1)) {
    let b = nodes.get(id);
    while (b.depth > a.depth) b = nodes.get(b.parent);
    while (a.depth > b.depth) a = nodes.get(a.parent);
    while (a !== b) { a = nodes.get(a.parent); b = nodes.get(b.parent); }
  }
  return a;
}

export function analyzeGo(repo, src, owner, nodes, manifestFiles) {
  const packages = new Map(), byFile = new Map(), byDir = new Map(), parents = new Map(), external = new Map();
  const edges = [];
  for (const [file, group] of owner) {
    if (!file.endsWith(".go") || path.posix.basename(file).startsWith("_")) continue;
    const h = header(src.get(file));
    if (!h) continue;
    const dir = dirname(file), id = `go:${dir}#${h.name}`;
    if (!packages.has(id)) packages.set(id, { id, dir, name: h.name, groups: new Set(), files: [], imports: new Map() });
    const pkg = packages.get(id);
    pkg.groups.add(group); pkg.files.push(file); byFile.set(file, id);
    const test = file.endsWith("_test.go");
    if (!test && h.name !== "main") {
      // A test-only package or command cannot be imported. Multiple distinct build-tag
      // packages in one directory have an ambiguous target in an all-platform scan.
      if (!byDir.has(dir)) byDir.set(dir, pkg);
      else if (byDir.get(dir) !== pkg) byDir.set(dir, null);
    }
    for (const spec of h.imports) {
      if (!pkg.imports.has(spec)) pkg.imports.set(spec, []);
      pkg.imports.get(spec).push(file);
    }
  }
  if (!packages.size) return { byFile, parents, external, edges };
  const modules = new Map(), works = new Map(), contexts = new Map();
  for (const file of manifestFiles) {
    const m = manifest(repo, file, fs.readFileSync(path.join(repo, file), "utf8"));
    (file.endsWith("go.mod") ? modules : works).set(m.dir, m);
  }
  const declaredRoots = new Map();
  for (const m of modules.values()) if (m.module) {
    if (!declaredRoots.has(m.module)) declaredRoots.set(m.module, []);
    declaredRoots.get(m.module).push(m.dir);
  }
  for (const work of works.values()) {
    const members = work.uses.map(dir => modules.get(dir)).filter(m => m?.module);
    const ctx = bindings(members, work, modules);
    for (const m of members) {
      if (!contexts.has(m.dir) || ancestor(m.dir, works) === work) contexts.set(m.dir, ctx);
    }
  }
  // An in-repository replacement library inherits the importing main modules' context
  // when there is exactly one such context. Ambiguous uses keep its standalone view.
  const workspaceMembers = new Set(contexts.keys()), inherited = new Map();
  for (const m of modules.values()) {
    if (!m.module || contexts.has(m.dir)) continue;
    contexts.set(m.dir, bindings([m], null, modules));
  }
  for (const ctx of new Set(contexts.values())) for (const dir of ctx.roots.values()) {
    if (!modules.has(dir) || workspaceMembers.has(dir) || ctx === contexts.get(dir)) continue;
    if (!inherited.has(dir)) inherited.set(dir, ctx);
    else if (inherited.get(dir) !== ctx) inherited.set(dir, null);
  }
  const dirModules = new Map();
  const moduleFor = dir => {
    if (!dirModules.has(dir)) dirModules.set(dir, ancestor(dir, modules));
    return dirModules.get(dir);
  };
  function uniquePackage(roots, subpath) {
    let candidate;
    for (const root of roots) {
      const dir = join(root, subpath);
      if (moduleFor(dir)?.dir !== root || !byDir.has(dir)) continue;
      const pkg = byDir.get(dir);
      if (!pkg || candidate) return null;
      candidate = pkg;
    }
    return candidate;
  }
  function resolve(ctx, spec) {
    if (ctx?.resolutions.has(spec)) return ctx.resolutions.get(spec);
    let result;
    for (let prefix = spec; ctx && prefix !== "."; prefix = dirname(prefix)) {
      if (!ctx.roots.has(prefix)) continue;
      const released = ctx.releases.has(prefix);
      const root = ctx.roots.get(prefix);
      const roots = released ? declaredRoots.get(prefix) || [] : modules.has(root) ? [root] : [];
      const pkg = uniquePackage(roots, spec.slice(prefix.length + 1));
      result = pkg ? { pkg, released } : released || !roots.length ? "thirdParty" : "unresolved";
      break;
    }
    // Go reserves paths without a dot in the first component for the standard library.
    result ??= spec === "C" ? "cgo" : spec.split("/")[0].includes(".") ? "thirdParty" : "standard";
    ctx?.resolutions.set(spec, result);
    return result;
  }
  for (const pkg of packages.values()) {
    const parent = commonOwner([...pkg.groups], nodes);
    const m = moduleFor(pkg.dir);
    const ctx = inherited.get(m?.dir) || contexts.get(m?.dir);
    const goImports = { standard: [], thirdParty: [], unresolved: [], cgo: [] };
    const targets = new Map();
    for (const [spec, importing] of pkg.imports) {
      // Import strings cannot be absolute or traverse directories in module mode.
      if (!spec || /(?:^|\/)(?:\.{1,2})?(?:\/|$)/.test(spec) || /[\s\\\x00-\x1f\x7f]/.test(spec)) continue;
      const target = resolve(ctx, spec);
      if (typeof target === "string") {
        goImports[target].push(spec);
        if (target !== "unresolved") for (const f of importing) {
          if (!external.has(f)) external.set(f, []);
          external.get(f).push(spec);
        }
      } else if (target.pkg !== pkg) {
        const from = importing.find(f => !f.endsWith("_test.go")) || importing[0];
        const prior = targets.get(target.pkg);
        targets.set(target.pkg, {
          from: prior && !prior.from.endsWith("_test.go") ? prior.from : from,
          released: target.released && (prior?.released ?? true),
        });
      }
    }
    for (const [target, edge] of targets) edges.push({ s: pkg.id, t: target.id, dir: target.dir, ...edge });
    for (const arr of Object.values(goImports)) arr.sort();
    const importPath = m?.module ? join(m.module, path.posix.relative(m.dir, pkg.dir)) : pkg.dir;
    nodes.set(pkg.id, { id: pkg.id, parent: parent.id, depth: parent.depth + 1, kind: "package",
      name: pkg.name, summary: "Go package", paths: [importPath], goImports });
    if (pkg.groups.size === 1) for (const f of pkg.files) parents.set(f, pkg.id);
  }
  return { byFile, parents, external, edges };
}
