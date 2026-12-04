import { spawn } from "node:child_process";

const openers = {
  darwin: (url) => ["open", [url]],
  win32: (url) => ["rundll32", ["url.dll,FileProtocolHandler", url]],
};
const opener = (platform, url) => (openers[platform] ?? ((u) => ["xdg-open", [u]]))(url);

function detached(command, args, options) {
  const child = spawn(command, args, options);
  child.on("error", () => {});
  child.unref();
}

export async function openUrl(url, { origin, platform = process.platform, launch = detached } = {}) {
  let parsed, chosen;
  try {
    parsed = new URL(url);
    chosen = new URL(origin).origin;
  } catch {
    return false;
  }
  if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password || parsed.origin !== chosen) return false;
  const [command, args] = opener(platform, parsed.href);
  try {
    await launch(command, args, { stdio: "ignore", detached: true, shell: false, windowsHide: true });
    return true;
  } catch {
    return false;
  }
}
