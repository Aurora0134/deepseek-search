#!/usr/bin/env node
// deepseek-search — CLI wrapper for DeepSeek Search & Fetch APIs.
// Usage:
//   node deepseek-search.mjs search "<query>" [--count N] [--content] [--json]
//   node deepseek-search.mjs fetch <url> [--json]
//   node deepseek-search.mjs doctor [--json]
//   node deepseek-search.mjs key set|status|clear
// Auth: DPAPI-encrypted key store (recommended, Windows), overridable via
// the DEEPSEEK_API_KEY environment variable. The key is never printed.

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";

const API_BASE = "https://api.deepseek.com";
const TIMEOUT_MS = 30_000;
const MAX_COUNT = 50;
const STORE_DIR = process.env.LOCALAPPDATA
  ? path.join(process.env.LOCALAPPDATA, "deepseek-search")
  : path.join(os.homedir(), ".config", "deepseek-search");
const KEY_FILE = path.join(STORE_DIR, "key.dpapi");

const HELP = `deepseek-search — DeepSeek Search & Fetch API CLI

Commands:
  search "<query>" [--count N] [--content] [--json]
      Search the web. --count 1-50 (default 10). --content also returns page
      content (bigger output, same price). Query supports operators:
      site: -site: "exact phrase" lang:zh,en after:2025 before:2026-06-01
  fetch <url> [--json]
      Fetch one page as Markdown.
  doctor [--json]
      Check API key source, connectivity and account balance.
  key set
      Store the API key encrypted with Windows DPAPI (CurrentUser scope).
      Prompts interactively; input is not echoed. Recommended setup.
  key status
      Show which key source is active (environment / dpapi-store / none).
  key clear
      Delete the encrypted key store.

Auth resolution order:
  1. DEEPSEEK_API_KEY environment variable (override, e.g. for CI).
  2. DPAPI-encrypted store at %LOCALAPPDATA%\\deepseek-search\\key.dpapi.
     The store can only be decrypted by this Windows user on this machine.
The key is never printed, never sent anywhere except api.deepseek.com.
Billing: search and fetch are billed per successful non-empty request
($0.75 / 1,000). Failed or empty requests are free.
`;

function runPowerShell(script, stdinText) {
  const r = spawnSync("powershell.exe", ["-NoProfile", "-Command", script], {
    input: stdinText,
    encoding: "utf8",
    maxBuffer: 4 * 1024 * 1024,
    windowsHide: true,
    timeout: 30_000,
  });
  if (r.error) fail(`cannot run powershell.exe: ${r.error.message}`);
  if (r.status !== 0) fail(`DPAPI operation failed: ${(r.stderr || "").trim() || "unknown error"}`);
  return r.stdout.trim();
}

// Plaintext travels base64-encoded through stdin so PowerShell console
// encodings cannot corrupt it; the secret never appears on a command line.
function dpapiProtect(plain) {
  const b64 = Buffer.from(plain, "utf8").toString("base64");
  return runPowerShell(
    "Add-Type -AssemblyName System.Security; " +
      "$bytes = [Convert]::FromBase64String([Console]::In.ReadToEnd().Trim()); " +
      "[Convert]::ToBase64String([Security.Cryptography.ProtectedData]::Protect($bytes, $null, 'CurrentUser'))",
    b64
  );
}

function dpapiUnprotect(b64) {
  return runPowerShell(
    "Add-Type -AssemblyName System.Security; " +
      "$b64 = [Console]::In.ReadToEnd().Trim(); " +
      "$bytes = [Security.Cryptography.ProtectedData]::Unprotect([Convert]::FromBase64String($b64), $null, 'CurrentUser'); " +
      "[Convert]::ToBase64String($bytes)",
    b64
  );
}

async function readSecret(prompt) {
  if (process.stdin.isTTY) {
    process.stdout.write(prompt);
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = () => {};
    const answer = await new Promise((resolve) => rl.question("", resolve));
    rl.close();
    process.stdout.write("\n");
    return answer.trim();
  }
  let data = "";
  for await (const chunk of process.stdin) data += chunk;
  return data.trim();
}

function keySource() {
  if (process.env.DEEPSEEK_API_KEY) return "environment";
  if (existsSync(KEY_FILE)) return "dpapi-store";
  return "none";
}

async function resolveKey() {
  if (process.env.DEEPSEEK_API_KEY) return process.env.DEEPSEEK_API_KEY;
  if (existsSync(KEY_FILE)) {
    if (process.platform !== "win32") {
      fail("the DPAPI key store requires Windows; set DEEPSEEK_API_KEY instead", 2);
    }
    let b64;
    try {
      b64 = readFileSync(KEY_FILE, "utf8");
    } catch (err) {
      fail(`cannot read key store ${KEY_FILE}: ${err.message}`, 2);
    }
    const keyB64 = dpapiUnprotect(b64);
    const key = Buffer.from(keyB64, "base64").toString("utf8");
    if (!key) fail("key store decrypted to an empty key; run: key set", 2);
    return key;
  }
  fail(
    "no API key configured.\n" +
      "Recommended (encrypted at rest): node deepseek-search.mjs key set\n" +
      "Alternative (plaintext in registry): set the DEEPSEEK_API_KEY environment variable.\n" +
      "Get a key at https://platform.deepseek.com/",
    2
  );
}

class CliError extends Error {
  constructor(message, code = 1) {
    super(message);
    this.exitCode = code;
  }
}

function fail(message, code = 1) {
  throw new CliError(message, code);
}

async function request(path, { method = "GET", body } = {}, { retry = true } = {}) {
  const key = await resolveKey();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let res;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      headers: {
        ...(key ? { Authorization: `Bearer ${key}` } : {}),
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
  } catch (err) {
    clearTimeout(timer);
    if (err.name === "AbortError") fail(`request timed out after ${TIMEOUT_MS / 1000}s`);
    fail(`network error: ${err.message}`);
  }
  clearTimeout(timer);

  if (retry && [408, 429, 500, 502, 503, 504].includes(res.status)) {
    await new Promise((r) => setTimeout(r, 2000));
    return request(path, { method, body }, { retry: false });
  }

  let data;
  const text = await res.text();
  try {
    data = JSON.parse(text);
  } catch {
    fail(`HTTP ${res.status}: non-JSON response: ${text.slice(0, 300)}`);
  }

  if (!res.ok) {
    const msg = data?.error?.message || text.slice(0, 300);
    const hints = {
      400: "bad request — fix the arguments, do not retry unchanged",
      401: "API key missing or invalid — check DEEPSEEK_API_KEY",
      402: "insufficient balance — top up at https://platform.deepseek.com/ before retrying",
      403: "rejected by security policy",
      404: "no usable page content (URL unavailable, blocked, or not extractable)",
      429: "QPS limit exceeded — wait and retry later",
    };
    fail(`HTTP ${res.status}: ${msg}${hints[res.status] ? `\nhint: ${hints[res.status]}` : ""}`);
  }
  return data;
}

function fmtDate(d) {
  return d ? String(d).slice(0, 10) : "-";
}

async function cmdSearch(args, flags) {
  const query = args.join(" ").trim();
  if (!query) fail('search requires a query: search "<query>"');
  if (new TextEncoder().encode(query).length > 512 || [...query].length > 128) {
    fail("query must be 1-128 Unicode characters");
  }
  const count = flags.count ?? 10;
  if (!Number.isInteger(count) || count < 1 || count > MAX_COUNT) {
    fail(`--count must be an integer between 1 and ${MAX_COUNT}`);
  }

  const data = await request("/v1/tools/search", {
    method: "POST",
    body: { query, count, need_content: Boolean(flags.content) },
  });
  const results = data.results ?? [];

  if (flags.json) {
    console.log(JSON.stringify(data, null, 2));
    return;
  }
  if (results.length === 0) {
    console.log("no results (not billed)");
    return;
  }
  results.forEach((r, i) => {
    console.log(
      `[${i + 1}] ${r.title ?? "(no title)"}\n` +
        `    ${r.url}\n` +
        `    date: ${fmtDate(r.date)}  authority: ${r.authority ?? "?"}  score: ${r.rerank_score ?? "?"}  site: ${r.site_name ?? "-"}\n` +
        `    ${(r.summary || r.snippet || "").replace(/\s+/g, " ").trim()}`
    );
    if (flags.content && r.content) {
      const c = r.content;
      console.log(`    --- content (${c.length} chars) ---\n${c}\n    --- end content ---`);
    }
    console.log();
  });
  console.error(`(${results.length} results, 1 billed search)`);
}

async function cmdFetch(args, flags) {
  const url = args[0];
  if (!url || !/^https?:\/\//i.test(url)) fail("fetch requires an http(s) URL");
  const data = await request("/v1/tools/fetch", { method: "POST", body: { url } });

  if (flags.json) {
    console.log(JSON.stringify(data, null, 2));
    return;
  }
  console.log(`# ${data.title ?? "(no title)"}\n\n${data.content ?? ""}`);
  console.error(`(1 billed fetch)`);
}

async function cmdDoctor(flags) {
  const source = keySource();
  const report = { key_source: source, api_reachable: false, balance: null };
  if (source === "none") {
    if (flags.json) console.log(JSON.stringify(report, null, 2));
    else {
      console.log("key_source: none");
      console.log("Run: node deepseek-search.mjs key set   (DPAPI-encrypted store, recommended)");
      console.log("Or set the DEEPSEEK_API_KEY environment variable.");
    }
    throw new CliError("doctor: no API key configured", 2);
  }
  const data = await request("/user/balance");
  report.api_reachable = true;
  report.balance = data.balance_infos?.map((b) => ({
    currency: b.currency,
    total: b.total_balance,
    granted: b.granted_balance,
    topped_up: b.topped_up_balance,
  }));
  if (flags.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(`key_source: ${source}`);
    console.log("api_reachable: yes");
    for (const b of report.balance ?? []) {
      console.log(`balance: ${b.total} ${b.currency} (granted ${b.granted}, topped-up ${b.topped_up})`);
    }
  }
}

async function cmdKey(args) {
  const sub = args[0];
  if (sub === "set") {
    if (process.platform !== "win32") {
      fail("key set requires Windows (DPAPI); set DEEPSEEK_API_KEY instead", 2);
    }
    const key = await readSecret("DeepSeek API key (input hidden): ");
    if (!key) fail("empty key, nothing stored", 2);
    if (!key.startsWith("sk-")) {
      console.error("warning: key does not start with 'sk-'; storing anyway");
    }
    mkdirSync(STORE_DIR, { recursive: true });
    writeFileSync(KEY_FILE, dpapiProtect(key), { mode: 0o600 });
    console.log(`stored (DPAPI, CurrentUser scope): ${KEY_FILE}`);
    if (process.env.DEEPSEEK_API_KEY) {
      console.log("note: DEEPSEEK_API_KEY is also set and takes precedence over the store.");
    }
  } else if (sub === "status") {
    console.log(`key_source: ${keySource()}`);
    console.log(`store_file: ${existsSync(KEY_FILE) ? KEY_FILE : "(none)"}`);
    console.log(`env_var: ${process.env.DEEPSEEK_API_KEY ? "set" : "not set"}`);
  } else if (sub === "clear") {
    if (existsSync(KEY_FILE)) {
      unlinkSync(KEY_FILE);
      console.log(`deleted: ${KEY_FILE}`);
    } else {
      console.log("no key store to delete");
    }
  } else {
    fail("usage: key set|status|clear", 2);
  }
}

function parseArgs(argv) {
  const flags = {};
  const args = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--json") flags.json = true;
    else if (a === "--content") flags.content = true;
    else if (a === "--count") flags.count = Number(argv[++i]);
    else if (a.startsWith("--count=")) flags.count = Number(a.slice(8));
    else if (a === "--help" || a === "-h") flags.help = true;
    else args.push(a);
  }
  return { args, flags };
}

const { args, flags } = parseArgs(process.argv.slice(2));
const cmd = args.shift();

if (flags.help || !cmd) {
  console.log(HELP);
  process.exitCode = flags.help ? 0 : 2;
} else try {
  if (cmd === "search") await cmdSearch(args, flags);
  else if (cmd === "fetch") await cmdFetch(args, flags);
  else if (cmd === "doctor") await cmdDoctor(flags);
  else if (cmd === "key") await cmdKey(args);
  else {
    console.error(`error: unknown command "${cmd}"\n`);
    console.log(HELP);
    process.exitCode = 2;
  }
} catch (err) {
  if (err instanceof CliError) {
    console.error(`error: ${err.message}`);
    process.exitCode = err.exitCode;
  } else {
    console.error(`error: ${err.message}`);
    process.exitCode = 1;
  }
}
