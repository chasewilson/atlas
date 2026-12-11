Atlas uses the Eclipse Layout Kernel for its graph layout. The offline viewer ships the same elkjs 0.9.3 bundle used by the hosted viewer. elkjs is distributed under the Eclipse Public License 2.0. See [LICENSE.md](LICENSE.md) and the [corresponding source](https://github.com/kieler/elkjs/tree/0.9.3).

The compressed file contains the unmodified `package/lib/elk.bundled.js` from the elkjs 0.9.3 npm release. Its uncompressed SHA-256 is `b0745abd7f23cd91690a1587e377edbe19fd7233c783300290936720546216d4`. Reproduce it with:

```sh
npm pack elkjs@0.9.3
tar -xOf elkjs-0.9.3.tgz package/lib/elk.bundled.js | gzip -n -9 > elk.bundled.js.gz
```
