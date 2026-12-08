import { randomBytes, randomUUID } from "node:crypto";
import { linkSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { networkInterfaces } from "node:os";
import { extname, join, relative } from "node:path";
import { pipeline } from "node:stream";
import { runner } from "./capabilities.mjs";
import { heed } from "./claim.mjs";
import { cliError, exitCodes, usageError } from "./errors.mjs";
import { buildContents, buildFolder, isChangedFile, leftWords, noGameIn, openListed, readManifest, refuseConfigInBuild, rootPaths, warningLine } from "./project.mjs";
import { inviteWords, manifestFile, multiplayerIssues, multiplayerOf, roomsWords, strayManifest } from "./multiplayer.mjs";
import { qrText } from "./qr.mjs";
import { entryAt, entryScripts, isStorageSave, isStorageSession, keptBridgeStorageScript, keptStorageScript, memoryEntryScripts, usesLocalStorage } from "./storage-shim.mjs";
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

const answerScript = `const frame = document.getElementById("game");
addEventListener("message", async (event) => {
  if (event.source !== frame.contentWindow) return;
  const message = event.data;
  if (!message || typeof message !== "object" || typeof message.type !== "string" || !/^nf:(save|social):/.test(message.type)) return;
  try {
    const response = await fetch(${JSON.stringify(messagePath)}, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(message) });
    const reply = await response.json();
    if (reply) frame.contentWindow.postMessage(reply, "*");
  } catch {}
});`;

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
${answerScript}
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
      const shims = !isStorageSession(m.session) && save.data !== null && isStorageSave(save.data);
      return { type: "nf:save:data", lease, data: shims ? null : save.data, schemaVersion: shims ? null : save.schemaVersion, revision: null, scope: "local", pending: false, maxBytes: saveMaxBytes, ...envelope };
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

  const answer = (message) =>
    message && typeof message === "object" && typeof message.type === "string"
      ? message.type.startsWith("nf:save:")
        ? onSave(message)
        : message.type.startsWith("nf:social:")
          ? onSocial(message)
          : null
      : null;
  answer.kept = () => (save.data !== null && isStorageSave(save.data) ? JSON.parse(save.data).items : {});
  return answer;
}

const lanAddresses = () =>
  Object.values(networkInterfaces())
    .flat()
    .filter((address) => address && address.family === "IPv4" && !address.internal)
    .map((address) => address.address);

async function keepsStorage(listed) {
  try {
    return await usesLocalStorage(await listed());
  } catch (failure) {
    if (!isChangedFile(failure)) throw failure;
    return usesLocalStorage(await listed(true)).catch((again) => {
      if (isChangedFile(again)) return false;
      throw again;
    });
  }
}

function listingOf(root, build) {
  let listing;
  return (fresh) => {
    if (fresh || !listing || Date.now() - listing.at > listingMaxAgeMs) {
      const files = buildContents(root, build).then(
        ({ files }) => new Map(files.map((file) => [file.path, file])),
        () => {
          if (listing?.files === files) listing = undefined;
          return new Map();
        },
      );
      listing = { at: Date.now(), files };
    }
    return listing.files;
  };
}

async function answerPost(req, res, origins, answer) {
  if (!origins.includes(req.headers.origin ?? "")) return res.writeHead(403).end();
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
  res.end(JSON.stringify(answer(message)));
}

const pageHeaders = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "frame-ancestors 'none'", "X-Frame-Options": "DENY", "Referrer-Policy": "no-referrer", "Cross-Origin-Opener-Policy": "same-origin" };

const pathOf = (target) => {
  try {
    const url = new URL(target ?? "/", "http://dev");
    return url.origin === "http://dev" ? url : undefined;
  } catch {
    return undefined;
  }
};
const badPath = (res) => res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" }).end("Bad path.");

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
  const listed = listingOf(root, build);

  const parent = createServer(async (req, res) => {
    if (!hostOf(req, parentPort)) return misdirected(res, parentPort);
    const url = pathOf(req.url);
    if (!url) return badPath(res);
    if (req.method === "POST" && url.pathname === messagePath) return answerPost(req, res, parentOrigins(), answer);
    if (req.method !== "GET" && req.method !== "HEAD") return res.writeHead(405).end();
    if (url.pathname !== "/" && url.pathname !== "/index.html") return res.writeHead(404, { "Content-Type": "text/plain" }).end("Not found. The game is at the next port.");
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", ...pageHeaders });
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
    let files, file, handle, info;
    for (const fresh of [false, true]) {
      files = await listed(fresh);
      file = files.get(path);
      if (!file) return notFound();
      try {
        handle = await openListed(file);
        info = await handle.stat();
        break;
      } catch (failure) {
        await handle?.close();
        handle = undefined;
        if (fresh || !isChangedFile(failure)) return notFound();
      }
    }
    const type = types[extname(file.abs).toLowerCase()] ?? "application/octet-stream";
    const svg = type === "image/svg+xml";
    if (svg && svgPage.has(String(req.headers["sec-fetch-dest"] ?? "").toLowerCase())) {
      await handle.close();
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
    if (path === "index.html") {
      let bytes;
      try {
        bytes = await handle.readFile();
      } catch {
        return notFound();
      } finally {
        await handle.close();
      }
      const at = entryAt(bytes);
      const scripts = (await keepsStorage(listed)) ? entryScripts : memoryEntryScripts;
      const body = at === undefined ? bytes : Buffer.concat([bytes.subarray(0, at), Buffer.from(scripts), bytes.subarray(at)]);
      headers["Content-Length"] = body.byteLength;
      res.writeHead(200, headers);
      return res.end(req.method === "HEAD" ? undefined : body);
    }
    res.writeHead(200, headers);
    if (req.method === "HEAD") {
      await handle.close();
      return res.end();
    }
    if (res.destroyed) return handle.close();
    const stream = handle.createReadStream();
    try {
      pipeline(stream, res, () => {});
    } catch {
      stream.destroy();
    }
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
    kept: answer.kept,
    ...(lan && lanHosts.length ? { lanUrl: `http://${lanHosts[0]}:${parentPort}/` } : {}),
    close,
  };
}

export async function manifestRefusal(found, command = "dev") {
  const fix = `Fix ${manifestFile} as the multiplayer page of the site's docs shows it, then run ${runner()} ${command} again.`;
  const [notJson] = multiplayerIssues(found).filter((issue) => issue.code === "MANIFEST_INVALID");
  if (notJson) return cliError("MANIFEST_INVALID", notJson.message, fix, exitCodes.validation, { where: { file: manifestFile } });
  const { validateManifest } = await import("./dev-rooms.mjs");
  const { errors } = validateManifest(found.manifest, { filter: () => undefined });
  if (!errors.length) return undefined;
  const named = errors.map(({ path, code }) => `${path || manifestFile} (${code})`);
  return cliError("MANIFEST_INVALID", `${manifestFile} isn't valid: ${named.join("; ")}.`, fix, exitCodes.validation, { where: { file: manifestFile, ...(errors[0].path ? { field: errors[0].path } : {}) } });
}

export async function startRooms({ root, build, port = defaultPort, lan = false, fixedPort = false, state, log, invite, lockToken }) {
  const { startDevRooms } = await import("./dev-rooms.mjs");
  const answer = localPlayer(root);
  const lanHosts = lan ? lanAddresses() : [];
  const knownHosts = ["127.0.0.1", "localhost", ...lanHosts];
  const listed = listingOf(root, build);
  let roomsPort;
  const origins = () => knownHosts.map((name) => `http://${name}:${roomsPort}`);
  const request = (req, res) => {
    const host = (req.headers.host ?? "").toLowerCase();
    if (!knownHosts.some((name) => host === `${name}:${roomsPort}`)) {
      res.writeHead(421, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" }).end(`dev answers only at ${knownHosts.map((name) => `http://${name}:${roomsPort}/`).join(" and ")}.`);
      return true;
    }
    const url = pathOf(req.url);
    if (!url) {
      badPath(res);
      return true;
    }
    const path = url.pathname;
    const origin = req.headers.origin;
    if (path.startsWith(webBase) && origin !== undefined && origin !== "null" && !origins().includes(origin)) {
      res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", Vary: "Origin" }).end("Refused: dev serves the game only to its own page.");
      return true;
    }
    if (path === "/") for (const [name, value] of Object.entries(pageHeaders)) res.setHeader(name, value);
    if (lockToken && req.method === "GET" && path === lockPath) {
      res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" }).end(lockToken);
      return true;
    }
    if (req.method !== "POST" || path !== messagePath) return false;
    answerPost(req, res, origins(), answer).catch(() => res.destroy());
    return true;
  };
  const options = {
    game: build,
    gamePath: webBase,
    host: lan ? "0.0.0.0" : "127.0.0.1",
    ...(state ? { data: state } : {}),
    log,
    ...(invite ? { invite } : {}),
    request,
    file: async (path) => (await listed()).get(path)?.abs,
    entry: async () =>
      (await keepsStorage(listed)) ? { before: `<script>{${keptBridgeStorageScript}}</script>`, after: `<script>${keptStorageScript}</script>` } : { before: memoryEntryScripts },
    pageScript: answerScript,
  };
  let rooms;
  for (let attempt = 0; ; attempt++) {
    roomsPort = port + attempt * 2;
    try {
      rooms = await startDevRooms({ ...options, port: roomsPort });
      roomsPort = rooms.port;
      break;
    } catch (error) {
      if (error.code !== "EADDRINUSE" || fixedPort || attempt >= 20)
        throw error.code === "EADDRINUSE" ? portInUse(roomsPort) : error;
    }
  }
  return {
    url: rooms.url,
    gameUrl: new URL(webBase, rooms.url).href,
    ...(lan && lanHosts.length ? { lanUrl: `http://${lanHosts[0]}:${rooms.port}/` } : {}),
    close: () => rooms.close(),
    inspect: (roomId) => rooms.inspect(roomId),
    pidOf: (player) => rooms.pidOf(player),
  };
}

const lockPath = "/__nimblefox/dev-lock";
async function lockWorlds(state) {
  mkdirSync(state, { recursive: true });
  const path = join(state, "dev.lock");
  const token = randomBytes(16).toString("base64url");
  const draft = `${path}.${process.pid}`;
  const write = (url) => {
    rmSync(draft, { force: true });
    writeFileSync(draft, JSON.stringify({ pid: process.pid, token, ...(url ? { url } : {}) }) + "\n", { flag: "wx" });
  };
  for (let attempt = 0; ; attempt++) {
    write();
    try {
      linkSync(draft, path);
      break;
    } catch (error) {
      if (error.code !== "EEXIST" || attempt > 0) throw error;
      let held, age = Infinity;
      try {
        held = JSON.parse(readFileSync(path, "utf8"));
        age = Date.now() - statSync(path).mtimeMs;
      } catch {}
      if (Number.isInteger(held?.pid) && held.pid !== process.pid && running(held.pid) && (held.url ? await answers(held) : age < 30_000)) {
        throw cliError(
          "DEV_RUNNING",
          `dev already plays this project's servers (pid ${held.pid}${held.url ? ` at ${held.url}` : ""}); a second run would save over its worlds.`,
          `Open ${held.url ?? "that run's URL"}, or stop that run (Ctrl+C where it runs), then run ${runner()} dev again. If no dev run is left on this project, delete .nimblefox/dev-rooms/dev.lock.`,
          exitCodes.usage,
          { where: { file: ".nimblefox/dev-rooms/dev.lock" } },
        );
      }
      rmSync(path, { force: true });
    } finally {
      rmSync(draft, { force: true });
    }
  }
  return {
    token,
    at(url) {
      write(url);
      renameSync(draft, path);
    },
    release() {
      try {
        if (JSON.parse(readFileSync(path, "utf8")).token === token) unlinkSync(path);
      } catch {}
    },
  };
}
async function answers({ url, token }) {
  try {
    const at = new URL(lockPath, url);
    if (at.protocol !== "http:" || !["127.0.0.1", "localhost"].includes(at.hostname) || typeof token !== "string") return false;
    const response = await fetch(at, { signal: AbortSignal.timeout(2000), redirect: "error" });
    return response.ok && (await response.text()) === token;
  } catch {
    return false;
  }
}
const portInUse = (port) => cliError("PORT_IN_USE", `Port ${port} is in use.`, "Choose another port with --port <n>.", exitCodes.usage);
const taken = (port, lan) =>
  new Promise((resolve) => {
    const probe = createServer();
    probe.once("error", (error) => resolve(error.code === "EADDRINUSE"));
    probe.listen(port, lan ? "0.0.0.0" : "127.0.0.1", () => probe.close(() => resolve(false)));
  });
const running = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === "EPERM";
  }
};

export async function dev({ flags, out }) {
  const root = process.cwd();
  const build = buildFolder(root, flags);
  refuseConfigInBuild(build, out.env);
  let port = defaultPort;
  if (flags.port !== undefined) {
    port = Number(flags.port);
    if (!Number.isInteger(port) || port < 1 || port > 65534) throw usageError(`--port is a whole number from 1 to 65534, not "${flags.port}".`);
  }
  const { files, warnings, left } = await buildContents(root, build);
  const noGame = noGameIn(root, build, files, "dev");
  if (noGame) throw noGame;
  for (const warning of warnings) out.note(`${out.logUi.color ? out.logUi.bold(out.logUi.warn("!")) : "!"} ${printable(warningLine(warning))}`);
  if (left.length) out.note(leftWords(left.map(printable)));
  const rooted = await rootPaths(root, files);
  if (rooted) out.note(`${heed(out.logUi)} ${printable(rooted.error.message)} ${rooted.error.fix}`);
  const multiplayer = await multiplayerOf(files);
  const refused = multiplayer && (await manifestRefusal(multiplayer));
  if (refused) throw refused;
  const state = multiplayer?.manifest?.servers ? join(realpathSync(root), ".nimblefox", "dev-rooms") : undefined;
  const at = { root, build, port, lan: Boolean(flags.lan), fixedPort: flags.port !== undefined };
  let lock;
  try {
    lock = state && (await lockWorlds(state));
  } catch (error) {
    if (error.error?.code === "DEV_RUNNING" && at.fixedPort && (await taken(port, at.lan))) throw portInUse(port);
    throw error;
  }
  let server;
  try {
    server = multiplayer ? await startRooms({ ...at, state, lockToken: lock?.token, log: (line) => out.note(`Rooms: ${printable(line)}`), invite: (link, code) => out.log(inviteWords(link, code, server?.lanUrl && `${server.lanUrl}?room=${code}`)) }) : await startDev(at);
  } catch (error) {
    lock?.release();
    throw error;
  }
  lock?.at(server.url);
  if (flags.lan && !server.lanUrl) out.log("No local network address was found; only this computer can open the game.");
  if (server.lanUrl) out.log("With --lan, anyone on this network can open the game while dev runs.");
  const stopped = new Promise((resolve) => {
    process.once("SIGINT", resolve);
    process.once("SIGTERM", resolve);
  });
  const stray = strayManifest(root, build, files);
  if (stray) out.note(`${heed(out.logUi)} ${stray}`);
  const rooms = multiplayer ? { played: "rooms", url: server.url, message: roomsWords(server.url), ...(state ? { state } : {}) } : undefined;
  const info = { ok: true, url: server.url, gameUrl: server.gameUrl, ...(server.lanUrl ? { lanUrl: server.lanUrl } : {}), ...(rooms ? { multiplayer: rooms } : {}) };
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
    ...(rooms ? [wrap(rooms.message, ui.width), ""] : []),
    wrap(`Ctrl+C stops it; saves and scores are kept in memory until then${state ? ", and the servers' worlds in .nimblefox/dev-rooms/" : ""}.`, ui.width),
  ];
  if (server.lanUrl) lines.push("", qrText(server.lanUrl, ui).replace(/^/gm, "  "));
  out.say(lines.join("\n"));
  await stopped;
  await server.close();
  lock?.release();
  if (!out.json && out.ui.live) out.stdout.write(`\r\x1b[2K\n${ui.ok} Stopped ${ui.dim("· saves and scores cleared.")}\n`);
  else await new Promise((resolve) => out.stderr.write("Stopped; saves and scores cleared.\n", resolve));
  return { json: undefined, human: "", done: true };
}
