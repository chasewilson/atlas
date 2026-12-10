// Salesforce DX: Apex classes/triggers are scanned per package root, LWC imports resolve to components and Apex.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const build = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "skills", "atlas", "build.mjs");

function atlas(tree, model) {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), "atlas-sf-"));
  for (const [f, text] of Object.entries(tree)) {
    fs.mkdirSync(path.dirname(path.join(repo, f)), { recursive: true });
    fs.writeFileSync(path.join(repo, f), text);
  }
  fs.mkdirSync(path.join(repo, ".atlas"));
  fs.writeFileSync(path.join(repo, ".atlas", "model.json"), JSON.stringify(model));
  const r = spawnSync(process.execPath, [build, path.join(repo, ".atlas", "model.json"), "--no-history", "--out", path.join(repo, "out.html")], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  const data = JSON.parse(fs.readFileSync(path.join(repo, "out.html"), "utf8").match(/const DATA=(.*?)<\/script>/s)[1].trim().replace(/;$/, ""));
  fs.rmSync(repo, { recursive: true, force: true });
  const edges = new Set(data.edges.map((e) => `${e.s.replace(/^f:/, "")} -> ${e.t.replace(/^f:/, "")}`));
  return { nodes: new Set(data.nodes.map((n) => n.id)), edges };
}

const FA = "force-app/main/default", BL = "2gp-packages/billing/main/default";
const repo = {
  "sfdx-project.json": JSON.stringify({ packageDirectories: [{ path: "force-app", default: true }, { path: "2gp-packages/billing" }] }),
  [`${FA}/classes/AccountService.cls`]: "public class AccountService { public static List<Account> load() { return null; } }",
  [`${FA}/classes/AccountController.cls`]: [
    "public with sharing class AccountController {",
    "  // InvoiceService would be nice here; so would AuditLog",
    "  /* AuditLog.write(this); */",
    "  @AuraEnabled public static Object getAccounts() {",
    "    String s = 'InvoiceService';",
    "    String t = 'it\\'s AuditLog';",
    "    return accountService.load();",
    "  }",
    "}",
  ].join("\n"),
  [`${FA}/classes/AuditLog.cls`]: "public class AuditLog { public static void write(Object o) {} }",
  [`${FA}/triggers/AccountTrigger.trigger`]: "trigger AccountTrigger on Account (before insert) { AccountService.load(); }",
  [`${FA}/lwc/accountList/accountList.js`]: [
    "import { LightningElement, wire } from 'lwc';",
    "import accountCard from 'c/accountCard';",
    "import getAccounts from '@salesforce/apex/AccountController.getAccounts';",
    "export default class AccountList extends LightningElement {}",
  ].join("\n"),
  [`${FA}/lwc/accountCard/accountCard.js`]: "import { LightningElement } from 'lwc';\nexport default class AccountCard extends LightningElement {}",
  [`${BL}/classes/InvoiceService.cls`]: "public class InvoiceService { public static void run() {} }",
  [`${BL}/classes/AccountService.cls`]: "public class AccountService { }",
  [`${BL}/lwc/invoiceList/invoiceList.js`]: "import run from '@salesforce/apex/billing.InvoiceService.run';",
  "docs/thesis.cls": "\\NeedsTeXFormat{LaTeX2e}\n\\ProvidesClass{thesis}",
};
const model = { name: "sf", repo: "..", root: { id: "w", kind: "world", name: "sf", children: [
  { id: "app", name: "App", paths: ["force-app/**"] },
  { id: "billing", name: "Billing", paths: ["2gp-packages/**"] },
  { id: "docs", name: "Docs", paths: ["docs/**"] },
] } };
const { nodes, edges } = atlas(repo, model);

test("Apex classes link case-insensitively to classes in their own package root", () => {
  assert.ok(edges.has(`${FA}/classes/AccountController.cls -> ${FA}/classes/AccountService.cls`), [...edges].join("\n"));
});

test("Apex package roots stay apart", () => {
  assert.ok(!edges.has(`${FA}/classes/AccountController.cls -> ${BL}/classes/AccountService.cls`));
  assert.ok(!edges.has(`${FA}/classes/AccountController.cls -> ${BL}/classes/InvoiceService.cls`));
});

test("Apex comments and strings are not references", () => {
  // AuditLog is in the same root, so only the comment/string stripping keeps this edge out.
  assert.ok(nodes.has(`f:${FA}/classes/AuditLog.cls`));
  assert.ok(!edges.has(`${FA}/classes/AccountController.cls -> ${FA}/classes/AuditLog.cls`), [...edges].join("\n"));
});

test("triggers are scanned but never a target", () => {
  assert.ok(edges.has(`${FA}/triggers/AccountTrigger.trigger -> ${FA}/classes/AccountService.cls`));
  assert.ok(![...edges].some((e) => e.endsWith("-> " + `${FA}/triggers/AccountTrigger.trigger`)));
});

test("LWC imports resolve to components and Apex controllers", () => {
  assert.ok(edges.has(`${FA}/lwc/accountList/accountList.js -> ${FA}/lwc/accountCard/accountCard.js`));
  assert.ok(edges.has(`${FA}/lwc/accountList/accountList.js -> ${FA}/classes/AccountController.cls`));
  assert.ok(edges.has(`${BL}/lwc/invoiceList/invoiceList.js -> ${BL}/classes/InvoiceService.cls`));
});

test("a LaTeX .cls outside classes/ is not read as Apex", () => {
  assert.ok(!nodes.has("f:docs/thesis.cls"));
  assert.ok(nodes.has(`f:${FA}/classes/AccountService.cls`));
});
