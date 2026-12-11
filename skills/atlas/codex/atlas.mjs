#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { spawn } from "node:child_process";
import { assets, buildMap, initMap, repoRoot } from "./runtime.mjs";

const usage = "node codex/atlas.mjs init|build|serve [repo] [--port N] [--open]";
const [cmd, cwd = ".", ...args] = process.argv.slice(2);
try {
  if (!["init", "build", "serve"].includes(cmd)) throw new Error(usage);
  if (!fs.statSync(cwd).isDirectory()) throw new Error("Choose a directory to map");
  let repo;
  try { repo = repoRoot(cwd); } catch { repo = fs.realpathSync(cwd); }
  if (cmd === "init" && !args.length) console.log(initMap(repo));
  else if (cmd === "build") {
    // Keep input/output paths inside this checkout. Only forward builder options with known arity.
    const options = new Set(["--summary", "--no-history", "--no-diffs", "--no-source"]);
    const values = new Set(["--commits", "--since", "--turns", "--diff-cap", "--source-kb"]);
    for (let i = 0; i < args.length; i++) {
      if (options.has(args[i])) continue;
      if (values.has(args[i]) && args[i + 1] && !args[i + 1].startsWith("--")) { i++; continue; }
      throw new Error("Unrecognized or incomplete build option: " + args[i]);
    }
    await buildMap(repo, args);
    console.log(path.join(repo, ".atlas", "atlas.html"));
  } else if (cmd === "serve") {
    const open = args.includes("--open");
    const options = args.filter(arg => arg !== "--open");
    if (options.length && (options.length !== 2 || options[0] !== "--port" || !/^\d+$/.test(options[1]))) throw new Error(usage);
    const port = Number(options[1] ?? 0);
    if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error("Invalid port");
    await serve(repo, port, open);
  } else throw new Error(usage);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}

async function serve(repo, port, open) {
  const dir = path.join(repo, ".atlas");
  if (!fs.lstatSync(dir, { throwIfNoEntry: false })?.isDirectory() ||
      !fs.lstatSync(path.join(dir, "atlas.html"), { throwIfNoEntry: false })?.isFile()) {
    throw new Error("Build this checkout's Atlas map before serving it.");
  }
  const server = http.createServer((request, response) => {
    const end = status => { response.writeHead(status); response.end(); };
    if (request.headers.host !== "127.0.0.1:" + server.address().port) return end(403);
    if (request.method !== "GET" && request.method !== "HEAD") return end(405);
    const route = request.url.split("?")[0];
    const name = route === "/" ? "atlas.html" : route.slice(1);
    if (!route.startsWith("/") || !Object.hasOwn(assets, name)) return end(404);
    let fd;
    try {
      if (!fs.lstatSync(dir).isDirectory()) return end(404);
      const file = path.join(dir, name);
      if (!fs.lstatSync(file).isFile()) return end(404);
      fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
      const stat = fs.fstatSync(fd);
      if (!stat.isFile()) { fs.closeSync(fd); return end(404); }
      response.writeHead(200, {
        "Content-Type": assets[name] + "; charset=utf-8",
        "Content-Length": stat.size,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "no-referrer",
        "Content-Security-Policy": "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'",
      });
      if (request.method === "HEAD") { fs.closeSync(fd); response.end(); return; }
      const stream = fs.createReadStream(file, { fd });
      stream.on("error", () => response.destroy());
      response.on("close", () => stream.destroy());
      stream.pipe(response);
    } catch {
      if (fd !== undefined) fs.closeSync(fd);
      end(404);
    }
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });
  const url = "http://127.0.0.1:" + server.address().port + "/atlas.html";
  console.log(url);
  if (open) {
    const commands = { darwin: ["open"], win32: ["rundll32", "url.dll,FileProtocolHandler"] };
    const [program, ...prefix] = commands[process.platform] || ["xdg-open"];
    const browser = spawn(program, [...prefix, url], { stdio: "ignore" });
    const report = () => console.error("Could not open the browser. Open the printed URL manually.");
    browser.on("error", report);
    browser.on("exit", code => { if (code) report(); });
  }
}
