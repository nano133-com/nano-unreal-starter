// Starts and stops the game's server ON THIS COMPUTER as a process of its own.
//
//   npm run up                    # stops this game's older server if one runs, starts a new one, waits until it answers,
//                                 # and prints its address (usually http://127.0.0.1:8787)
//   npm run down                  # stops it
//   npm run down -- --port 8788   # stops whatever server of this computer listens on that port (an older one, or one
//                                 # that another command window started)
//
// Why not `npm run dev` alone: that server ends with the command window, or with the AI helper's own command, that
// started it. A person who says "show me my game" needs a server that still runs after the helper answers. And the
// next helper needs one way to find it and to stop it: two servers of one game share one local database, and a server
// that ran through an `npm run build` can lose the admin's files.
//
// `up` runs `npm run dev` (the build, the local database's tables, the Worker). Its output goes to
// .wrangler/dev-server.log, and its process id and address to .wrangler/dev-server.json (git ignores both).
//
// On Windows the server is started by Windows' own process service (Win32_Process Create), not as a child: a child
// ends with the session or the job of the program that started it. Elsewhere it is a detached child with a process
// group of its own.

import { execFileSync, spawn } from "node:child_process";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";

const WINDOWS = process.platform === "win32";
const DIR = ".wrangler";
const LOG = `${DIR}/dev-server.log`;
const STATE = `${DIR}/dev-server.json`;
const WAIT_MS = 180_000;

const [action, ...rest] = process.argv.slice(2);
const option = (name) => (rest.includes(name) ? rest[rest.indexOf(name) + 1] : undefined);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const powershell = (script) => execFileSync("powershell", ["-NoProfile", "-NonInteractive", "-Command", script], { encoding: "utf8" }).trim();

if (!existsSync("wrangler.jsonc")) {
  console.error("Run this in the game's web folder (the folder that holds wrangler.jsonc).");
  process.exit(1);
}

const state = () => {
  try {
    return JSON.parse(readFileSync(STATE, "utf8"));
  } catch {
    return null;
  }
};

const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === "EPERM";
  }
};

const answers = async (address) => {
  try {
    return (await fetch(`${address}/api/config`, { signal: AbortSignal.timeout(3000) })).ok;
  } catch {
    return false;
  }
};

/** Stops a process and every process that it started. */
function stopTree(pid) {
  if (WINDOWS) {
    try {
      execFileSync("taskkill", ["/PID", String(pid), "/T", "/F"], { stdio: "ignore" });
    } catch {
      /* gone already */
    }
    return;
  }
  for (const target of [-pid, pid]) {
    try {
      process.kill(target, "SIGTERM");
    } catch {
      /* gone already, or no group of that id */
    }
  }
}

/**
 * The processes that listen on a port of this computer, each with the chain of processes that started it: workerd,
 * wrangler and npm (both are node), and a shell only when its command line names wrangler or "npm run dev" (the shell
 * that npm starts for a script). The chain ends there, so a person's own command window is never in it.
 */
function listeners(port) {
  if (!/^\d{2,5}$/.test(String(port))) throw new Error("--port is a number");
  if (WINDOWS) {
    const out = powershell(
      `$seen = @(); $ids = @(Get-NetTCPConnection -LocalPort ${port} -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique); ` +
        `foreach ($id in $ids) { $p = Get-CimInstance Win32_Process -Filter "ProcessId=$id"; ` +
        `while ($p -and (($p.Name -match '^(workerd|node)\\.exe$') -or ($p.CommandLine -match 'wrangler|npm run dev')) -and ($seen -notcontains $p.ProcessId)) { $seen += $p.ProcessId; $p = Get-CimInstance Win32_Process -Filter "ProcessId=$($p.ParentProcessId)" } }; $seen -join ' '`,
    );
    return out.split(/\s+/).filter(Boolean).map(Number);
  }
  let ids = [];
  try {
    ids = execFileSync("lsof", ["-ti", `tcp:${port}`, "-sTCP:LISTEN"], { encoding: "utf8" }).split(/\s+/).filter(Boolean).map(Number);
  } catch {
    return [];
  }
  const seen = [];
  for (let id of ids) {
    while (id > 1 && !seen.includes(id)) {
      let line;
      try {
        line = execFileSync("ps", ["-o", "ppid=,command=", "-p", String(id)], { encoding: "utf8" }).trim();
      } catch {
        break;
      }
      const [, parent, command] = line.match(/^(\d+)\s+(.*)$/s) ?? [];
      if (!command || !(/^\S*(workerd|node)(\s|$)/.test(command) || /wrangler|npm run dev/.test(command))) break;
      seen.push(id);
      id = Number(parent);
    }
  }
  return seen;
}

async function down() {
  const port = option("--port");
  if (port) {
    const ids = listeners(port);
    if (!ids.length) return console.log(`Nothing listens on port ${port}.`);
    // The top of the chain first: its children go with it on Windows.
    for (const id of ids.reverse()) stopTree(id);
    const s = state();
    if (s && s.address.endsWith(`:${port}`)) rmSync(STATE, { force: true });
    return console.log(`Stopped the server on port ${port}.`);
  }
  const s = state();
  if (!s) return console.log("No server of this game is on record. (An older one? npm run down -- --port 8787)");
  const port2 = new URL(s.address).port;
  stopTree(s.pid);
  // A part of the chain can outlive its top (a top that ended first): the port tells.
  await sleep(500);
  for (const id of listeners(port2).reverse()) stopTree(id);
  rmSync(STATE, { force: true });
  console.log(`Stopped the server (${s.address}).`);
}

function start() {
  mkdirSync(DIR, { recursive: true });
  writeFileSync(LOG, "");
  if (WINDOWS) {
    const here = process.cwd().replace(/'/g, "''");
    const id = powershell(
      `(Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = 'cmd.exe /c npm run dev > ${DIR}\\dev-server.log 2>&1'; CurrentDirectory = '${here}' }).ProcessId`,
    );
    if (!/^\d+$/.test(id)) throw new Error(`Windows did not start the server: ${id}`);
    return Number(id);
  }
  const log = openSync(LOG, "a");
  const child = spawn("npm", ["run", "dev"], { detached: true, stdio: ["ignore", log, log] });
  child.unref();
  closeSync(log);
  return child.pid;
}

async function up() {
  const old = state();
  if (old) {
    stopTree(old.pid);
    await sleep(500);
    for (const id of listeners(new URL(old.address).port).reverse()) stopTree(id);
    rmSync(STATE, { force: true });
    console.log(`Stopped the older server (${old.address}).`);
  }
  const pid = start();
  const began = Date.now();
  let address = null;
  while (Date.now() - began < WAIT_MS) {
    await sleep(500);
    const text = readFileSync(LOG, "utf8");
    address = text.match(/Ready on (http:\/\/[^\s]+)/)?.[1]?.replace(/\/$/, "") ?? null;
    if (address) break;
    if (!alive(pid)) break;
  }
  if (!address || !(await answers(address))) {
    stopTree(pid);
    console.error(`The server did not start. The end of ${LOG}:\n`);
    console.error(readFileSync(LOG, "utf8").split("\n").slice(-25).join("\n"));
    process.exit(1);
  }
  writeFileSync(STATE, JSON.stringify({ pid, address, started: new Date().toISOString() }, null, 2) + "\n");
  console.log(`The game runs at ${address} (process ${pid}). It keeps running. Stop it with: npm run down`);
  if (!address.endsWith(":8787")) console.log("That is not port 8787: another server holds it. To stop that one: npm run down -- --port 8787");
}

if (action === "up") await up();
else if (action === "down") await down();
else {
  console.error("Usage: npm run up | npm run down [-- --port <number>]");
  process.exit(1);
}
