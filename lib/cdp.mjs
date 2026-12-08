import { spawn } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { delimiter, join, posix, win32 } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

export const chromeNames = ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "chrome"];

const isFile = (path) => {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
};
const macApps = ["Google Chrome.app/Contents/MacOS/Google Chrome", "Chromium.app/Contents/MacOS/Chromium"];
export function installPaths(platform = process.platform, env = process.env, root = "") {
  if (platform === "darwin") {
    const folders = [posix.join(root || "/", "Applications"), ...(posix.isAbsolute(env.HOME ?? "") ? [posix.join(env.HOME, "Applications")] : [])];
    return folders.flatMap((folder) => macApps.map((app) => posix.join(folder, app)));
  }
  if (platform === "win32")
    return [env.ProgramFiles, env["ProgramFiles(x86)"], env.LOCALAPPDATA].filter((base) => base && win32.isAbsolute(base)).map((base) => win32.join(base, "Google", "Chrome", "Application", "chrome.exe"));
  return [];
}
export function findChrome(env = process.env, { platform = process.platform, root = "" } = {}) {
  for (const name of ["NIMBLEFOX_CHROME", "CHROME_BIN"]) if (env[name] && isFile(env[name])) return env[name];
  for (const folder of (env.PATH ?? "").split(delimiter))
    for (const name of chromeNames) if (folder && existsSync(join(folder, name)) && isFile(join(folder, name))) return join(folder, name);
  return installPaths(platform, env, root).find(isFile);
}

export const webrtcPolicy = "disable_non_proxied_udp";
export const startTimeoutMs = 20_000;
export const offlineArgs = (proxy) => [
  "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1",
  `--proxy-server=${proxy}`,
  "--proxy-bypass-list=<-loopback>;localhost;127.0.0.1/8;[::1]",
  `--webrtc-ip-handling-policy=${webrtcPolicy}`,
  "--disable-background-networking", "--disable-component-update", "--disable-sync", "--no-pings",
  "--disable-domain-reliability", "--no-first-run", "--no-default-browser-check", "--metrics-recording-only",
  "--disable-client-side-phishing-detection", "--disable-breakpad",
  "--disable-features=Translate,MediaRouter,OptimizationHints,PushMessaging,AutofillServerCommunication,CertificateTransparencyComponentUpdater,InterestFeedContentSuggestions,DialMediaRouteProvider",
];

export const profilePreferences = { webrtc: { ip_handling_policy: webrtcPolicy, multiple_routes_enabled: false, nonproxied_udp_enabled: false } };
export const profileLocalState = { dns_over_https: { mode: "off" } };

export async function blackHole() {
  const server = createServer((socket) => {
    socket.on("error", () => {});
    socket.destroy();
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  return { address: `127.0.0.1:${server.address().port}`, close: () => new Promise((resolve) => server.close(() => resolve())) };
}

export const chromeSandboxArgs = ({ env = process.env, uid } = {}) =>
  uid === 0 || env.NIMBLEFOX_CHROME_NO_SANDBOX === "1" ? ["--no-sandbox"] : [];

const chromeReason = (stderr) => {
  const lines = stderr.split("\n").map((line) => line.trim()).filter(Boolean);
  const line = lines.find((one) => /No usable sandbox/i.test(one)) ?? lines.findLast((one) => /:(FATAL|ERROR):/.test(one));
  if (!line) return undefined;
  const said = line.replace(/^\[[^\]]*\]\s*/, "");
  return said.length > 300 ? `${said.slice(0, 299)}…` : said;
};

export async function launchChrome(path) {
  const profile = await mkdtemp(join(tmpdir(), "nimblefox-chrome-"));
  let proxy;
  const cleanUp = async () => {
    await proxy?.close();
    await rm(profile, { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
  };
  try {
    await mkdir(join(profile, "Default"));
    await writeFile(join(profile, "Default", "Preferences"), JSON.stringify(profilePreferences));
    await writeFile(join(profile, "Local State"), JSON.stringify(profileLocalState));
    proxy = await blackHole();
  } catch (failure) {
    await cleanUp();
    throw failure;
  }
  const args = [
    "--headless=new", "--remote-debugging-pipe", `--user-data-dir=${profile}`,
    ...offlineArgs(proxy.address),
    "--disable-extensions", "--disable-default-apps",
    "--mute-audio", "--hide-scrollbars", "--use-angle=swiftshader", "--enable-unsafe-swiftshader",
    "--password-store=basic", "--use-mock-keychain",
    ...chromeSandboxArgs({ uid: process.getuid?.() }),
    "about:blank",
  ];
  const child = spawn(path, args, { stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"] });
  let stderr = "";
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (chunk) => {
    stderr = (stderr + chunk).slice(-16_384);
  });
  const exited = new Promise((resolve) => child.once("exit", resolve));
  const spawned = await new Promise((resolve) => {
    child.once("spawn", () => resolve(true));
    child.once("error", () => resolve(false));
  });
  if (!spawned) {
    await cleanUp();
    throw new Error(`${path} didn't start`);
  }
  const writer = child.stdio[3];
  const reader = child.stdio[4];
  let id = 0;
  const pending = new Map();
  const listeners = new Set();
  let buffer = "";
  reader.setEncoding("utf8");
  reader.on("data", (chunk) => {
    buffer += chunk;
    for (let end = buffer.indexOf("\0"); end >= 0; end = buffer.indexOf("\0")) {
      const text = buffer.slice(0, end);
      buffer = buffer.slice(end + 1);
      let message;
      try {
        message = JSON.parse(text);
      } catch {
        continue;
      }
      if (message.id !== undefined && pending.has(message.id)) {
        const { resolve, reject } = pending.get(message.id);
        pending.delete(message.id);
        if (message.error) reject(new Error(message.error.message));
        else resolve(message.result);
      } else if (message.method) for (const listener of listeners) listener(message);
    }
  });
  const closed = () => {
    for (const { reject } of pending.values()) reject(new Error("Chrome closed"));
    pending.clear();
  };
  reader.on("close", closed);
  writer.on("error", () => {});
  child.on("exit", closed);

  const send = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      if (child.exitCode !== null) return reject(new Error("Chrome closed"));
      const message = { id: ++id, method, params, ...(sessionId ? { sessionId } : {}) };
      pending.set(message.id, { resolve, reject });
      writer.write(JSON.stringify(message) + "\0");
    });
  let version;
  try {
    version = await Promise.race([send("Browser.getVersion"), delay(startTimeoutMs).then(() => undefined)]);
  } catch {}
  if (!version) {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill("SIGKILL");
      await Promise.race([exited, delay(3000)]);
    }
    await cleanUp();
    const reason = chromeReason(stderr);
    const failure = new Error(
      `${child.exitCode !== null ? `${path} exited (${child.exitCode}) before it answered on the DevTools pipe` : `${path} didn't answer on the DevTools pipe`}${reason ? `. Chrome said: ${reason}` : ""}`,
    );
    failure.sandbox = /No usable sandbox/i.test(stderr);
    throw failure;
  }
  return {
    version: version.product,
    send,
    on(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async close() {
      await Promise.race([send("Browser.close").catch(() => {}), delay(3000)]);
      await Promise.race([exited, delay(3000)]);
      if (child.exitCode === null && child.signalCode === null) {
        child.kill("SIGKILL");
        await Promise.race([exited, delay(3000)]);
      }
      await cleanUp();
    },
  };
}
