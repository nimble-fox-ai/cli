import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const everyMs = 250;
const stoppedMs = 3000;

export function parentOf(pid) {
  try {
    const stat = readFileSync(`/proc/${pid}/stat`, "utf8");
    const parent = Number(stat.slice(stat.lastIndexOf(")") + 2).split(" ")[1]);
    if (Number.isSafeInteger(parent)) return parent;
  } catch {}
  try {
    const parent = Number(execFileSync("ps", ["-o", "ppid=", "-p", String(pid)], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 2000 }).trim());
    return Number.isSafeInteger(parent) && parent > 0 ? parent : undefined;
  } catch {
    return undefined;
  }
}

function commandOf(pid) {
  try {
    return readFileSync(`/proc/${pid}/cmdline`, "utf8").split("\0").filter(Boolean);
  } catch {}
  try {
    return execFileSync("ps", ["-o", "args=", "-p", String(pid)], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 2000 }).trim().split(/\s+/).filter(Boolean);
  } catch {
    return [];
  }
}
export const isNpm = (words) => /^npm (exec|x)( |$)/.test(words.join(" ")) || words.some((word) => /(^|\/)(npm-cli|npx-cli)\.js$/.test(word));
export const isScriptShell = (words) => /(^|\/)(sh|dash|bash|zsh|ash|ksh)$/.test(words[0] ?? "") && words.includes("-c");
const maybeNpm = (env) => env.npm_command === "exec" || env.npm_lifecycle_event === "npx";

const gone = (pid) => {
  try {
    process.kill(pid, 0);
    return false;
  } catch (error) {
    return error?.code === "ESRCH";
  }
};

function wakes(pid) {
  try {
    const found = /^voluntary_ctxt_switches:\s*(\d+)$/m.exec(readFileSync(`/proc/${pid}/status`, "utf8"));
    return found ? Number(found[1]) : undefined;
  } catch {
    return undefined;
  }
}

export function watchLauncher(env, stop) {
  if (!maybeNpm(env)) return () => {};
  const parent = process.ppid;
  if (!isScriptShell(commandOf(parent))) return () => {};
  const launcher = parentOf(parent);
  if (!(launcher > 1) || !isNpm(commandOf(launcher))) return () => {};
  let rest = wakes(parent);
  let ticked = Date.now();
  const continued = () => (rest = undefined);
  try {
    process.on("SIGCONT", continued);
  } catch {}
  const end = () => {
    clearInterval(timer);
    process.off("SIGCONT", continued);
  };
  const timer = setInterval(() => {
    if (process.ppid !== parent || (launcher > 1 && gone(launcher))) {
      end();
      return stop("SIGTERM");
    }
    const now = wakes(parent);
    if (now === undefined) return;
    const late = Date.now() - ticked > stoppedMs;
    ticked = Date.now();
    if (rest === undefined || late) return void (rest = now);
    if (now > rest) {
      end();
      stop("SIGINT");
    }
  }, everyMs);
  timer.unref();
  return end;
}
