import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { bundleRules } from "./bundle.mjs";

export const manifestFile = "multiplayer.json";
export const sdkName = "nimble-multiplayer.js";

let packaged;
export function packagedSdk() {
  if (packaged !== undefined) return packaged || undefined;
  packaged = false;
  try {
    const { version, sha256 } = JSON.parse(readFileSync(new URL("../sdk/manifest.json", import.meta.url), "utf8"));
    const bytes = readFileSync(new URL(`../sdk/${sdkName}`, import.meta.url));
    if (typeof version === "string" && typeof sha256 === "string" && createHash("sha256").update(bytes).digest("hex") === sha256) packaged = { version, bytes };
  } catch {}
  return packaged || undefined;
}

const sdkMark = "nf:room:hello";
async function bundlesSdk(file, budget) {
  if (!/\.(m?js|html?)$/i.test(file.path)) return false;
  try {
    const { size } = await stat(file.abs);
    if (size > bundleRules.maxFileBytes || size > budget.left) return false;
    budget.left -= size;
    return (await readFile(file.abs, "latin1")).includes(sdkMark);
  } catch {
    return false;
  }
}

export async function multiplayerOf(files) {
  const manifest = files.find((file) => file.path === manifestFile);
  if (!manifest) return undefined;
  let invalid;
  try {
    JSON.parse(await readFile(manifest.abs, "utf8"));
  } catch (error) {
    invalid = error instanceof SyntaxError ? error.message : "it can't be read";
  }
  let sdk = files.find((file) => (file.path === sdkName || file.path.endsWith(`/${sdkName}`)) && file.size > 0)?.path;
  const budget = { left: bundleRules.maxTotalBytes };
  for (const file of sdk ? [] : files)
    if (await bundlesSdk(file, budget)) {
      sdk = file.path;
      break;
    }
  return { invalid, sdk };
}

export const strayManifest = (root, build, files) =>
  build !== root && existsSync(join(root, manifestFile)) && !files.some((file) => file.path === manifestFile)
    ? `${manifestFile} is in the project's folder but not in the build, so the game plays alone; put it where the build copies it to the build's root (public/, with Vite).`
    : undefined;

export function multiplayerIssues(found, rerun = "then run nimblefox test again") {
  if (!found) return [];
  const issues = [];
  if (found.invalid !== undefined)
    issues.push({ code: "MANIFEST_INVALID", message: `${manifestFile} isn't valid JSON: ${found.invalid}.`, fix: `Make ${manifestFile} valid JSON, as the multiplayer page of the site's docs shows it, ${rerun}.`, file: manifestFile });
  if (!found.sdk)
    issues.push({
      code: "MISSING_SDK",
      message: `The build has ${manifestFile} but no ${sdkName}, the multiplayer SDK its game imports.`,
      fix: `Save ${sdkName}, the SDK the multiplayer page of the site's docs links, beside index.html in the build and import it with a relative path, ${rerun}.`,
      file: sdkName,
    });
  return issues;
}

export const soloWords = "No room runs on this computer, so here the game plays alone (the SDK raises solo); rooms run on its Nimble Fox page.";
export const twoPlayers = (cli) => `To play together, run ${cli} deploy, then open the play link in two browser sessions, such as a normal and a private window.`;

export const exampleJson = `{
  "format": 1,
  "sdk": "1.0.0",
  "architecture": "sync",
  "solo": "solo",
  "modes": [{ "id": "play", "architecture": "sync", "minPlayers": 1, "maxPlayers": 8, "label": "Play" }]
}
`;

export const exampleIndex = (title) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${title}</title>
<style>html,body{margin:0;height:100%;overflow:hidden;background:#10131a;color:#c9d1e0;font:16px system-ui,sans-serif}
canvas{display:block;width:100%;height:100%;touch-action:none}#status{position:fixed;left:12px;top:10px}</style>
</head>
<body>
<canvas id="screen"></canvas><div id="status">Connecting…</div>
<script type="module" src="src/main.js"></script>
</body>
</html>
`;

export const exampleMain = `import { room } from "../nimble-multiplayer.js";

const canvas = document.getElementById("screen"), ctx = canvas.getContext("2d"), status = document.getElementById("status");
const colors = ["#ff9f43", "#54a0ff", "#1dd1a1", "#ff6b6b", "#feca57", "#5f27cd", "#48dbfb", "#ff9ff3", "#c8d6e5", "#10ac84", "#ee5253", "#f368e0"];
const me = { x: 0.5, y: 0.5 };   // positions are fractions of the screen, so every size agrees
const keys = new Set();
let online = false, shown = false;

canvas.addEventListener("pointermove", (e) => { me.x = e.clientX / canvas.clientWidth; me.y = e.clientY / canvas.clientHeight; });
addEventListener("keydown", (e) => keys.add(e.key));
addEventListener("keyup", (e) => keys.delete(e.key));

room.on("ready", () => { online = true; });
room.on("solo", () => { status.textContent = "Playing alone."; });
room.on("closed", (reason) => { online = false; status.textContent = \`Room closed (\${reason}).\`; });

function frame() {
  const w = (canvas.width = canvas.clientWidth), h = (canvas.height = canvas.clientHeight);
  me.x = Math.min(1, Math.max(0, me.x + ((keys.has("ArrowRight") ? 1 : 0) - (keys.has("ArrowLeft") ? 1 : 0)) * 0.01));
  me.y = Math.min(1, Math.max(0, me.y + ((keys.has("ArrowDown") ? 1 : 0) - (keys.has("ArrowUp") ? 1 : 0)) * 0.01));
  ctx.fillStyle = "#10131a";
  ctx.fillRect(0, 0, w, h);
  const dot = (p, color) => { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(p.x * w, p.y * h, 18, 0, Math.PI * 2); ctx.fill(); };
  if (online) {
    room.setMine({ x: me.x, y: me.y });          // sent at most every 50 ms; the others get it as "state"
    for (const player of room.players) {
      const p = player.isMe ? me : room.getState(player.id);
      if (p && typeof p.x === "number") dot(p, colors[player.color % colors.length]);
    }
    status.textContent = \`\${room.players.length} playing\`;
  } else dot(me, colors[0]);
  if (!shown) { shown = true; parent.postMessage({ type: "nimble-loaded" }, "*"); }   // it shows: Nimble Fox's page lets the pointer and keys in
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
room.connect({ mode: "play" });
`;

function sdkAtLeast(version, least) {
  const dash = version.indexOf("-");
  const have = (dash < 0 ? version : version.slice(0, dash)).split(".").map(Number);
  const want = least.split(".").map(Number);
  for (let at = 0; at < 3; at++) if (have[at] !== want[at]) return have[at] > want[at];
  return dash < 0;
}

const endMatchLine = `- The host's game ends a match with \`room.endMatch({ winner, scores })\`: winner a player id, scores by player id, both optional. Only the host's call counts; another player's is ignored. \`room.on("match", (m) => …)\` gives \`m.phase\`, \`"started"\` or \`"over"\`, and when over \`m.standings\`, \`[{pid, rank, score?}]\` by rank.
`;

export const agentsSection = (cli, sdk) => `
## Multiplayer
This game plays online in real-time rooms on its Nimble Fox page; it needs no server code.
- \`multiplayer.json\` names the room modes, and stays beside \`index.html\` in the build (with Vite, put it in \`public/\` so the build copies it). \`nimble-multiplayer.js\` is the multiplayer SDK, which \`src/main.js\` imports; leave it as it is.
- \`room.connect({ mode })\` joins the room the page's lobby opens; \`ready\` says it is joined, \`room.players\` lists the players, \`room.setMine(value)\` shares this player's state and \`room.getState(id)\` reads another's.
${sdkAtLeast(sdk, "1.1.0") ? endMatchLine : ""}- \`${cli} dev\` and \`${cli} test\` have no room, so the SDK raises \`solo\` and the game plays alone. Keep the game playable alone.
- \`${cli} deploy\` turns online play on for the game. To play together, open its play link in two browser sessions, such as a normal and a private window: one browser's windows are one player.
- The game posts \`nimble-loaded\` to its page after its first frame, so the page lets the pointer and keys in.
`;
