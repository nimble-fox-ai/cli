import { randomBytes } from "node:crypto";
import { chmod, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { userInfo } from "node:os";
import { dirname, isAbsolute, join } from "node:path";
import { siteOrigin } from "./args.mjs";
import { cliError, exitCodes, usageError } from "./errors.mjs";

export const clientId = "nimblefox-cli";
export const loginScopes = ["games", "offline_access"];
export const publishScopes = ["games", "publish", "offline_access"];

const absolute = (path) => (typeof path === "string" && isAbsolute(path) ? path : undefined);
const accountHome = () => {
  try {
    return userInfo().homedir;
  } catch {
    return undefined;
  }
};
export function configBase(env = process.env) {
  const xdg = absolute(env.XDG_CONFIG_HOME);
  if (xdg) return xdg;
  const home = absolute(env.HOME) ?? absolute(accountHome());
  if (home) return join(home, ".config");
  throw usageError(
    "The CLI has no absolute config folder here: XDG_CONFIG_HOME and HOME aren't absolute paths, and this account's home isn't known.",
    "Set HOME (or XDG_CONFIG_HOME) to an absolute path, then run the command again.",
  );
}

export function configFolder(env = process.env) {
  const own = env.NIMBLEFOX_CONFIG_DIR;
  if (own === undefined || own === "") return join(configBase(env), "nimblefox");
  if (!isAbsolute(own)) throw usageError("NIMBLEFOX_CONFIG_DIR isn't an absolute path.", "Set NIMBLEFOX_CONFIG_DIR to an absolute folder (an empty one holds no sign-in yet), or unset it.");
  return own;
}

export function credentialsPath(env = process.env) {
  return join(configFolder(env), "credentials.json");
}

export async function readCredentials(path = credentialsPath()) {
  let text;
  try {
    text = await readFile(path, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return { version: 1, origins: {} };
    throw error;
  }
  try {
    const file = JSON.parse(text);
    if (file && typeof file === "object" && file.origins && typeof file.origins === "object") return { ...file, version: 1 };
  } catch {}
  throw cliError(
    "CREDENTIALS_UNREADABLE",
    `${path} isn't the credentials file the CLI writes.`,
    `Remove ${path} and run nimblefox login again.`,
    exitCodes.auth,
  );
}

export async function writeCredentials(file, path = credentialsPath()) {
  const dir = dirname(path);
  if ((await mkdir(dir, { recursive: true, mode: 0o700 })) !== undefined) await chmod(dir, 0o700);
  const temporary = join(dir, `.credentials-${randomBytes(6).toString("hex")}.tmp`);
  try {
    await writeFile(temporary, JSON.stringify({ ...file, version: 1 }, null, 2) + "\n", { mode: 0o600 });
    await chmod(temporary, 0o600);
    await rename(temporary, path);
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
}

const lifetime = (value) => (typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.min(value, 365 * 86_400) : 3600);
export const entryFrom = (tokens, requested = loginScopes) => ({
  accessToken: tokens.access_token,
  refreshToken: tokens.refresh_token,
  expiresAt: new Date(Date.now() + lifetime(tokens.expires_in) * 1000).toISOString(),
  scopes: typeof tokens.scope === "string" && tokens.scope ? tokens.scope.split(" ").filter(Boolean) : requested,
});

export async function storeEntry(origin, entry, path = credentialsPath()) {
  const file = await readCredentials(path);
  file.origins = { ...file.origins, [origin]: entry };
  await writeCredentials(file, path);
}

const sitesPath = (env) => join(dirname(credentialsPath(env)), "sites.json");
async function readSites(env) {
  try {
    const file = JSON.parse(await readFile(sitesPath(env), "utf8"));
    if (Array.isArray(file?.sites)) return file.sites.filter((site) => typeof site === "string" && siteOrigin(site) === site);
  } catch {}
  return [];
}
export async function knownSite(env, origin) {
  if (siteOrigin(origin) !== origin) return false;
  if ((await readSites(env)).includes(origin)) return true;
  try {
    return Boolean((await readCredentials(credentialsPath(env))).origins[origin]);
  } catch {
    return false;
  }
}
export async function noteSite(env, origin) {
  const sites = await readSites(env);
  if (!sites.includes(origin)) await writeCredentials({ sites: [...sites, origin] }, sitesPath(env));
}
