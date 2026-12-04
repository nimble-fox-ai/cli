import { randomBytes, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import { networkInterfaces } from "node:os";
import { extname, relative } from "node:path";
import { runner } from "./capabilities.mjs";
import { heed } from "./claim.mjs";
import { cliError, exitCodes, usageError } from "./errors.mjs";
import { buildContents, buildFolder, leftWords, noGameIn, readManifest, rootPaths } from "./project.mjs";
import { multiplayerOf, soloWords, strayManifest, twoPlayers } from "./multiplayer.mjs";
import { qrText } from "./qr.mjs";
import { columns, printable, rows, valueIndent, wrap, wrapUntrusted } from "./style.mjs";

export const defaultPort = 5170;
const messagePath = "/__nimblefox/message";
const saveMaxBytes = 524_288;
const metaMaxBytes = 1024;
const identifier = /^[A-Za-z0-9-]{8,64}$/;
const boardId = /^[a-z0-9_]{1,64}$/i;
const scopes = new Set(["global", "friends", "around", "week", "today"]);
const listingMaxAgeMs = 1000;

const svgCsp = "default-src 'none'; style-src 'unsafe-inline'; sandbox";
const svgPage = new Set(["document", "iframe", "frame", "object", "embed"]);
const types = {
  ".html": "text/html; charset=utf-8", ".htm": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json",
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif",
  ".svg": "image/svg+xml", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff": "font/woff",
  ".woff2": "font/woff2", ".ttf": "font/ttf", ".otf": "font/otf", ".txt": "text/plain; charset=utf-8",
  ".wasm": "application/wasm", ".map": "application/json",
  ".glb": "model/gltf-binary", ".gltf": "model/gltf+json", ".bin": "application/octet-stream",
};

export function gameCsp(base, parents, wasm = false) {
  return `sandbox allow-scripts allow-pointer-lock; default-src 'none'; script-src ${base} 'unsafe-inline'${wasm ? " 'wasm-unsafe-eval'" : ""}; style-src ${base} 'unsafe-inline'; connect-src ${base}; img-src ${base} data: blob:; media-src ${base} blob:; font-src ${base}; worker-src blob:; frame-src 'none'; object-src 'none'; manifest-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors ${parents.join(" ")}`;
}

const escapeHtml = (text) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function parentPage(gameUrl) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Nimble Fox dev</title>
<link rel="icon" href="data:,">
<style>html,body{margin:0;height:100%;overflow:hidden;background:#000}iframe{position:fixed;inset:0;width:100%;height:100%;border:0;display:block}</style>
</head>
<body>
<iframe id="game" sandbox="allow-scripts allow-pointer-lock" allow="fullscreen; autoplay; gamepad *" allowfullscreen src="${escapeHtml(gameUrl)}"></iframe>
<script>
const frame = document.getElementById("game");
addEventListener("message", async (event) => {
  if (event.source !== frame.contentWindow) return;
  const message = event.data;
  if (!message || typeof message !== "object" || typeof message.type !== "string" || !/^nf:(save|social):/.test(message.type)) return;
  try {
    const response = await fetch(${JSON.stringify(messagePath)}, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(message) });
    const reply = await response.json();
    if (reply) frame.contentWindow.postMessage(reply, "*");
  } catch {}
});
</script>
</body>
</html>
`;
}

export function localPlayer(root) {
  const save = { data: null, schemaVersion: null };
  let lease, seq = 0;
  const pid = randomBytes(13).toString("base64").replace(/[^A-Z2-7]/gi, "").toUpperCase().padEnd(20, "Q").slice(0, 20);
  const boards = new Map();

  function onSave(m) {
    const envelope = { protocol: 1, session: m.session, requestId: m.requestId };
    const refuse = (code) => ({ type: "nf:save:error", ...envelope, code, retryable: false });
    if (m.protocol !== 1) return refuse("UNSUPPORTED_PROTOCOL");
    if (typeof m.session !== "string" || !identifier.test(m.session) || typeof m.requestId !== "string" || !identifier.test(m.requestId)) return refuse("BAD_REQUEST");
    if (m.type === "nf:save:load") {
      lease = randomUUID();
      seq = 0;
      return { type: "nf:save:data", lease, data: save.data, schemaVersion: save.schemaVersion, revision: null, scope: "local", pending: false, maxBytes: saveMaxBytes, ...envelope };
    }
    if (m.type !== "nf:save:write" && m.type !== "nf:save:flush") return refuse("BAD_REQUEST");
    if (typeof m.lease !== "string" || !identifier.test(m.lease)) return refuse("BAD_REQUEST");
    if (m.lease !== lease) return refuse("LEASE");
    if (m.type === "nf:save:write" || ["seq", "schemaVersion", "data"].some((key) => key in m)) {
      const positive = (n) => Number.isSafeInteger(n) && n > 0;
      if (!positive(m.seq) || !positive(m.schemaVersion) || typeof m.data !== "string") return refuse("BAD_REQUEST");
      if (Buffer.byteLength(m.data, "utf8") > saveMaxBytes) return refuse("TOO_LARGE");
      try {
        JSON.parse(m.data);
      } catch {
        return refuse("BAD_JSON");
      }
      if (m.seq <= seq) return refuse("STALE_SEQUENCE");
      seq = m.seq;
      save.data = m.data;
      save.schemaVersion = m.schemaVersion;
    }
    return { type: "nf:save:ack", seq, durable: "local", cloud: "not-applicable", ...envelope };
  }

  function onSocial(m) {
    if (typeof m.requestId !== "string" || !m.requestId) return null;
    const result = (fields) => ({ type: "nf:social:result", protocol: 1, requestId: m.requestId, ...fields });
    const bad = result({ ok: false, code: "BAD_REQUEST" });
    let declared;
    try {
      declared = readManifest(root).social?.leaderboards;
    } catch {}
    const board = Array.isArray(declared) && typeof m.board === "string" && boardId.test(m.board) ? declared.find((b) => b?.id === m.board) : undefined;
    if (!board) return bad;
    const desc = board.order !== "asc";
    const entry = () => {
      const best = boards.get(board.id);
      return best ? { rank: 1, pid, name: "You (local)", score: best.score, meta: best.meta ?? null, you: true } : null;
    };
    if (m.type === "nf:social:submit") {
      if (typeof m.score !== "number" || !Number.isFinite(m.score)) return bad;
      const { min, max } = board.bounds ?? {};
      if ((Number.isFinite(min) && m.score < min) || (Number.isFinite(max) && m.score > max)) return bad;
      if (m.meta !== undefined && m.meta !== null && (typeof m.meta !== "object" || Array.isArray(m.meta) || Buffer.byteLength(JSON.stringify(m.meta)) > metaMaxBytes)) return bad;
      const previous = boards.get(board.id);
      const isBest = !previous || (desc ? m.score > previous.score : m.score < previous.score);
      if (isBest) boards.set(board.id, { score: m.score, meta: m.meta ?? null });
      return result({ ok: true, data: { rank: 1, best: boards.get(board.id).score, isBest } });
    }
    if (m.type === "nf:social:leaderboard") {
      if (!scopes.has(m.scope) || !Number.isInteger(m.count) || m.count < 1 || m.count > 100) return bad;
      const mine = entry();
      return result({ ok: true, data: { entries: mine ? [mine] : [], me: mine } });
    }
    return bad;
  }

  return (message) =>
    message && typeof message === "object" && typeof message.type === "string"
      ? message.type.startsWith("nf:save:")
        ? onSave(message)
        : message.type.startsWith("nf:social:")
          ? onSocial(message)
          : null
      : null;
}

const lanAddresses = () =>
  Object.values(networkInterfaces())
    .flat()
    .filter((address) => address && address.family === "IPv4" && !address.internal)
    .map((address) => address.address);

const listen = (server, port, host) =>
  new Promise((resolve, reject) => {
    const fail = (error) => reject(error);
    server.once("error", fail);
    server.listen(port, host, () => {
      server.off("error", fail);
      resolve(server.address().port);
    });
  });

export const webBase = `/play/local/versions/${randomBytes(16).toString("base64url")}/web/`;
export async function startDev({ root, build, port = defaultPort, lan = false, fixedPort = false }) {
  const host = lan ? "0.0.0.0" : "127.0.0.1";
  const answer = localPlayer(root);
  const lanHosts = lan ? lanAddresses() : [];
  const knownHosts = ["127.0.0.1", "localhost", ...lanHosts];
  let parentPort, gamePort;
  const hostOf = (req, port) => {
    const host = (req.headers.host ?? "").toLowerCase();
    return knownHosts.find((name) => host === `${name}:${port}`);
  };
  const misdirected = (res, port) =>
    res.writeHead(421, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" }).end(`dev answers only at ${knownHosts.map((name) => `http://${name}:${port}/`).join(" and ")}.`);
  const parentOrigins = () => knownHosts.map((name) => `http://${name}:${parentPort}`);
  let listing;
  const listed = () => {
    if (!listing || Date.now() - listing.at > listingMaxAgeMs) {
      const files = buildContents(root, build).then(({ files }) => new Map(files.map((file) => [file.path, file.abs])), () => new Map());
      listing = { at: Date.now(), files };
    }
    return listing.files;
  };

  const parent = createServer(async (req, res) => {
    if (!hostOf(req, parentPort)) return misdirected(res, parentPort);
    const url = new URL(req.url, "http://127.0.0.1");
    if (req.method === "POST" && url.pathname === messagePath) {
      if (!parentOrigins().includes(req.headers.origin ?? "")) return res.writeHead(403).end();
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 2 * saveMaxBytes) return res.writeHead(413).end();
        chunks.push(chunk);
      }
      let message;
      try {
        message = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      } catch {
        return res.writeHead(400).end();
      }
      res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      return res.end(JSON.stringify(answer(message)));
    }
    if (req.method !== "GET" && req.method !== "HEAD") return res.writeHead(405).end();
    if (url.pathname !== "/" && url.pathname !== "/index.html") return res.writeHead(404, { "Content-Type": "text/plain" }).end("Not found. The game is at the next port.");
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "frame-ancestors 'none'", "X-Frame-Options": "DENY", "Referrer-Policy": "no-referrer", "Cross-Origin-Opener-Policy": "same-origin" });
    res.end(req.method === "HEAD" ? undefined : parentPage(`http://${hostOf(req, parentPort)}:${gamePort}${webBase}index.html`));
  });

  const game = createServer(async (req, res) => {
    const host = hostOf(req, gamePort);
    if (!host) return misdirected(res, gamePort);
    const origin = req.headers.origin;
    if (origin !== undefined && origin !== "null" && !parentOrigins().includes(origin))
      return res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", Vary: "Origin" }).end("Refused: dev serves the game only to its own page.");
    const raw = (req.url ?? "/").split("?")[0].split("#")[0];
    const cors = origin === undefined || !raw.startsWith(webBase) ? {} : { "Access-Control-Allow-Origin": origin };
    const notFound = (status = 404) => {
      res.writeHead(status, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", ...cors, Vary: "Origin", "X-Content-Type-Options": "nosniff" });
      res.end(status === 404 ? "File not found in the build folder." : "Refused.");
    };
    if (req.method !== "GET" && req.method !== "HEAD") return notFound(405);
    if (!raw.startsWith("/")) return notFound(400);
    if (!raw.startsWith(webBase)) return notFound();
    const rest = raw.slice(webBase.length);
    let parts;
    try {
      parts = rest.split("/").map((part) => decodeURIComponent(part));
    } catch {
      return notFound(400);
    }
    if (parts.some((part) => part.includes("/") || part.includes("\\") || part === ".." || part === ".")) return notFound(400);
    const path = rest === "" ? "index.html" : parts.join("/");
    const files = await listed();
    const file = files.get(path);
    if (!file) return notFound();
    let info;
    try {
      info = await stat(file);
    } catch {
      return notFound();
    }
    const type = types[extname(file).toLowerCase()] ?? "application/octet-stream";
    const svg = type === "image/svg+xml";
    if (svg && svgPage.has(String(req.headers["sec-fetch-dest"] ?? "").toLowerCase())) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", ...cors, Vary: "Origin, Sec-Fetch-Dest", "X-Content-Type-Options": "nosniff" });
      return res.end("File not found in the build folder.");
    }
    const headers = { "Content-Type": type, "Content-Length": info.size, "Cache-Control": "no-store", Vary: svg ? "Origin, Sec-Fetch-Dest" : "Origin", "X-Content-Type-Options": "nosniff", ...(svg ? { "Content-Security-Policy": svgCsp } : {}) };
    if (type.startsWith("text/html")) {
      const wasm = [...files.keys()].some((name) => name.toLowerCase().endsWith(".wasm"));
      headers["Content-Security-Policy"] = gameCsp(`http://${host}:${gamePort}${webBase}`, parentOrigins(), wasm);
      headers["Referrer-Policy"] = "no-referrer";
      headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()";
    } else {
      Object.assign(headers, cors);
      headers["Cross-Origin-Resource-Policy"] = "cross-origin";
    }
    res.writeHead(200, headers);
    if (req.method === "HEAD") return res.end();
    createReadStream(file).on("error", () => res.destroy()).pipe(res);
  });

  for (let attempt = 0; ; attempt++) {
    const wanted = port === 0 ? 0 : port + attempt * 2;
    try {
      parentPort = await listen(parent, wanted, host);
      try {
        gamePort = await listen(game, port === 0 ? 0 : parentPort + 1, host);
        break;
      } catch (error) {
        await new Promise((resolve) => parent.close(resolve));
        throw error;
      }
    } catch (error) {
      if (error.code !== "EADDRINUSE" || fixedPort || attempt >= 20)
        throw error.code === "EADDRINUSE"
          ? cliError("PORT_IN_USE", `Port ${wanted} or ${wanted + 1} is in use.`, "Choose other ports with --port <n> (dev uses n and n+1).", exitCodes.usage)
          : error;
    }
  }
  const close = () =>
    Promise.all([parent, game].map((server) => new Promise((resolve) => {
      server.closeAllConnections?.();
      server.close(() => resolve());
    })));
  return {
    url: `http://127.0.0.1:${parentPort}/`,
    gameUrl: `http://127.0.0.1:${gamePort}${webBase}`,
    ...(lan && lanHosts.length ? { lanUrl: `http://${lanHosts[0]}:${parentPort}/` } : {}),
    close,
  };
}

export async function dev({ flags, out }) {
  const root = process.cwd();
  const build = buildFolder(root, flags);
  let port = defaultPort;
  if (flags.port !== undefined) {
    port = Number(flags.port);
    if (!Number.isInteger(port) || port < 1 || port > 65534) throw usageError(`--port is a whole number from 1 to 65534, not "${flags.port}".`);
  }
  const { files, warnings, left } = await buildContents(root, build);
  const noGame = noGameIn(root, build, files, "dev");
  if (noGame) throw noGame;
  for (const warning of warnings) out.note(`${out.logUi.color ? out.logUi.bold(out.logUi.warn("!")) : "!"} Skipped: ${printable(warning.message)}`);
  if (left.length) out.note(leftWords(left.map(printable)));
  const rooted = await rootPaths(root, files);
  if (rooted) out.note(`${heed(out.logUi)} ${printable(rooted.error.message)} ${rooted.error.fix}`);
  const server = await startDev({ root, build, port, lan: Boolean(flags.lan), fixedPort: flags.port !== undefined });
  if (flags.lan && !server.lanUrl) out.log("No local network address was found; only this computer can open the game.");
  if (server.lanUrl) out.log("With --lan, anyone on this network can open the game while dev runs.");
  const stopped = new Promise((resolve) => {
    process.once("SIGINT", resolve);
    process.once("SIGTERM", resolve);
  });
  const multiplayer = await multiplayerOf(files);
  const stray = strayManifest(root, build, files);
  if (stray) out.note(`${heed(out.logUi)} ${stray}`);
  const info = { ok: true, url: server.url, gameUrl: server.gameUrl, ...(server.lanUrl ? { lanUrl: server.lanUrl } : {}), ...(multiplayer ? { multiplayer: { played: "solo", message: soloWords } } : {}) };
  if (out.json) out.stdout.write(JSON.stringify(info) + "\n");
  const ui = out.json ? out.logUi : out.ui;
  const narrow = columns(server.gameUrl) > ui.width - valueIndent.length;
  const lines = [
    wrapUntrusted(`${ui.ok} Serving ${build === root ? "this folder" : ui.bold(printable(relative(root, build) || build))}`, ui.width),
    rows(
      [
        ["Player", ui.link(server.url, ui.strong(server.url))],
        ["Game", narrow ? server.gameUrl : `${server.gameUrl} (sandboxed, as in production)`],
        ["Phone", server.lanUrl && `${ui.link(server.lanUrl)} ${ui.dim("(same network)")}`],
      ],
      { width: ui.width, style: ui.dim, links: [server.url, server.gameUrl] },
    ),
    ...(narrow ? [`  ${wrap("(sandboxed, as in production)", ui.width - 2)}`] : []),
    "",
    ...(multiplayer ? [wrap(`${soloWords} ${twoPlayers(runner())}`, ui.width), ""] : []),
    wrap("Ctrl+C stops it; saves and scores are kept in memory until then.", ui.width),
  ];
  if (server.lanUrl) lines.push("", qrText(server.lanUrl, ui).replace(/^/gm, "  "));
  out.say(lines.join("\n"));
  await stopped;
  await server.close();
  if (!out.json && out.ui.live) out.stdout.write(`\r\x1b[2K\n${ui.ok} Stopped ${ui.dim("· saves and scores cleared.")}\n`);
  else await new Promise((resolve) => out.stderr.write("Stopped; saves and scores cleared.\n", resolve));
  return { json: undefined, human: "", done: true };
}
