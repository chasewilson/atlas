# Go package maps

Atlas reads the package clause and leading import declarations of each mapped Go file. Single imports, grouped imports, quoted or raw paths, and named, blank or dot aliases all use the declared import path. The scan runs in Node, works offline and leaves Go sources, manifests, caches and lockfiles alone.

An arrow points from the importing package to the imported package. Two files importing the same package produce one arrow of weight one. Imports within the same package produce no arrow. Opening a package box reveals its files. If the model places a package's files in different architecture boxes, the package appears at their closest common ancestor and the files stay in the boxes the model specifies. The file index always records the model's ownership.

Hover over a package for its import path and a sample of its standard-library, third-party and unresolved imports. The package's copied context includes the full lists. Outside-service `detect.packages` rules match complete external import paths, for example `example.org/client/**`. For package-to-package arrows, a model label matches the importing file and the imported directory with a trailing slash.

## Modules

Each file belongs to its nearest enclosing `go.mod`. Atlas resolves a module's own packages, the modules listed in a checked-in `go.work` file's `use` directives, and directory replacements available inside the scanned checkout. A nested module has its own import-path root. When Go selects a released module version, Atlas looks for the imported package under checked-in roots declaring that module. A unique mapped package gets a **module import** arrow, even if other directories contain copies of the manifest. This label identifies the module relationship. The checked-in implementation can differ from the selected version. An explicit replacement takes precedence over that match, including a replacement outside the checkout or at a remote module version.

A `go.work` replacement takes precedence over member `go.mod` replacements. A version-specific rule takes precedence over a wildcard rule in the same manifest. Atlas uses the highest required versions visible in the main modules and their local replacements. A shared replacement library uses the importing build context when unambiguous. Conflicting replacements and replacements pointing outside the checkout appear as external dependencies. A map captures statically visible dependencies. The final module versions in a build can also depend on downloaded metadata, exclusions, or an explicitly selected `GOWORK` file.

After checking module bindings, Atlas uses Go's standard-library path convention (a first component without a dot). Declared external modules and domain-prefixed imports appear under third-party imports. The cgo pseudo-import `"C"` gets its own entry. An import under a local module with no unambiguous mapped target appears under unresolved imports.

## Tests, build constraints and history

In-package `_test.go` files contribute imports to their package. Files declaring `package name_test` form a separate test package with their own outgoing edges. An edge contributed only by tests is labelled **test import**. Test-only packages and commands are never import targets. Set `"exclude": ["**/*_test.go"]` to omit tests.

The graph includes the union of mapped platform-specific and build-tagged files. It can therefore show dependencies that never participate in a single build. Alternative package names in the same directory have separate boxes. An import of that directory requires one unambiguous importable package. Files starting with an underscore contribute no package dependencies. The scanner skips hidden and vendor directories and does not follow Go source or manifest symlinks.

Git history shows per-file changes and diffs. The package arrows describe the current checkout. Historical package-arrow deltas would require reconstructing complete package membership and module resolution at each revision.

The [multi-module fixture](../test/fixtures/go-workspace/) has an application, a nested module, a workspace library, and a locally replaced codec. Run `node --test test/go.test.mjs` to check the directed edges and module selection.
