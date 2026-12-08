import { spawn, spawnSync } from "node:child_process";
import { dirname, isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";

export class StandInError extends Error {}
export class GameUnresponsive extends Error {}

const callTimeoutMs = 30_000;

const kept = ["PATH", "HOME", "USERPROFILE", "TMPDIR", "TMP", "TEMP", "LANG", "LANGUAGE", "LC_ALL", "LC_CTYPE", "LC_MESSAGES", "TZ", "SystemRoot", "SYSTEMROOT", "windir"];
export const standInEnv = (env = process.env) => Object.fromEntries(kept.filter((name) => env[name] !== undefined).map((name) => [name, env[name]]));
function preloadFolders(options = process.env.NODE_OPTIONS ?? "", argv = process.execArgv) {
  const words = [...(options.match(/(?:[^\s"']+|"[^"]*"|'[^']*')+/g) ?? []).map((word) => word.replace(/^(["'])(.*)\1$/, "$2")), ...argv];
  const folders = new Set();
  words.forEach((word, at) => {
    const [flag, inline] = word.split(/=(.*)/s, 2);
    if (!["--import", "--require", "-r", "--loader", "--experimental-loader"].includes(flag)) return;
    const value = inline ?? words[at + 1];
    if (!value) return;
    const path = value.startsWith("file:") ? fileURLToPath(value) : value;
    if (isAbsolute(path)) folders.add(dirname(path));
  });
  return [...folders];
}
export function standInFlags({ permission = true, version = process.versions.node } = {}) {
  const major = Number(version.split(".")[0]);
  const flag = !permission ? undefined : major >= 22 ? "--permission" : major >= 20 ? "--experimental-permission" : undefined;
  const lib = fileURLToPath(new URL("./", import.meta.url));
  const net = flag && major >= 25 ? ["--allow-net"] : [];
  const minor = Number(version.split(".")[1]);
  const quiet = major > 21 || (major === 21 && minor >= 3) ? "--disable-warning=ExperimentalWarning" : "--no-warnings";
  return ["--disallow-code-generation-from-strings", ...(flag ? ["--frozen-intrinsics", quiet, flag, ...[lib, ...preloadFolders()].map((path) => `--allow-fs-read=${path}`), ...net] : [])];
}
function permissionWorks() {
  const flags = standInFlags();
  if (!flags.some((flag) => /permission$/.test(flag))) return false;
  const run = spawnSync(process.execPath, [...flags, "--eval", ""], { env: standInEnv(), encoding: "utf8", timeout: 15_000 });
  return !(run.status !== 0 && /ERR_ACCESS_DENIED/.test(run.stderr ?? "") && /process\.binding/.test(run.stderr ?? ""));
}

export async function domBackend({ chromeFound }) {
  const permission = permissionWorks();
  const child = spawn(process.execPath, [...standInFlags({ permission }), fileURLToPath(new URL("./dom-player.mjs", import.meta.url))], { stdio: ["ignore", "ignore", "pipe", "ipc"], env: standInEnv() });
  let stderr = "";
  child.stderr.on("data", (chunk) => (stderr = (stderr + chunk).slice(-4000)));
  const exited = new Promise((resolve) => child.once("exit", (code, signal) => resolve({ code, signal })));
  const pending = new Map();
  const players = new Map();
  const stray = [];
  const external = [];
  let ids = 0;
  let gone;
  let running = false;
  exited.then(({ code, signal }) => {
    const said = `the stand-in browser ended (${signal ?? `exit ${code}`})${stderr.trim() ? `: ${stderr.trim().split("\n").slice(-3).join(" ")}` : ""}`;
    gone ??= running ? new GameUnresponsive(said) : new StandInError(said);
    for (const { reject } of pending.values()) reject(gone);
    pending.clear();
  });
  child.on("error", () => {});
  child.on("message", (message) => {
    if (message?.id !== undefined) {
      const waiting = pending.get(message.id);
      pending.delete(message.id);
      if (!waiting) return;
      if (message.error) waiting.reject(new StandInError(message.error.message));
      else waiting.resolve(message.value);
      return;
    }
    const player = players.get(message?.player);
    if (message?.event === "port" && player) player.log.push({ at: message.at, dir: message.dir, data: message.data });
    else if (message?.event === "error" && player) player.errors.push({ code: message.code, message: message.message, where: message.where, at: message.at });
    else if (message?.event === "external" && player) player.external.push({ url: message.url, at: message.at });
    else if (message?.event === "external" && message.address) external.push({ address: message.address, at: message.at });
    else if (message?.event === "stray") stray.push(message.message);
    else if (message?.event === "denied" && !gone) {
      gone = new StandInError(message.message);
      for (const { reject } of pending.values()) reject(gone);
      pending.clear();
      child.kill("SIGKILL");
    }
  });
  const call = (op, args = {}, timeoutMs = callTimeoutMs) => {
    if (gone) return Promise.reject(gone);
    const id = ++ids;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        const said = `the stand-in browser didn't answer ${op} in ${timeoutMs / 1000} s`;
        reject(running ? new GameUnresponsive(said) : new StandInError(said));
      }, timeoutMs);
      pending.set(id, { resolve: (value) => (clearTimeout(timer), resolve(value)), reject: (error) => (clearTimeout(timer), reject(error)) });
      child.send({ id, op, args }, (error) => error && pending.get(id)?.reject(new StandInError(error.message)));
    });
  };
  const close = async () => {
    if (!gone) await Promise.race([call("stop", {}, 5000).catch(() => {}), delay(5000)]);
    if (child.exitCode === null && child.signalCode === null) {
      child.disconnect?.();
      await Promise.race([exited, delay(2000)]);
    }
    if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
    await exited;
  };
  let version;
  try {
    ({ version } = await call("start", {}, 60_000));
  } catch (error) {
    await close();
    throw error instanceof StandInError ? error : new StandInError(String(error?.message ?? error));
  }
  running = true;
  return {
    mode: "dom",
    version,
    permission,
    browser: `happy-dom ${version}${chromeFound ? "" : " (no Chrome found)"}`,
    stray,
    external,
    async open(number, url, base, identity) {
      const player = { number, url, log: [], errors: [], external: [] };
      players.set(number, player);
      ({ opened: player.openedAt } = await call("open", { player: number, url, base, identity }));
      return player;
    },
    buttons: (player) => call("buttons", { player: player.number }),
    press: (player, button) => call("press", { player: player.number, button }),
    input: (player) => call("input", { player: player.number }),
    closePlayer: (player) => call("close", { player: player.number }).catch(() => {}),
    close,
  };
}
