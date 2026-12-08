import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { bundleRules } from "./bundle.mjs";
import { isChangedFile, openListed, readListed } from "./project.mjs";

export const manifestFile = "multiplayer.json";
export const sdkName = "nimble-multiplayer.js";

export const typesName = "nimble-multiplayer.d.ts";
export const referenceName = "MULTIPLAYER.md";

let packaged;
export function packagedSdk() {
  if (packaged !== undefined) return packaged || undefined;
  packaged = false;
  try {
    const { version, sha256 } = JSON.parse(readFileSync(new URL("../sdk/manifest.json", import.meta.url), "utf8"));
    const bytes = readFileSync(join(fileURLToPath(new URL("../sdk/", import.meta.url)), sdkName));
    if (typeof version === "string" && typeof sha256 === "string" && createHash("sha256").update(bytes).digest("hex") === sha256) packaged = { version, bytes, extras: {} };
  } catch {}
  if (packaged) {
    try {
      packaged.extras = Object.fromEntries([typesName, referenceName].map((name) => [name, readFileSync(join(fileURLToPath(new URL("../sdk/", import.meta.url)), name))]));
    } catch {}
  }
  return packaged || undefined;
}

const sdkMark = "nf:room:hello";
async function bundlesSdk(file, budget) {
  if (!/\.(m?js|html?)$/i.test(file.path)) return false;
  let handle;
  try {
    handle = await openListed(file);
    const { size } = await handle.stat();
    if (size > bundleRules.maxFileBytes || size > budget.left) return false;
    budget.left -= size;
    return (await handle.readFile("latin1")).includes(sdkMark);
  } catch (failure) {
    if (isChangedFile(failure)) throw failure;
    return false;
  } finally {
    await handle?.close();
  }
}

export async function multiplayerOf(files) {
  const file = files.find((each) => each.path === manifestFile);
  if (!file) return undefined;
  let invalid, manifest;
  try {
    manifest = JSON.parse(await readListed(file, "utf8"));
  } catch (error) {
    if (isChangedFile(error)) throw error;
    invalid = error instanceof SyntaxError ? error.message : "it can't be read";
  }
  let sdk = files.find((file) => (file.path === sdkName || file.path.endsWith(`/${sdkName}`)) && file.size > 0)?.path;
  const budget = { left: bundleRules.maxTotalBytes };
  for (const file of sdk ? [] : files)
    if (await bundlesSdk(file, budget)) {
      sdk = file.path;
      break;
    }
  return { invalid, manifest, sdk };
}

export async function callsQuickPlay(files) {
  let left = bundleRules.maxTotalBytes;
  for (const file of files) {
    if (!/\.(m?js|html?)$/i.test(file.path)) continue;
    let handle;
    try {
      handle = await openListed(file);
      const { size } = await handle.stat();
      if (size > bundleRules.maxFileBytes || size > left) continue;
      left -= size;
      if (/\.quickPlay\s*\(/.test(await handle.readFile("latin1"))) return true;
    } catch (failure) {
      if (isChangedFile(failure)) throw failure;
    } finally {
      await handle?.close();
    }
  }
  return false;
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

export const soloWords = "No room runs on this computer, so here the game plays alone (the SDK says no room is available); rooms run on its Nimble Fox page.";
export const roomsWords = (url) => `Rooms run on this computer: each browser tab that opens ${url} is a player of its own, so open it in two tabs to play together (a new tab is another player; a duplicated tab is the same one), switching between them, since a tab in the background waits until it is shown. As each room opens, dev prints its invite link, ${url}?room=<code>: open it in a new tab for a second player in that room. The game's invite links open here too.`;
export const inviteWords = (link, code, lanLink) =>
  `Rooms: room ${code} is open; for a second player, open ${link} in a new tab${lanLink ? `, or ${lanLink} on another device on this network` : ""}.`;
export const twoPlayers = (cli) => `To play together, run ${cli} deploy, then open the play link in two browser sessions, such as a normal and a private window.`;
export const inviteOnlineWords = "Online: open the play link in two browser sessions, such as a normal and a private window, and bring the second into the first's room by the invite link the game gives.";
export const onlineWords = "Online: open the play link in two browser sessions, such as a normal and a private window, to play together. Quick play, as in init --multiplayer's starter, seats everyone from the play link in the game's shared room, strangers too; the game's invite link brings a specific friend. For an invite-only game, make private rooms with mp.createRoom in place of quick play.";

export const exampleJson = `{
  "format": 1,
  "sdk": "2.0.0",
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
canvas{display:block;width:100%;height:100%;touch-action:none}#status{position:fixed;left:12px;top:10px}
button{font:inherit;border:0;border-radius:8px;background:#54a0ff;color:#10131a;cursor:pointer;min-height:40px;padding:0 14px}
#invite{position:fixed;left:12px;right:12px;top:40px;display:flex;flex-wrap:wrap;gap:8px;align-items:center}#link{overflow-wrap:anywhere}
[hidden]{display:none!important}</style>
</head>
<body>
<canvas id="screen"></canvas><div id="status">Connecting…</div>
<div id="invite" hidden><button id="copy">Copy invite link</button> <button id="share" hidden>Share</button> <span id="link"></span></div>
<script type="module" src="src/main.js"></script>
</body>
</html>
`;

export const exampleMain = `import { mp, room } from "../nimble-multiplayer.js";

const $ = (id) => document.getElementById(id);
const canvas = $("screen"), ctx = canvas.getContext("2d"), status = $("status");
const colors = ["#ff9f43", "#54a0ff", "#1dd1a1", "#ff6b6b", "#feca57", "#5f27cd", "#48dbfb", "#ff9ff3", "#c8d6e5", "#10ac84", "#ee5253", "#f368e0"];
const me = { x: 0.5, y: 0.5 };   // positions are fractions of the screen, so every size agrees
const keys = new Set();
let seated = false, shown = false;

canvas.addEventListener("pointermove", (e) => { me.x = e.clientX / canvas.clientWidth; me.y = e.clientY / canvas.clientHeight; });
addEventListener("keydown", (e) => keys.add(e.key));
addEventListener("keyup", (e) => keys.delete(e.key));

room.on("ready", () => {
  seated = true;
  $("invite").hidden = false;
  $("share").hidden = !navigator.share;   // the device's share sheet, on phones
});
room.on("closed", (reason) => { seated = false; $("invite").hidden = true; status.textContent = \`Room closed (\${reason}).\`; });
// The invite link brings a specific friend straight to this room.
$("copy").addEventListener("click", async () => {
  const { copied, url } = await room.copyInvite();
  $("link").textContent = copied ? \`Copied: \${url}\` : url;
});
$("share").addEventListener("click", () => room.shareInvite({ text: "Play Dots with me!" }).catch(() => {}));

function frame() {
  const w = (canvas.width = canvas.clientWidth), h = (canvas.height = canvas.clientHeight);
  me.x = Math.min(1, Math.max(0, me.x + ((keys.has("ArrowRight") ? 1 : 0) - (keys.has("ArrowLeft") ? 1 : 0)) * 0.01));
  me.y = Math.min(1, Math.max(0, me.y + ((keys.has("ArrowDown") ? 1 : 0) - (keys.has("ArrowUp") ? 1 : 0)) * 0.01));
  ctx.fillStyle = "#10131a";
  ctx.fillRect(0, 0, w, h);
  const dot = (p, color) => { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(p.x * w, p.y * h, 18, 0, Math.PI * 2); ctx.fill(); };
  if (seated) {
    room.setMine({ x: me.x, y: me.y });          // sent at most every 50 ms; the others get it as "state"
    for (const player of room.players) {
      const p = player.isMe ? me : room.getState(player.id);
      if (p && typeof p.x === "number") dot(p, colors[player.color % colors.length]);
    }
    status.textContent = \`\${room.players.length} playing\`;
  } else dot(me, colors[0]);
  if (!shown) { shown = true; mp.loaded(); }   // it shows: Nimble Fox's page lets the pointer and keys in
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Everyone who opens the play link meets in the game's shared room, strangers too: quick play fills the mode's public
// room first and opens a new one when it is full. An invite link joins its own room. For an invite-only game, call
// mp.createRoom({ mode: "play" }) in place of quick play: a private room, which only its invite link reaches.
const session = await mp.init();   // within 3 s: whether rooms work here, and the invite this page was opened with
if (!session.available) status.textContent = "Playing alone.";
else {
  const invited = session.launch?.room;
  const quick = () => mp.quickPlay({ mode: "play" });
  (invited ? mp.joinRoom(invited).catch(quick) : quick()).catch((e) => { status.textContent = e.message; });
}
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

const referenceLine = `- \`${referenceName}\` is the SDK's reference, every call by task with examples, and \`${typesName}\` its typings: read them before using more of the SDK.
`;

export const agentsSection = (cli, sdk, reference = false) => `
## Multiplayer
This game plays online in real-time rooms on its Nimble Fox page; it needs no server code.
${reference ? referenceLine : ""}- \`multiplayer.json\` names the room modes, and stays beside \`index.html\` in the build (with Vite, put it in \`public/\` so the build copies it). \`nimble-multiplayer.js\` is the multiplayer SDK, which \`src/main.js\` imports; leave it as it is.
- The game finds its own room: the page draws no lobby. \`mp.init()\` says whether rooms work here (\`available\`). Where they do, the game joins the room of the invite link it was opened with (\`launch.room\`, with \`mp.joinRoom(code)\`), else quick play seats it (\`mp.quickPlay({ mode })\`) in the game's shared room: the mode's public room with a free seat, or a new one when it is full, so everyone from the play link meets, strangers too. Its Copy invite link button (\`room.copyInvite()\`) and, on phones, Share (\`room.shareInvite()\`) bring a specific friend to this room.
- To make the game invite-only, call \`mp.createRoom({ mode })\` from a button such as Play online in place of quick play: a private room, which quick play never fills and only its invite link (\`room.inviteUrl\`) reaches.
- \`ready\` says it is joined, \`room.players\` lists the players, \`room.setMine(value)\` shares this player's state and \`room.getState(id)\` reads another's.
${sdkAtLeast(sdk, "1.1.0") ? endMatchLine : ""}- \`${cli} dev\` plays the game in rooms on this computer: each browser tab that opens its page is a player, so two tabs play together. \`${cli} test\` plays two copies of it together there, as people would (in a stand-in browser where Chrome isn't found), and fails if one never joins, never sends its state or the rooms don't pass it to the others' connections; with \`--players 1\` it plays solo, where \`mp.init()\` answers \`available: false\`. Keep the game playable alone.
- \`${cli} deploy\` turns online play on for the game. To play together, open its play link in two browser sessions, such as a normal and a private window: one browser's windows are one player. Both meet in the same room; a friend elsewhere opens the invite link the game copies.
- \`${cli} multiplayer status\` says whether the game plays online; \`${cli} multiplayer off\` turns its online play off, and it stays off over new releases until \`${cli} multiplayer on\`.
- The game calls \`mp.loaded()\` after its first frame, which posts \`nimble-loaded\` to its page, so the page lets the pointer and keys in.
`;
