import { readFileSync, realpathSync } from "node:fs";
import { join, sep } from "node:path";
import { packagedSdk } from "./multiplayer.mjs";

const built = [];

export const capabilities = () => new Set([...built, ...(packagedSdk() ? ["multiplayer"] : [])]);

export const commandName = (on = capabilities()) => (on.has("cli-published") ? "npx nimblefox" : "nimblefox");

let ran;
export function runner() {
  if (ran !== undefined) return ran;
  ran = commandName();
  try {
    const at = realpathSync(process.argv[1] ?? "").split(sep);
    const i = at.lastIndexOf("_npx");
    if (i > 0 && at[i + 2] === "node_modules" && at[i + 3] === "nimblefox") {
      const spec = JSON.parse(readFileSync(join(...at.slice(0, i + 2), "package.json").replace(/^(?!\/)/, sep), "utf8"))?.dependencies?.nimblefox;
      if (typeof spec === "string" && /^[A-Za-z0-9@:/._%+~=-]{1,300}$/.test(spec)) ran = `npx --yes ${spec}`;
    }
  } catch {}
  return ran;
}
export const asRun = (text) => (runner() === "nimblefox" || typeof text !== "string" ? text : text.replace(/(^|[\s("'`])nimblefox (?=[a-z-])/g, `$1${runner()} `));
