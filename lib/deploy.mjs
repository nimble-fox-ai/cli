import { createHash, randomBytes } from "node:crypto";
import { existsSync, readFileSync, readlinkSync, realpathSync, writeFileSync } from "node:fs";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { hostname } from "node:os";
import { basename, dirname, join, relative, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { agentCall, agentClaim, agentMade, calendarDays, claimExpired, claimLine, claimOf, claimRow, claimTime, claimWords, dayMonth, dropPending, linkWords, makeAccount, noteClaimed, notClaimed, originLink, refusedLink, stateOf, zoned } from "./agent.mjs";
import { bundleIssues, issueError, sourcedType } from "./bundle.mjs";
import { callsQuickPlay, inviteOnlineWords, manifestFile, multiplayerIssues, multiplayerOf, onlineWords, strayManifest } from "./multiplayer.mjs";
import { heed, nextCommand } from "./claim.mjs";
import { boldCommands, commandLayout, commandLine, defaultOrigin, shellWord, withSite } from "./args.mjs";
import { asRun, runner } from "./capabilities.mjs";
import { CliError, cliError, exitCodes, madeByCli, ownWords, usageError } from "./errors.mjs";
import { OutOfTime } from "./http.mjs";
import { buildContents, buildFolder, refuseConfigInBuild, builtInto, externalHosts, leftWords, missingFiles, noGameIn, openListed, readListed, readManifest, rootPaths, sourceOf, stateFolder, unbuilt, warningLine } from "./project.mjs";
import { fitsQr, qrColumns, qrText } from "./qr.mjs";
import { plainFirstWord, printable, rowLabels, rows, siteName, size, timeLeft, visible, wrap, wrapUntrusted } from "./style.mjs";
import { Session } from "./session.mjs";
import { configFolder, credentialsPath, readCredentials } from "./credentials.mjs";

const serverFolder = "Build/Web/";
const partsInFlight = 2;
const waitSeconds = 40;
const orientations = ["both", "landscape", "portrait"];
const listingRefusals = new Set(["PUBLIC_NEEDS_REVIEW", "NEEDS_MEMBER_PUBLISH", "LIMIT_PUBLIC_GAMES", "SCOPE_MISSING", "GAME_HIDDEN"]);
const listingWarnings = {
  LISTING_CHECK_FAILED: { head: "Nimble Fox's checks found something to change.", when: () => "Make the changes, then" },
  LISTING_PAUSED: { head: "listing reviews are paused for now.", when: () => "Later," },
  RATE_LIMITED: { head: "it was asked for too often today.", when: ({ retryAfter }) => `${waitWords(retryAfter)},` },
};
const stayedOffFixes = {
  MULTIPLAYER_PUBLISH_FAILED: "Check multiplayer.json against the multiplayer page of the site's docs (the free plan allows 4 persistent servers a game), then run nimblefox deploy --multiplayer.",
  SERVERS_NEED_PRO: "List at most 4 servers in multiplayer.json, the free plan's limit, then run nimblefox deploy --multiplayer; or have the account's person get Pro, which allows 16, then run nimblefox deploy --multiplayer.",
  MULTIPLAYER_OFF: "Nimble Fox doesn't offer online play for this game now, so it plays alone. Once it does, run nimblefox deploy --multiplayer.",
  RATE_LIMITED: "Wait until the site's limit resets, then run nimblefox deploy --multiplayer.",
  SERVICE_UNAVAILABLE: "The site is busy now. In a few minutes, run nimblefox deploy --multiplayer.",
  NETWORK: "Check the network connection, then run nimblefox deploy --multiplayer.",
  SERVER_ERROR: "The site had an error. In a few minutes, run nimblefox deploy --multiplayer.",
};
const stayedOffFallback = "To turn online play on, run nimblefox deploy --multiplayer.";
function waitWords(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return "Later";
  const [count, unit] = seconds >= 3600 ? [Math.ceil(seconds / 3600), "hour"] : [Math.max(1, Math.ceil(seconds / 60)), "minute"];
  return `In ${count} ${unit}${count === 1 ? "" : "s"}`;
}
const sizeCodes = new Set(["LIMIT_VERSION_BYTES", "LIMIT_STORAGE"]);
function sizeRefusal(failure, unclaimed) {
  const { code, limit, used } = failure.error;
  const known = (value) => Number.isFinite(value) && value >= 0;
  const claimWords = "Have the account claimed for more room (nimblefox claim shows its link)";
  const smaller = "make the build smaller (compress images and audio, leave out files the game doesn't load)";
  const message =
    code === "LIMIT_VERSION_BYTES"
      ? `This build is ${known(used) ? size(used) : "larger than the account takes"}${known(limit) ? `; ${unclaimed ? "an unclaimed account takes" : "this account takes"} ${size(limit)} a version` : ""}.`
      : `This account holds ${known(used) ? size(used) : "as much as it may"} of builds, old versions included${known(limit) ? `; ${unclaimed ? "an unclaimed account holds" : "it holds"} ${size(limit)} in all` : ""}.`;
  const fix =
    code === "LIMIT_VERSION_BYTES"
      ? unclaimed ? `${claimWords}, or ${smaller}, then run nimblefox deploy again.` : `${smaller.charAt(0).toUpperCase()}${smaller.slice(1)}, then run nimblefox deploy again.`
      : unclaimed ? `${claimWords}, or remove old versions on the site, then run nimblefox deploy again.` : "Remove old games or versions on the site, then run nimblefox deploy again.";
  const error = ownWords(cliError(code, message, fix, failure.exit ?? exitCodes.validation, { retryable: false, ...(known(limit) ? { limit } : {}), ...(known(used) ? { used } : {}) }));
  error.uploadCall = true;
  if (unclaimed) error.shown = { roomByClaim: true };
  return error;
}
const fieldWords = (fields) => fields.join(" and ");
export const defaultTimeoutSeconds = 600;

async function heldByAgent(origin, out, gameId, claim) {
  const failure = cliError(
    "GAME_IN_UNCLAIMED_ACCOUNT",
    "This folder's game is in an unclaimed account.",
    withSite(`Open the claim link${claim ? " (Action)" : ""} while signed in, which moves the game into your account; then run nimblefox deploy again. Or run nimblefox deploy --new-game for a new game in the account signed in now.`, out.originFlag),
    exitCodes.auth,
    { needsHuman: true, game: gameId, cause: "It is the unclaimed agent account this computer made earlier; the account signed in now is another.", ...(claim ? { action: { url: claim.url, says: "Your agent made a Nimble Fox account for your game. Open this link, sign in, and claim it to move the game into your account." } } : {}) },
  );
  if (claim) failure.extra = { claim };
  return ownWords(failure);
}
const cancelWaitMs = 30_000;
const cancelPauseMs = 1_500;
const holdHours = 2;
function busyUpload(out, { live, record, again, foreign = false }) {
  const until = Date.parse(record?.expiresAt) > Date.now() ? record.expiresAt : undefined;
  const at = (time) => (out.logUi.live ? zoned(time) : claimTime(time));
  const when = until ? at(until) : undefined;
  const started = Number.isFinite(Date.parse(record?.startedAt)) ? at(record.startedAt) : undefined;
  const replace = `${again} --replace-upload`;
  const failure = live
    ? cliError(
        "UPLOAD_IN_PROGRESS",
        "A deploy of this folder is still uploading.",
        `Wait for it to end, or stop it, then run ${again} again; ${replace} cancels it instead.`,
        exitCodes.limit,
        { retryable: true, cause: `${started ? `It started at ${started}; its` : "Its"} hold on the game ends when it does, or by ${when ?? `${holdHours} hours after it began`}.` },
      )
    : cliError(
        "UPLOAD_IN_PROGRESS",
        foreign ? "This game has an upload under way, recorded by another folder or computer." : "This game has an upload under way that this folder has no record of, from another run or computer.",
        `Run ${replace} to cancel it and upload this build (a run still uploading it then fails), or wait for it to end and run ${again} again.`,
        exitCodes.limit,
        { retryable: true, cause: `It ends when that run does, or by itself ${when ? `at ${when}` : `within ${holdHours} hours of when it began`}.` },
      );
  failure.error.retryAfter = live ? 15 : 60;
  if (until) failure.error.holdEndsAt = new Date(until).toISOString();
  failure.shown = { upload: { replace: !live, until: until ? claimTime(until) : undefined } };
  return ownWords(failure);
}
function alive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === "EPERM";
  }
}
const ours = (record, root) => record?.host === hostId() && record?.root === folderId(root);
const runGone = (record, root) => ours(record, root) && (record.stopped === true || (Number.isInteger(record.pid) && record.pid !== process.pid && !alive(record.pid)));
const runLive = (record, root) => ours(record, root) && Number.isInteger(record.pid) && record.pid !== process.pid && alive(record.pid);
const digestOf = (text) => createHash("sha256").update(text).digest("hex").slice(0, 16);
export const folderId = (root) => {
  let real = root;
  try {
    real = realpathSync.native(root);
  } catch {}
  return digestOf(`nimblefox-folder\n${real}`);
};
const hostId = () => {
  let space = "";
  try {
    space = readlinkSync("/proc/self/ns/pid");
  } catch {}
  return digestOf(`nimblefox-host\n${hostname()}\n${space}`);
};
const startedBy = (upload, root) => ({ pid: process.pid, host: hostId(), root: folderId(root), startedAt: new Date().toISOString(), ...(typeof upload?.expiresAt === "string" ? { expiresAt: upload.expiresAt } : {}) });
function markStopped(root, origin) {
  const path = join(root, ".nimblefox", "state.json");
  let state;
  try {
    state = JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return;
  }
  const upload = state?.games?.[origin]?.upload;
  if (!upload || upload.pid !== process.pid) return;
  upload.stopped = true;
  writeFileSync(path, JSON.stringify(state, null, 2) + "\n");
}
const plainTitle = (title) => /^[\p{L}\p{N}][\p{L}\p{N} .,:?_+-]{0,79}$/u.test(title);
const overtaken = "Another version went live during this run, so the game plays that one now.";

const cleanTitle = (title) => title.replace(/[\p{Cc}\u202A-\u202E\u2066-\u2069]/gu, " ").replace(/\s+/gu, " ").trim();
const titleKey = (title) => cleanTitle(title).toLowerCase();
const titlePages = 5;
async function sameTitle(session, title, except) {
  const wanted = titleKey(title);
  const exact = cleanTitle(title);
  const deadline = Date.now() + 10_000;
  let cursor;
  let near;
  try {
    for (let page = 0; page < titlePages; page++) {
      const { json } = await session.call("GET", `/api/v1/games?limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, { deadline });
      for (const game of Array.isArray(json?.games) ? json.games : []) {
        if (typeof game?.title !== "string" || typeof game.id !== "string" || game.id === except || titleKey(game.title) !== wanted) continue;
        if (game.title === exact) return game;
        near ??= game;
      }
      if (typeof json?.next !== "string" || !json.next) break;
      cursor = json.next;
    }
  } catch {}
  return near;
}

const titleLimit = 80;
const entities = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const decoded = (text) =>
  text.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (whole, name) => {
    if (name[0] !== "#") return entities[name.toLowerCase()] ?? whole;
    const code = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : Number(name.slice(1));
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });
function cutTitle(text) {
  let kept = "";
  for (const char of text) {
    if (kept.length + char.length > titleLimit) break;
    kept += char;
  }
  return kept.trim();
}
async function htmlTitle(files) {
  const entry = files.find((file) => file.path === "index.html");
  if (!entry) return undefined;
  const found = /<title\b[^>]*>([\s\S]*?)<\/title\s*>/i.exec(await readListed(entry, "utf8"));
  return (found && cutTitle(decoded(found[1]).replace(/\s+/g, " ").trim())) || undefined;
}
const outputFolders = new Set(["dist", "build", "out", "output", "public", "www", "web", "release"]);
async function gameTitle(manifest, files, build) {
  if (typeof manifest.title === "string" && manifest.title.trim()) return manifest.title.trim();
  const folder = outputFolders.has(basename(build).toLowerCase()) && basename(dirname(build)) ? basename(dirname(build)) : basename(build);
  return (await htmlTitle(files)) ?? (folder || "game");
}

function releasedWhen(at, live) {
  const since = Date.now() - Date.parse(at);
  const sameDay = new Date(at).toDateString() === new Date().toDateString();
  const days = -calendarDays(at);
  const age = !sameDay && days > 0 && live ? `${days}\u00a0${days === 1 ? "day" : "days"}\u00a0ago` : `${timeLeft(since).replace(/ /g, "\u00a0")}\u00a0ago`;
  if (!live) return `from ${claimTime(at)}, ${age}`;
  const time = new Date(at);
  return sameDay
    ? `from\u00a0${String(time.getHours()).padStart(2, "0")}:${String(time.getMinutes()).padStart(2, "0")}, ${age}`
    : `from\u00a0${dayMonth(at).replace(" ", "\u00a0")}, ${age}`;
}

export const idempotencyKey = (op, origin, gameId, digest, base) =>
  createHash("sha256").update(`nimblefox-cli/1\n${op}\n${origin}\n${gameId ?? "-"}\n${digest}${base ? `\n${base}` : ""}`).digest("base64url");

async function fileDigest(file) {
  const hash = createHash("sha256");
  const handle = await openListed(file);
  try {
    for await (const chunk of handle.createReadStream({ autoClose: false })) hash.update(chunk);
  } finally {
    await handle.close();
  }
  return hash.digest("hex");
}
export async function buildDigest(files) {
  const lines = [];
  for (const file of [...files].sort((a, b) => (a.server < b.server ? -1 : a.server > b.server ? 1 : 0)))
    lines.push(`${file.server}\0${file.size}\0${await fileDigest(file)}\n`);
  return createHash("sha256").update(lines.join("")).digest("hex");
}

const keptBuilds = 32;
const statePath = (root) => join(root, ".nimblefox", "state.json");
async function readState(root) {
  try {
    const state = JSON.parse(await readFile(statePath(root), "utf8"));
    if (state && typeof state === "object" && state.games && typeof state.games === "object") return { ...state, version: 1 };
  } catch {}
  return { version: 1, games: {} };
}
const keptFields = ["title", "sent", "pageTitle", "newGame", "multiplayerOn", "deployOff"];
const projectPattern = /^[A-Za-z0-9_-]{16,64}$/;
async function projectId(root) {
  const state = await readState(root);
  if (typeof state.project === "string" && projectPattern.test(state.project)) return state.project;
  state.project = randomBytes(16).toString("base64url");
  await writeState(root, state);
  return state.project;
}
async function saveGame(root, origin, entry) {
  const state = await readState(root);
  return writeState(root, state, origin, entry);
}
export async function ownerTurnedOff(root, origin, id) {
  const state = await readState(root);
  const entry = state.games?.[origin];
  if (entry?.id !== id || entry.deployOff === undefined) return;
  const { deployOff: _, ...rest } = entry;
  state.games[origin] = rest;
  await writeState(root, state);
}
async function writeState(root, state, origin, entry) {
  if (origin && origin !== defaultOrigin && state.origin === undefined && readManifest(root).origin === undefined) state.origin = origin;
  const previous = state.games?.[origin];
  const kept = entry && previous && previous.id === entry.id ? Object.fromEntries(keptFields.filter((field) => previous[field] !== undefined && entry[field] === undefined).map((field) => [field, previous[field]])) : {};
  if (entry) state.games = { ...state.games, [origin]: { ...entry, ...kept, root: folderId(root), host: hostId() } };
  await stateFolder(root);
  const temporary = `${statePath(root)}.${process.pid}.tmp`;
  await writeFile(temporary, JSON.stringify(state, null, 2) + "\n");
  await rename(temporary, statePath(root));
}

async function sendParts(session, upload, files, out) {
  const byPath = new Map(files.map((file) => [file.server, file]));
  const partSize = Number(upload.partSize);
  const queue = [];
  for (const [index, entry] of (upload.files ?? []).entries()) {
    const file = byPath.get(entry.path);
    if (!file) throw cliError("SERVER_ERROR", `The server asked for ${entry.path}, which isn't in this build.`, "Run nimblefox deploy again.", exitCodes.server);
    const parts = Number(entry.parts) || Math.max(1, Math.ceil(file.size / partSize));
    for (let part = 0; part < parts; part++) queue.push({ index: entry.index ?? index, part, file });
  }
  let sent = 0;
  let failed = false;
  const total = queue.length;
  const worker = async () => {
    for (let item = !failed && queue.shift(); item; item = !failed && queue.shift()) {
      try {
        const start = item.part * partSize;
        const length = Math.max(0, Math.min(partSize, item.file.size - start));
        const bytes = Buffer.alloc(length);
        const handle = await openListed(item.file);
        try {
          await handle.read(bytes, 0, length, start);
        } finally {
          await handle.close();
        }
        await session.call("PUT", `/api/v1/uploads/${encodeURIComponent(upload.id)}/files/${item.index}/parts/${item.part}`, { raw: bytes, timeoutMs: 180_000 });
      } catch (failure) {
        failed = true;
        throw failure;
      }
      if (failed) return;
      sent++;
      if (!out.status(`Uploading · ${sent} of ${total} ${total === 1 ? "part" : "parts"}`) && total > 4 && (sent % 10 === 0 || sent === total))
        out.log(`Sent ${sent} of ${total} parts.`);
    }
  };
  await Promise.all(Array.from({ length: Math.min(partsInFlight, total) }, worker));
}

const lastPollMs = 1000;
async function waitForJob(session, jobId, out, timeoutSeconds) {
  const deadline = Date.now() + timeoutSeconds * 1000;
  const path = `/api/v1/jobs/${encodeURIComponent(jobId)}`;
  let job, reported;
  const timedOut = () =>
    cliError(
      "JOB_TIMEOUT",
      `The upload's job ${jobId} was still ${job?.status ?? "not answering"} after ${timeoutSeconds} seconds.`,
      "Run nimblefox deploy again: it resumes the same upload with the same keys (a longer --timeout waits longer).",
      exitCodes.server,
      { retryable: true, ...(job ? { job } : {}) },
    );
  const pauseFor = async (ms) => {
    const left = deadline - Date.now();
    await delay(Math.max(0, left - ms < 1000 ? left : ms));
  };
  for (;;) {
    const left = deadline - Date.now();
    const last = left <= 0;
    const wait = Math.min(waitSeconds, Math.max(1, Math.floor(left / 1000)));
    let answer;
    try {
      ({ json: answer } = await session.call("GET", last ? path : `${path}?wait=${wait}`, {
        timeoutMs: (wait + 30) * 1000,
        deadline: last ? Date.now() + lastPollMs : deadline,
      }));
    } catch (failure) {
      if (!(failure instanceof OutOfTime)) throw failure;
      if (last) throw timedOut();
      await pauseFor(Math.max(1, Number(failure.error?.retryAfter) || 0) * 1000);
      continue;
    }
    job = answer;
    if (job.status === "live") return job;
    if (job.status === "failed") {
      const error = job.error && typeof job.error === "object" && job.error.code
        ? job.error
        : { code: "UPLOAD_FAILED", message: "The upload failed.", fix: "Run nimblefox deploy again.", retryable: false };
      throw Object.assign(new CliError(error, exitCodes.server), { failedJob: true });
    }
    if (last) throw timedOut();
    const word = job.status === "processing" ? "" : ` · ${printable(job.status)}`;
    if (job.status !== reported && !out.status(`Processing the upload${word}`)) out.note(`The upload is ${printable(job.status)}.`);
    reported = job.status;
    await pauseFor(Math.max(1, Number(job.retryAfter) || 0) * 1000);
  }
}

function dirFlags(root, flags, [folder], out) {
  if (folder === undefined) return flags;
  const real = (dir) => {
    try {
      return realpathSync(resolve(root, dir));
    } catch {
      return resolve(root, dir);
    }
  };
  if (flags.dir !== undefined && real(flags.dir) !== real(folder)) {
    const one = out?.rerun?.(undefined, [], { drop: ["--dir"] }) ?? `nimblefox deploy ${shellWord(folder)}`;
    const other = out?.rerun?.(undefined, [], { drop: ["folder"] }) ?? `nimblefox deploy --dir ${shellWord(flags.dir)}`;
    const failure = usageError(`Two build folders were given: ${printable(folder)} and --dir ${printable(flags.dir)}.`, `Give the build folder once: run ${one}, or ${other}.`);
    failure.next = [
      { command: one, why: `deploy ${printable(folder)}` },
      { command: other, why: `deploy ${printable(flags.dir)}` },
    ];
    throw failure;
  }
  return { ...flags, dir: folder };
}

export async function deploy({ flags: given, positionals, origin, out }) {
  let updated = [];
  const started = Date.now();
  const timeout = given.timeout === undefined ? defaultTimeoutSeconds : Number(given.timeout);
  if (given["new-game"] && given["same-game"]) throw usageError("--new-game and --same-game can't be given together.", "Run nimblefox deploy --new-game to make a new game, or nimblefox deploy --same-game to keep updating this folder's game.");
  if (!(Number.isFinite(timeout) && timeout > 0)) throw usageError(`--timeout is a number of seconds above 0, not "${given.timeout}".`, `Use --timeout <seconds>; the default is ${defaultTimeoutSeconds}.`);
  const details = {};
  if (given.title !== undefined) {
    details.title = String(given.title).trim();
    if (!details.title) throw usageError("--title is the game's title, and it is empty.", 'Give the title: nimblefox deploy --title "My game".');
  }
  if (given.description !== undefined) details.description = String(given.description).trim();
  const root = process.cwd();
  const flags = dirFlags(root, given, positionals, out);
  const manifest = readManifest(root);
  if (flags.dir === undefined && !(typeof manifest.build === "string" && manifest.build) && !builtInto(root)) {
    const source = unbuilt(root);
    if (source) throw source;
  }
  const build = buildFolder(root, flags);
  refuseConfigInBuild(build, out.env);
  let driftSaid = false;
  const sayDrift = (gameId) => {
    if (!drifted || driftSaid || gameId !== kept?.id) return;
    driftSaid = true;
    inTrail(drifted[0], "", undefined, drifted[1], drifted[2]);
  };
  const { files: found, warnings, left } = await buildContents(root, build);
  const multiplayer = await multiplayerOf(found);
  const quickPlay = multiplayer !== undefined && (await callsQuickPlay(found));
  if (flags.multiplayer && !multiplayer)
    throw Object.assign(usageError(`--multiplayer turns online play on for a build with ${manifestFile}, and this build has none.`, `Put ${manifestFile} beside index.html in the build, or leave out --multiplayer.`), { shown: { withoutFlag: "--multiplayer" } });
  for (const warning of warnings) out.note(`${out.logUi.color ? out.logUi.bold(out.logUi.warn("!")) : "!"} ${printable(warningLine(warning))}`);
  if (!flags["skip-checks"]) {
    const noGame = noGameIn(root, build, found);
    const issues = bundleIssues(found.map(({ path, size }) => ({ path, size }))).filter((issue) => !(noGame && issue.code === "BUNDLE_LAYOUT"));
    const typed = issues.map((issue) => {
      const from = issue.code === "BUNDLE_FILE_TYPE" && issue.file ? sourceOf(root, build, issue.file) : undefined;
      return issueError(from ? sourcedType(issue, from) : issue);
    });
    typed.push(...multiplayerIssues(multiplayer, "then run nimblefox deploy again").filter((issue) => issue.code !== "MISSING_SDK").map(issueError));
    const rooted = await rootPaths(root, found);
    const outside = await externalHosts(root, found);
    const problems = noGame ? [noGame.error] : [...typed, ...(rooted ? [rooted.error] : []), ...(outside ? [outside.error] : [])];
    if (problems.length) {
      const failure = noGame ?? (typed.length ? new CliError(typed[0], exitCodes.validation) : rooted ?? outside);
      if (problems.length > 1) failure.extra = { ...failure.extra, errors: problems };
      failure.bundle = true;
      if (rooted?.vite) failure.vite = true;
      throw failure;
    }
  }
  const missing = flags["skip-checks"] ? [] : await missingFiles(found);
  const files = found.map((file) => ({ ...file, server: serverFolder + file.path }));
  const listed = files.map(({ server, size }) => ({ path: server, size }));
  const bytes = files.reduce((sum, file) => sum + file.size, 0);
  const logUi = out.logUi;
  const kept = (await readState(root)).games?.[origin];
  const pageNow = await htmlTitle(found);
  const pageSeen = { ...(typeof pageNow === "string" ? { pageTitle: pageNow } : {}) };
  const copied = typeof kept?.id === "string" && typeof kept.root === "string" && kept.root !== folderId(root);
  const seen = typeof kept?.pageTitle === "string" ? kept.pageTitle : kept?.title;
  const differs =
    copied && !flags["new-game"] && !flags["same-game"] && typeof kept.title === "string"
      ? details.title !== undefined
        ? cleanTitle(details.title) !== cleanTitle(kept.title) && ["--title", details.title]
        : typeof pageNow === "string" && typeof seen === "string" && cleanTitle(pageNow) !== cleanTitle(seen) && ["page", pageNow]
      : false;
  const folders = join(configFolder(out.env), "folders.json");
  const folderList = (() => {
    try {
      return JSON.parse(readFileSync(folders, "utf8"));
    } catch {
      return {};
    }
  })();
  const copySource = flags["same-game"] || flags["new-game"] || differs ? undefined : copied ? kept.root : typeof kept?.copyOf === "string" ? kept.copyOf : undefined;
  const original = copySource && typeof folderList[copySource] === "string" ? folderList[copySource] : undefined;
  const copyOf =
    original && original !== realpathSync.native(root) && existsSync(original)
      ? (() => {
          try {
            return JSON.parse(readFileSync(join(original, ".nimblefox", "state.json"), "utf8"))?.games?.[origin]?.id === kept.id;
          } catch {
            return false;
          }
        })()
      : false;
  try {
    folderList[folderId(root)] = realpathSync.native(root);
    await mkdir(dirname(folders), { recursive: true, mode: 0o700 });
    writeFileSync(folders, `${JSON.stringify(folderList, null, 2)}\n`, { mode: 0o600 });
  } catch {}
  if (copyOf) pageSeen.copyOf = copySource;
  if (differs) {
    const rerunWith = (flag) => out.rerun?.(undefined, [flag]) ?? `nimblefox deploy${out.originFlag ?? ""} ${flag}`;
    throw cliError(
      "FOLDER_COPIED",
      "This folder is a copy of another game's folder.",
      `To make a new game from it, run ${rerunWith("--new-game")}; to keep updating that game, run ${rerunWith("--same-game")}.`,
      exitCodes.validation,
      { cause: `It deploys to ${printable(kept.title)}, but ${differs[0] === "page" ? "its page is titled" : "--title gives"} ${printable(differs[1])}: its .nimblefox/state.json came with a copy of the folder that made that game.` },
    );
  }
  const named = details.title ?? (typeof kept?.id === "string" && typeof kept.title === "string" && kept.title && !flags["new-game"] ? kept.title : await gameTitle(manifest, found, build));
  const pageTitle = details.title === undefined && !flags["new-game"] && typeof kept?.id === "string" && typeof kept.title === "string" && !(typeof manifest.title === "string" && manifest.title.trim()) ? await htmlTitle(found) : undefined;
  const drifted = pageTitle && pageTitle !== kept.title && out.unprintable ? [`The game is still called ${printable(kept.title)}.`, "To rename it to the page's title, run the same command with --title and that title.", []] : pageTitle && pageTitle !== kept.title ? [`The game is still called ${printable(kept.title)}.`, "To rename it to the page's title, run:", [out.rerun?.(undefined, ["--title", shellWord(printable(pageTitle))], { drop: ["--title"] }) ?? asRun(`nimblefox deploy${out.originFlag ?? ""} --title ${shellWord(printable(pageTitle))}`)]] : undefined;
  const inTrail = (lead, mark = "", style = (line) => line, tail = "", listed) => {
    const laid = listed ? { prose: tail, commands: listed } : commandLayout(tail);
    if (!logUi.live) {
      const said = tail ? `${lead} ${laid.prose}` : lead;
      return out.note([mark ? `${mark} ${said}` : said, ...laid.commands.map((each) => `  ${each}`)].join("\n"));
    }
    const text = tail ? `${lead} ${laid.prose}` : lead;
    const commandLines = laid.commands.map((each) => commandLine(each, logUi.width, logUi.bold));
    const set = (even) =>
      wrap(boldCommands(text, logUi, undefined, { glue: logUi.width - 6 }), logUi.width - 4, "", { cut: true, even })
        .replace(/\u00a0/g, " ")
        .split("\n")
        .map((line, index) => (index ? `    ${style(line)}` : `  ${mark || " "} ${style(line)}`));
    const safe = (lines) => lines.slice(1).every((each) => (!rowLabels.test(visible(each)) || /^ {0,4}https?:\/\//.test(visible(each))) && plainFirstWord(each));
    const lines = [set(true), set(false)].find(safe);
    if (lines) out.log([...lines, ...commandLines].join("\n"));
    else out.note([style(mark ? `${mark} ${text}` : text), ...commandLines].join("\n"));
  };
  let headed = false;
  const head = () => {
    if (headed) return;
    headed = true;
    out.head(`Deploying ${logUi.bold(printable(named))}`, `· ${files.length} ${files.length === 1 ? "file" : "files"}, ${size(bytes)}`, ` to ${siteName(origin)}${out.siteFrom === "file" ? " (this project's site)" : ""}`);
    if (left.length) inTrail(leftWords(left.map(printable)));
    if (copyOf && out.unprintable) {
      warnings.push({ code: "COPIED_FOLDER", message: `This folder is a copy of the one that made ${kept.title}; deploying it updates that game.`, title: kept.title, game: kept.id });
      inTrail(`This folder is a copy of the one that made ${printable(kept.title)}; it updates that game.`, heed(logUi), undefined, "For a game of its own, run the same command with --new-game.", []);
    } else if (copyOf) {
      const command = out.rerun?.(undefined, ["--new-game"]) ?? asRun("nimblefox deploy --new-game");
      warnings.push({ code: "COPIED_FOLDER", message: `This folder is a copy of the one that made ${kept.title}; deploying it updates that game.`, command, title: kept.title, game: kept.id });
      inTrail(`This folder is a copy of the one that made ${printable(kept.title)}; it updates that game.`, heed(logUi), undefined, "For a game of its own, run:", [command]);
    }
  };
  const missingLines = () => {
    const at = flags.dir !== undefined && !out.unprintable ? relative(process.cwd(), build) : "";
    const cd = at ? `cd ${shellWord(/^(\.\.?\/|\/)/.test(at) ? at : `./${at}`)}` : undefined;
    const check = `${runner()} test`;
    for (const { file, path } of missing) {
      const message = `${file} loads ${path}, which isn't in the build.`;
      const unnamed = flags.dir !== undefined && out.unprintable;
      warnings.push({ code: "MISSING_FILE", message, file, path, ...(unnamed ? {} : { command: cd ? `${cd} && ${check}` : check }) });
      inTrail(`${printable(file)} loads ${printable(path)}, which isn't in the build:`, heed(logUi), undefined, `run test${cd || unnamed ? " in the build folder" : ""} to see the game as players will.`, unnamed ? [] : cd ? [cd, check] : [check]);
    }
  };
  head();
  if (!flags["skip-checks"]) out.step("Checked");
  missingLines();
  const noSdk = flags["skip-checks"] ? undefined : multiplayerIssues(multiplayer, "then deploy it again").find((issue) => issue.code === "MISSING_SDK");
  if (noSdk) {
    warnings.push({ code: noSdk.code, message: noSdk.message, fix: noSdk.fix, file: noSdk.file });
    inTrail(`${noSdk.message} The game can't play online without it.`, heed(logUi));
  }
  const stray = strayManifest(root, build, found);
  if (stray) {
    warnings.push({ code: "MULTIPLAYER_NOT_IN_BUILD", message: stray, file: manifestFile });
    inTrail(stray, heed(logUi));
  }
  const outside = flags["skip-checks"] ? await externalHosts(root, found) : undefined;
  if (outside) {
    const urls = [outside.error.where.url, ...(outside.error.where.urls ?? [])].filter((url, index, all) => all.indexOf(url) === index);
    const message = `${outside.error.message.replace(/\.$/, "")}, which the player blocks: ${urls.join(", ")}${outside.error.where.more ? ` and ${outside.error.where.more} more` : ""}.`;
    warnings.push({ code: "EXTERNAL_REQUEST", message, urls, fix: outside.error.fix });
    inTrail(printable(message), heed(logUi));
  }
  const rerun = out.rerun?.() ?? `${runner()} deploy${out.originFlag ?? ""}`;
  out.stopNote = `Stopped; nothing was uploaded. Run ${rerun} again.`;
  const session = new Session(origin, { env: out.env, log: out.note, soon: out.soon, retry: out.retry });
  out.loginPublish = flags.visibility === "public" ? " --publish" : "";
  const fresh = (await session.source()) === "none";
  out.status("Connecting");
  const connecting = async (call) => {
    try {
      return await call();
    } catch (failure) {
      if (failure instanceof CliError && failure.error?.code === "NETWORK" && out.step("Connecting", { failed: true })) out.space();
      throw failure;
    }
  };
  if (fresh) {
    const waiting = (await readCredentials(credentialsPath(out.env)).catch(() => ({})))?.devices?.[origin];
    if (typeof waiting?.deviceCode === "string" && Date.parse(waiting.expiresAt) > Date.now()) {
      const failure = cliError(
        "SIGN_IN_WAITING",
        "A sign-in for this site is waiting for the person's approval.",
        `Wait for the approval with nimblefox login --device${out.originFlag ?? ""}, then run ${rerun} again.`,
        exitCodes.auth,
        { cause: `The code a login --device --no-wait saved is still open, until ${out.logUi.live ? zoned(waiting.expiresAt) : claimTime(waiting.expiresAt)}; no agent account is made while it is.` },
      );
      failure.next = [
        { command: asRun(`nimblefox login --device${out.originFlag ?? ""}`), why: "wait for the person's approval of the saved code" },
        { command: rerun, why: "deploy once signed in" },
      ];
      throw ownWords(failure);
    }
  }
  if (fresh) {
    out.buildBytes = found.reduce((sum, file) => sum + file.size, 0);
    await connecting(() => makeAccount(session, out, head));
    out.stopNote = `Stopped; nothing was uploaded, but an agent account was made (${runner()} claim${out.originFlag ?? ""} shows its link). Run ${rerun} again.`;
    out.status("Connecting");
  }
  let titleWarned = false;
  const warnTitle = async (title, except) => {
    if (fresh || titleWarned || typeof title !== "string" || !title.trim()) return;
    titleWarned = true;
    const found = await sameTitle(session, title, except);
    if (!found) return;
    const command = out.rerun?.(undefined, ["--title", shellWord(`${printable(title)} 2`)], { drop: ["--title"] }) ?? asRun(`nimblefox deploy${out.originFlag ?? ""} --title ${shellWord(`${printable(title)} 2`)}`);
    if (out.unprintable) {
      warnings.push({ code: "TITLE_IN_USE", message: `This account already has a game titled "${found.title}". To tell them apart, give this one its own title.`, title: found.title, game: found.id });
      inTrail(`This account already has a game titled "${printable(found.title)}".`, heed(logUi), undefined, "To tell them apart, run the same command with --title and a title of its own.", []);
      return;
    }
    warnings.push({ code: "TITLE_IN_USE", message: `This account already has a game titled "${found.title}". To tell them apart, give this one its own title.`, command, title: found.title, game: found.id });
    inTrail(`This account already has a game titled "${printable(found.title)}".`, heed(logUi), undefined, "To tell them apart, give this one its own title:", [command]);
  };
  let aloneSaid = false;
  const sayAlone = () => {
    if (aloneSaid) return;
    aloneSaid = true;
    const message = `${siteName(origin)} doesn't offer online play now, so the game plays alone; ${manifestFile} has no effect there.`;
    warnings.push({ code: "MULTIPLAYER_UNAVAILABLE", message });
    inTrail(message, heed(logUi));
  };
  const turnWords = [];
  const runKey = randomBytes(9).toString("base64url");
  const sayMultiplayer = (code, message, { command, keep = code !== "MULTIPLAYER_LEFT_OFF", lead = "If the game's owner wants online play on again, run:" } = {}) => {
    const warning = { code, message, ...(command ? { command } : {}) };
    warnings.push(warning);
    if (keep) turnWords.push(warning);
    if (command) inTrail(message, heed(logUi), undefined, lead, [command]);
    else inTrail(message, heed(logUi));
  };
  const mark = async (id, field, value) => {
    const state = await readState(root);
    const entry = state.games?.[origin];
    if (entry?.id !== id || entry[field] === value) return;
    const { [field]: _, ...rest } = entry;
    state.games[origin] = value === undefined ? rest : { ...rest, [field]: value };
    await writeState(root, state);
  };
  const markOn = (id, value) => mark(id, "multiplayerOn", value);
  out.stopWarnings = () => turnWords;
  let capped;
  const stayedOff = (id, error, said) => {
    const { code, message, fix } = error;
    const own = stayedOffFixes[code] ?? stayedOffFallback;
    const why = said !== "none" && typeof message === "string" && message.trim() ? ` ${message.trim()}` : "";
    const how = { refused: "the site refused to turn it on.", error: "the site answered with an error, and the game shows it off.", none: "the site didn't answer, and the game shows it off." }[said];
    const warning = { code, message: `This version is live, but online play stayed off: ${how}${why}`, fix: own, ...(serverSent(error) && fix !== own ? { serverFix: fix } : {}), game: id };
    warnings.push(warning);
    inTrail(`${printable(warning.message)} (${printable(code)})`, heed(logUi), undefined, `Fix: ${printable(warning.fix ?? "")}`, []);
  };
  const noAnswer = (failure) => (failure instanceof CliError && failure.error?.code === "NETWORK") || (failure instanceof OutOfTime && failure.error === undefined);
  const errored = (failure) => failure instanceof CliError && (failure.exit === exitCodes.server || failure.status >= 500);
  const serverSent = (error) => typeof error?.fix === "string" && !madeByCli(error);
  const turnedOnNow = async (id) => {
    await markOn(id, true);
    await mark(id, "deployOff", undefined);
    sayMultiplayer("MULTIPLAYER_TURNED_ON", `Online play was off for this game; deploy turned it on, as the build has ${manifestFile}.`);
  };
  const settleOn = async (id, failure, released) => {
    if (failure instanceof CliError && ["GAME_NOT_FOUND", "GAME_DELETED"].includes(failure.error?.code)) throw failure;
    let view;
    try {
      view = (await session.call("GET", `/api/v1/games/${encodeURIComponent(id)}`, { dropRetry: false, timeoutMs: 10_000 })).json;
    } catch {}
    if (view?.multiplayer?.enabled === true) return turnedOnNow(id);
    if (view || !(noAnswer(failure) || errored(failure))) {
      if (!released) throw refusedOn(failure);
      const error = typeof failure?.error?.code === "string" ? failure.error : { code: "NETWORK", message: "The site didn't answer." };
      return stayedOff(id, error, noAnswer(failure) ? "none" : errored(failure) ? "error" : "refused");
    }
    await mark(id, "multiplayerOn", "unknown");
    const command = out.unprintable ? undefined : (out.rerun?.(undefined, ["--multiplayer"]) ?? asRun(`nimblefox deploy${out.originFlag ?? ""} --multiplayer`));
    sayMultiplayer("MULTIPLAYER_MAY_BE_ON", `${released ? "This version is live. " : ""}Deploy asked to turn online play on for this game, as the build has ${manifestFile}, and ${noAnswer(failure) ? "got no answer" : "the site answered with an error"}, so it may be on.`, { command, lead: "To make sure it is on, run:" });
    if (!released) throw failure;
  };
  const refusedOn = (failure) => {
    const own = failure instanceof CliError && !noAnswer(failure) ? stayedOffFixes[failure.error?.code] : undefined;
    if (!own) return failure;
    const { code, message, fix, ...rest } = failure.error;
    return Object.assign(cliError(code, message, own, failure.exit, { ...rest, ...(serverSent(failure.error) && fix !== own ? { serverFix: fix } : {}) }), { extra: failure.extra, shown: failure.shown });
  };
  const turnOn = async (id, { alone = false, released = false } = {}) => {
    try {
      await session.call("PATCH", `/api/v1/games/${encodeURIComponent(id)}`, { body: { multiplayer: { enabled: true } }, key: idempotencyKey(`multiplayer:on:${runKey}`, origin, id, digest) });
    } catch (failure) {
      if (alone && failure instanceof CliError && failure.error?.code === "LIMIT_REACHED") {
        capped = failure.error;
        return;
      }
      return settleOn(id, failure, released);
    }
    await turnedOnNow(id);
  };
  const { json: me, headers: meHeaders } = await connecting(() => session.call("GET", "/api/v1/me"));
  const said = Date.parse(meHeaders?.date);
  const serverStart = Number.isFinite(said) ? said : started;
  await noteClaimed(session, me);
  if (stateOf(me) === "expired") throw claimExpired(me, origin);
  const claim = claimOf(me, origin);
  if (claim && flags.visibility === "public") throw Object.assign(notClaimed(claim), { shown: { claim, listing: true }, extra: { claim } });
  let doing;
  const failed = (failure) => {
    if (doing) {
      out.step(doing, { failed: true });
      out.space();
      doing = undefined;
    }
    if (failure instanceof CliError && failure.error?.code === "RATE_LIMITED" && [undefined, "account", "address"].includes(failure.error.scope) && typeof failure.error.resetsAt === "string" && Number.isFinite(Date.parse(failure.error.resetsAt)) && failure.uploadCall === true)
      failure.shown = { ...failure.shown, uploadLimit: { resetsAt: failure.error.resetsAt, limit: failure.error.limit, ...(failure.error.scope ? { scope: failure.error.scope } : {}) } };
    if (claim && failure instanceof CliError && failure.error?.code === "NOT_CLAIMED") {
      failure.shown = { ...failure.shown, claim };
      failure.extra = { ...failure.extra, claim };
    }
    if (turnWords.length && failure instanceof CliError) failure.extra = { ...failure.extra, warnings: [...(failure.extra?.warnings ?? []), ...turnWords] };
    return failure;
  };

  const digest = await buildDigest(files);
  doing = "Uploading";
  const uploadCall = async (call) => {
    try {
      return await call();
    } catch (failure) {
      if (failure instanceof CliError) failure.uploadCall = true;
      if (failure instanceof CliError && sizeCodes.has(failure.error?.code)) throw sizeRefusal(failure, Boolean(claim));
      throw failure;
    }
  };
  out.stopNote = `Stopped; nothing was released${fresh ? `, but an agent account was made (${runner()} claim${out.originFlag ?? ""} shows its link)` : ""}. Run ${rerun} again: the same build resumes, and a changed one replaces the stopped upload.`;
  out.onStop = () => markStopped(root, origin);
  const replayed = Symbol("replayed");
  try {
    try {
      return await release();
    } catch (failure) {
      if (failure !== replayed) throw failure;
    }
    if (!out.json && !logUi.live) out.log("Releasing this build again as a new version: it was released earlier, and another version is live now.");
    return await release({ retry: true });
  } catch (failure) {
    throw failed(failure);
  }

  async function release({ retry = false } = {}) {
    const state = await readState(root);
    let known = state.games?.[origin];
    const resuming = typeof known?.newGame === "string" && known.newGame === state.project && known.root === folderId(root) && known.upload?.op === "create";
    if (flags["new-game"] && !retry && !resuming) {
      known = undefined;
      state.project = randomBytes(16).toString("base64url");
      await writeState(root, state);
    }
    let gameId = typeof known?.id === "string" ? known.id : undefined;
    let game, upload;
    let pending = known?.unlisted === "pending";
    let created = false;
    const lastLive = () => (typeof known?.version === "string" ? { version: known.version, ...(typeof known.digest === "string" ? { digest: known.digest } : {}), ...(known.release ? { release: known.release } : {}), ...(typeof known.base === "string" ? { base: known.base } : {}), ...(known.rollback ? { rollback: known.rollback } : {}) } : {});
    const readable = (time) => typeof time === "string" && Number.isFinite(Date.parse(time));
    const buildOf = (each) => (typeof each === "string" ? { digest: each } : typeof each?.digest === "string" ? { digest: each.digest, ...(readable(each.releasedAt) ? { releasedAt: each.releasedAt } : {}) } : undefined);
    let builds = (Array.isArray(known?.builds) ? known.builds : typeof known?.digest === "string" ? [known.digest] : []).map(buildOf).filter(Boolean);
    const remembered = (releasedAt) => {
      const kept = builds.find((each) => each.digest === digest);
      const time = kept?.releasedAt ?? (readable(releasedAt) ? releasedAt : undefined);
      return { builds: [...builds.filter((each) => each.digest !== digest), { digest, ...(time ? { releasedAt: time } : {}) }].slice(-keptBuilds) };
    };
    const fetchGame = async () => (await session.call("GET", `/api/v1/games/${encodeURIComponent(gameId)}`)).json;
    const gone = (failure) => failure instanceof CliError && ["GAME_NOT_FOUND", "GAME_DELETED"].includes(failure.error?.code);
    let base;
    let back = false;
    const changed = Object.fromEntries(Object.entries(details).filter(([field, value]) => known?.sent?.[field] !== value));
    if (gameId && !retry && Object.keys(changed).length) {
      try {
        const { json } = await session.call("PATCH", `/api/v1/games/${encodeURIComponent(gameId)}`, { body: changed, key: idempotencyKey(`details:${JSON.stringify({ from: known.sent ?? null, to: changed })}`, origin, gameId, digest) });
        const took = Object.fromEntries(Object.entries(changed).filter(([field, value]) => json?.[field] === value));
        updated = Object.keys(took);
        known = { ...known, sent: { ...known.sent, ...took }, ...(typeof json?.title === "string" ? { title: json.title } : {}) };
        await saveGame(root, origin, known);
      } catch (failure) {
        if (!gone(failure)) throw failure;
      }
    }
    if (gameId && !retry) await warnTitle(typeof known?.title === "string" ? known.title : details.title, gameId);
    const offline = Boolean(claim) && Date.parse(claim.offlineAt) <= Date.now();
    const resumed = known?.upload?.digest === digest && typeof known.upload.base === "string" ? known.upload : undefined;
    if (gameId && resumed) {
      base = resumed.base;
      back = resumed.rollback === true;
    } else if (gameId && known.digest === digest && typeof known.version === "string" && known.release && !pending && !offline) {
      out.status("Looking up the live build");
      let live;
      try {
        live = await fetchGame();
      } catch (failure) {
        if (!gone(failure)) throw failure;
      }
      if (live && live.publishedVersion === known.version) {
        doing = undefined;
        sayDrift(gameId);
        if (multiplayer && live.multiplayer?.enabled === false) {
          if (flags.multiplayer) await turnOn(gameId);
          else {
            const command = out.unprintable ? undefined : out.rerun?.(undefined, ["--multiplayer"]);
            sayMultiplayer("MULTIPLAYER_LEFT_OFF", "Online play is off for this game, so this live build plays alone; deploy left it off, as nothing new was released.", { command });
          }
        } else if (multiplayer && !live.multiplayer) sayAlone();
        return already(live, { id: gameId, version: known.version, digest, release: known.release, ...(typeof known.base === "string" ? { base: known.base } : {}), ...(known.rollback ? { rollback: known.rollback } : {}), ...remembered() });
      }
      if (live) {
        base = typeof live.publishedVersion === "string" ? live.publishedVersion : "-";
        back = base !== "-";
      }
    } else if (gameId && builds.some((each) => each.digest === digest)) {
      base = typeof known?.version === "string" ? known.version : "-";
      back = base !== "-" && known.digest !== digest;
    }
    if (gameId && !retry && multiplayer && known?.multiplayerOn === true && !flags.multiplayer) {
      let view;
      try {
        view = await fetchGame();
      } catch (failure) {
        if (!gone(failure)) throw failure;
      }
      if (view?.multiplayer?.enabled === false)
        throw cliError(
          "MULTIPLAYER_TURNED_OFF",
          "Online play was turned off for this game on the site, and deploy leaves it off, so nothing was uploaded.",
          `Remove ${manifestFile} from the build to release the game alone, or, if the game's owner wants online play back, run nimblefox deploy --multiplayer.`,
          exitCodes.validation,
          { cause: `This folder turned online play on earlier; a build with ${manifestFile} can be released for others only while it is on.` },
        );
    }
    const firstReleasedAt = builds.find((each) => each.digest === digest)?.releasedAt;
    const shown = retry ? { ...out, status: () => out.status("Releasing · as a new version"), step: () => logUi.live } : out;
    const create = async () => {
      pending ||= Boolean(claim) && flags.visibility === undefined;
      created = true;
      const title = details.title ?? (await gameTitle(manifest, found, build));
      const body = { title, ...(details.description !== undefined ? { description: details.description } : {}), runtime: "html5", ...(orientations.includes(manifest.orientation) ? { orientation: manifest.orientation } : {}), files: listed };
      const key = idempotencyKey(`create:${await projectId(root)}`, origin, undefined, digest);
      const { json } = await uploadCall(() => session.call("POST", "/api/v1/games", { body, key }));
      game = json.game;
      upload = json.upload;
      gameId = game.id;
      const sent = { title, ...(details.description !== undefined ? { description: details.description } : {}) };
      await saveGame(root, origin, { id: gameId, upload: { op: "create", digest, id: upload.id, ...startedBy(upload, root) }, ...(pending ? { unlisted: "pending" } : {}), ...(typeof game?.title === "string" ? { title: game.title } : {}), sent, ...pageSeen, ...(flags["new-game"] ? { newGame: await projectId(root) } : {}) });
      if (!retry) await warnTitle(title, gameId);
    };
    shown.status("Uploading");
    if (!gameId) await create();
    else {
      const record = { op: "version", digest, ...(base ? { base, ...(back ? { rollback: true } : {}) } : {}) };
      const saved = () => ({ id: gameId, ...lastLive(), builds, ...(pending ? { unlisted: "pending" } : {}) });
      const version = async () => {
        await saveGame(root, origin, { ...saved(), upload: { ...record, ...startedBy(undefined, root) } });
        const { json } = await uploadCall(() => session.call("POST", `/api/v1/games/${encodeURIComponent(gameId)}/versions`, {
          body: { files: listed },
          key: idempotencyKey("version", origin, gameId, digest, [base, typeof known?.failedUpload === "string" ? `after:${known.failedUpload}` : undefined].filter(Boolean).join("\n") || undefined),
          noRetry: ["UPLOAD_IN_PROGRESS"],
        }));
        upload = json.upload;
        await saveGame(root, origin, { ...saved(), upload: { ...record, id: upload.id, ...startedBy(upload, root) } });
      };
      try {
        await version();
      } catch (failure) {
        const code = failure instanceof CliError ? failure.error.code : undefined;
        const recorded = known?.upload;
        const mine = code === "UPLOAD_IN_PROGRESS" && (typeof recorded?.id === "string" || recorded?.op === "version") && recorded.digest !== digest && runGone(recorded, root);
        const replacing = code === "UPLOAD_IN_PROGRESS" && !mine && flags["replace-upload"] === true;
        if (code === "UPLOAD_IN_PROGRESS" && recorded?.op === "create" && recorded.digest === digest && !runLive(recorded, root)) await create();
        else if (mine || replacing) {
          let stopped = mine ? recorded.id : undefined;
          if (replacing || (mine && typeof stopped !== "string")) {
            const view = await fetchGame();
            stopped = typeof view?.upload?.job === "string" ? view.upload.job : typeof view?.upload?.id === "string" ? view.upload.id : undefined;
          }
          if (stopped) {
            try {
              await session.call("DELETE", `/api/v1/jobs/${encodeURIComponent(stopped)}`, { key: idempotencyKey(`cancel:${stopped}`, origin, gameId, digest) });
            } catch (cancel) {
              if (!(cancel instanceof CliError && ["JOB_FINISHED", "JOB_NOT_FOUND"].includes(cancel.error.code))) throw cancel;
            }
          }
          if (!shown.step(replacing ? "Cancelled the upload" : "Cancelled old upload"))
            out.note(replacing ? "Cancelled the upload under way; uploading this build. A run still uploading it elsewhere will fail." : "Cancelled the stopped upload; uploading this build.");
          shown.status("Waiting for the stopped upload to end");
          for (const end = Date.now() + cancelWaitMs; ; ) {
            try {
              await version();
              break;
            } catch (later) {
              const busy = later instanceof CliError && later.error.code === "UPLOAD_IN_PROGRESS";
              const empty = later instanceof CliError && (later.error.code === "NO_VERSION" || gone(later));
              if (empty) {
                out.note("Its game had no version yet, so this build makes the game again.");
                known = undefined;
                pending = false;
                builds = [];
                base = undefined;
                back = false;
                await create();
                break;
              }
              if (busy && Date.now() + cancelPauseMs < end) {
                await delay(cancelPauseMs);
                continue;
              }
              if (busy) doing = undefined;
              if (busy)
                throw ownWords(cliError("UPLOAD_IN_PROGRESS", `The ${replacing ? "cancelled" : "stopped"} upload is still ending.`, `Run ${rerun} again in a minute.`, exitCodes.limit, { retryable: true, retryAfter: 60 }));
              throw later;
            }
          }
          shown.status("Uploading");
        } else if (code === "UPLOAD_IN_PROGRESS") {
          doing = undefined;
          throw busyUpload(out, { live: runLive(recorded, root), record: recorded?.id ? recorded : undefined, foreign: Boolean(recorded?.id) && !ours(recorded, root), again: rerun });
        }
        else if (gone(failure)) {
          const keptClaim = !flags["new-game"] && !session.envToken && session.entry?.agent ? await agentClaim(origin, out.env) : undefined;
          const held = keptClaim ? await agentCall(origin, out.env, `/api/v1/games/${encodeURIComponent(gameId)}`) : undefined;
          if (held?.id === gameId) {
            doing = undefined;
            throw await heldByAgent(origin, out, gameId, keptClaim);
          }
          if (me?.games === "made" && me?.claimed !== false && !flags["new-game"]) {
            doing = undefined;
            const failure = cliError(
              "GAME_NOT_FOUND",
              "This sign-in doesn't reach this folder's game.",
              `It reaches only the games made with the Nimble Fox CLI or your agents. Sign in with nimblefox login --all-games${out.originFlag ?? ""} for all your games, or run ${out.rerun?.(undefined, ["--new-game"]) ?? "nimblefox deploy --new-game"} for a new game.`,
              exitCodes.validation,
              { cause: "The game was made another way (on the site, or before the CLI's sign-ins were limited to its own games)." },
            );
            failure.next = [
              { command: asRun(`nimblefox login --device --all-games${out.originFlag ?? ""}`), why: "sign in again for all your games (the person approves it)" },
              ...(out.unprintable ? [] : [{ command: out.rerun?.(undefined, ["--new-game"]) ?? asRun("nimblefox deploy --new-game"), why: "make a new game instead" }]),
            ];
            throw ownWords(failure);
          }
          inTrail("The game this folder deployed before isn't in this account; making a new one.", heed(logUi));
          known = undefined;
          pending = false;
          builds = [];
          base = undefined;
          back = false;
          await create();
          shown.step("Made a new game");
        } else throw failure;
      }
    }

    if (!created) sayDrift(gameId);
    shown.status("Uploading");
    await sendParts(session, upload, files, shown);
    shown.step("Uploaded");
    if (!retry) doing = "Processing";
    shown.status("Processing the upload");
    let job;
    try {
      job = await waitForJob(session, upload.job ?? upload.id, shown, timeout);
    } catch (failure) {
      if (failure?.failedJob) {
        const state = await readState(root);
        state.project = randomBytes(16).toString("base64url");
        const entry = state.games?.[origin];
        if (entry?.id === gameId) {
          if (entry.upload?.op === "create" || created) delete state.games[origin];
          else {
            const { upload: _, ...rest } = entry;
            state.games[origin] = { ...rest, failedUpload: upload.id };
          }
        }
        await writeState(root, state);
        if (failure.error?.code === "BUNDLE_LAYOUT" && typeof failure.error.detail === "string") {
          const page = printable(relative(process.cwd(), join(build, "index.html")) || "index.html");
          const again = out.rerun?.() ?? `${runner()} deploy${out.originFlag ?? ""}`;
          failure.shown = { ...failure.shown, buildFix: /UTF-16/.test(failure.error.detail) ? `Save ${page} as UTF-8, then run ${again} again.` : `Put the whole build in the folder, ${page} at its root with the files it loads, then run ${again} again.` };
        }
      }
      throw failure;
    }
    shown.step("Processed");
    const version = job.version;
    doing = "Releasing";
    shown.status("Releasing");
    let turnOnAfter = false;
    if (multiplayer) {
      let view;
      try {
        view = await fetchGame();
      } catch (failure) {
        if (!gone(failure)) throw failure;
      }
      if (view && !view.multiplayer) sayAlone();
      else if (view?.multiplayer?.enabled === false && view.multiplayer.ownerOff === true && !flags.multiplayer && known?.deployOff !== true) {
        const command = out.unprintable ? undefined : out.rerun?.(undefined, ["--multiplayer"]);
        sayMultiplayer("MULTIPLAYER_LEFT_OFF", "Online play is turned off for this game, so this build is released to play alone; deploy left it off.", { command });
      } else if (view?.multiplayer?.enabled === false) turnOnAfter = true;
    }
    out.stopNote = `Stopped while releasing; it may have gone live. Run ${rerun} again: it checks, and releases this build if it isn't live.`;
    const releaseStart = Date.parse(session.lastDate);
    const { json: released } = await session.call("POST", `/api/v1/games/${encodeURIComponent(gameId)}/release`, {
      body: {},
      key: idempotencyKey("release", origin, gameId, digest, base),
      noRetry: ["NEWER_VERSION"],
      settle: async () => {
        const view = (await session.call("GET", `/api/v1/games/${encodeURIComponent(gameId)}`, { deadline: Date.now() + 10_000 })).json;
        return version && view?.publishedVersion === version ? { release: { version } } : undefined;
      },
    });
    const replay = Date.parse(released?.release?.publishedAt) < Math.max(serverStart, Number.isFinite(releaseStart) ? releaseStart : serverStart);
    if (turnOnAfter && !(released?.warnings ?? []).some((warning) => warning?.code === "LIMIT_REACHED")) {
      let ours = released?.release?.version === version && !replay;
      if (!ours) {
        try {
          ours = (await fetchGame())?.publishedVersion === version;
        } catch (failure) {
          if (!gone(failure)) throw failure;
        }
      }
      if (ours) {
        out.stopNote = `Stopped after the release: this build is live, and online play may be off. Run ${out.rerun?.(undefined, ["--multiplayer"]) ?? `${runner()} deploy${out.originFlag ?? ""} --multiplayer`} to turn it on.`;
        await turnOn(gameId, { alone: true, released: true });
      } else if (retry || !replay) sayMultiplayer("MULTIPLAYER_LEFT_OFF", `Another version is live, as ${replay ? "this run's release was answered from an earlier one" : "another deploy released after this run"}, so deploy left online play as it is.`, { keep: true });
    }
    if (capped && !session.warnings.some((warning) => warning.code === "LIMIT_REACHED")) {
      let after;
      try {
        after = await fetchGame();
      } catch (failure) {
        if (!gone(failure)) throw failure;
      }
      if (after?.multiplayer && after.multiplayer.enabled !== true)
        session.note({
          warnings: [
            {
              code: "LIMIT_REACHED",
              message: "This game was released, and plays alone: this account has online play on for as many games as an unclaimed account can.",
              fix: "Have the account's person claim it, which lifts the limit (nimblefox claim shows the link), then run nimblefox deploy --multiplayer to put the game online.",
              ...(Number.isSafeInteger(capped.limit) ? { limit: capped.limit } : {}),
              ...(Number.isSafeInteger(capped.used) ? { used: capped.used } : {}),
              game: gameId,
            },
          ],
        });
    }
    const releasedAt = released?.release?.version === version ? released.release.publishedAt : undefined;
    const check = async (view) => {
      const other = view && version && view.publishedVersion && view.publishedVersion !== version;
      if (other) await saveGame(root, origin, { id: gameId, version: view.publishedVersion, ...remembered(releasedAt) });
      if (other && replay && released?.release?.version === version) {
        if (!retry) throw replayed;
        throw cliError("RELEASE_REPLAYED", "The release sent again as a new version was answered from an earlier one too, so this build isn't live.", "Run nimblefox deploy again: this folder now knows the live version.", exitCodes.validation, { retryable: true, docs: new URL("/openapi.json", origin).href });
      }
      out.step(retry ? "New version released" : "Released");
      doing = undefined;
      out.space();
      if (!other) return false;
      warnings.push({ code: "OVERTAKEN", message: overtaken, version: view.publishedVersion });
      if (!out.json && !logUi.live) out.log(overtaken);
      return true;
    };
    const rollback = back ? { from: base, ...(firstReleasedAt ? { firstReleasedAt } : {}) } : undefined;
    const live = { id: gameId, version, digest, ...(released?.release ? { release: released.release } : {}), ...(base ? { base } : {}), ...(rollback ? { rollback } : {}), ...remembered(releasedAt) };
    return settled(undefined, version, released, live, { base, pending, check, rollback });
  }

  async function already(live, record) {
    out.lap();
    out.space();
    return settled(live, record.version, { release: record.release }, record, { base: record.base, again: true, rollback: record.rollback });
  }

  async function settled(shown, version, released, live, { base, pending = false, again = false, check = async () => false, rollback }) {
    const fetchGame = async () => (await session.call("GET", `/api/v1/games/${encodeURIComponent(live.id)}`)).json;
    let game = shown;
    let refused;
    const visibility = flags.visibility ?? (pending ? "unlisted" : undefined);
    if (visibility) {
      try {
        const { json } = await session.call("PATCH", `/api/v1/games/${encodeURIComponent(live.id)}`, {
          body: { visibility },
          key: idempotencyKey(`visibility:${visibility}`, origin, live.id, digest, base),
          noRetry: ["LISTING_PAUSED"],
        });
        game = json;
      } catch (failure) {
        const reviewed = visibility === "public" && failure instanceof CliError && Object.hasOwn(listingWarnings, failure.error?.code ?? "");
        if (!reviewed && !(visibility === "public" && failure instanceof CliError && listingRefusals.has(failure.error?.code))) {
          await check();
          throw failure;
        }
        let view = shown;
        try {
          view ??= await fetchGame();
        } catch {
          await check();
          throw failure;
        }
        if (reviewed) {
          refused = failure.error;
          game = view;
        } else {
          const overtook = await check(view);
          if (!overtook) await saveGame(root, origin, { ...live, ...pageSeen, ...(typeof view?.title === "string" ? { title: view.title } : {}) });
          const { json, human, page } = result(view, version, released, again, rollback, overtook);
          failure.extra = { ...failure.extra, game: json.game, version: json.version, play: json.play, release: json.release, visibility: json.visibility };
          failure.shown = { ...failure.shown, released: human, page, visibility: view?.visibility };
          throw failure;
        }
      }
    } else game ??= await fetchGame();
    const overtook = await check(game);
    if (!overtook) await saveGame(root, origin, { ...live, ...pageSeen, ...(typeof game?.title === "string" ? { title: game.title } : {}) });
    if (session.entry) await dropPending(out.env, origin);
    return result(game, version, released, again, rollback, overtook, await versionChecks(live.id, version), refused);
  }

  async function versionChecks(gameId, version) {
    if (!gameId || !version) return undefined;
    try {
      const { json } = await session.call("GET", `/api/v1/games/${encodeURIComponent(gameId)}/versions/${encodeURIComponent(version)}/checks`, { noRetry: true, timeoutMs: 10_000 });
      return json && typeof json === "object" && Array.isArray(json.checks) ? json : undefined;
    } catch {
      return undefined;
    }
  }

  function result(game, version, released, again = false, rollback, overtook = false, checks, refused) {
    const play = game?.play;
    const shown = game?.visibility;
    const ui = out.ui;
    const title = ui.bold(printable(game?.title ?? game?.id));
    const headline = again ? (updated.length ? `${ui.ok} Updated ${title} · ${fieldWords(updated)} changed; the build was already live` : `${ui.ok} Already live: nothing new to upload.`) : `${ui.ok} Deployed ${title} in ${out.total(Date.now() - started).replace(/ /g, "\u00a0")}`;
    const lines = [wrapUntrusted(headline, ui.width).replace(/\u00a0/g, " ")];
    const backTo = rollback && !(again && ui.live) ? `Back to ${Number.isFinite(Date.parse(rollback.firstReleasedAt)) ? `the build ${releasedWhen(rollback.firstReleasedAt, ui.live)}` : "an earlier build"}.` : undefined;
    if (backTo) lines.push(wrap(backTo, ui.width - 2, "", { even: true }).replace(/\u00a0/g, " ").split("\n").map((line) => `  ${line}`).join("\n"));
    const who = { private: "Private: only its owner can play it.", unlisted: "Unlisted: only people with the link can play it.", public: "Public: listed on the site for anyone to play." };
    if (typeof shown === "string" && Object.hasOwn(who, shown)) lines.push(wrap(who[shown], ui.width - 2).split("\n").map((line) => `  ${line}`).join("\n"));
    const answered = (value) => (value && typeof value === "object" && !Array.isArray(value) ? value : undefined);
    const listing = answered(game?.listing) ?? answered(released?.listing);
    const said = (text) => (typeof text === "string" && text ? ` ${printable(text)}` : "");
    const under = (text) => wrap(text, ui.width - 2, "", { cut: true, even: true }).split("\n").map((line) => `  ${line}`);
    const checkRows = (rows) => (Array.isArray(rows) ? rows : []).filter((row) => typeof row?.reason === "string").flatMap((row) => under(`${printable(row.reason)}${said(row.fix)}`));
    const noteRows = (notes) => (Array.isArray(notes) ? notes : []).filter((note) => typeof note === "string" && note).flatMap((note) => under(printable(note)));
    if (listing?.state === "pending") lines.push([...under(`In review: it appears in Explore once it's approved.${said(listing.message)}`), ...checkRows(listing.checks), ...noteRows(listing.notes)].join("\n"));
    const online = multiplayer && game?.multiplayer?.enabled === true ? game.multiplayer : undefined;
    const together = online && (online.playsOnline === false ? `Online play is on, but this version plays alone${typeof online.soloReason === "string" ? ` (${printable(online.soloReason)})` : ""}.` : quickPlay ? onlineWords : inviteOnlineWords);
    if (together) lines.push(wrap(together, ui.width - 2).split("\n").map((line) => `  ${line}`).join("\n"));
    const playLink = play && originLink(play, origin);
    const pageLink = !claim && game?.page && originLink(game.page, origin);
    if (flags.qr && playLink) {
      const wide = fitsQr(playLink) ? qrColumns(playLink) + 2 : undefined;
      const note = (text) => ui.dim(`  ${wrapUntrusted(text, ui.width - 2)}`);
      lines.push(
        "",
        wide === undefined
          ? note("The play link is too long to draw as a QR code.")
          : !ui.live
            ? note("No QR code off a terminal: open the Play link above.")
            : wide > ui.width
              ? note(`The QR code needs ${wide} columns; this window has ${ui.width}. Open the Play link above.`)
              : `  ${ui.dim("Scan to play")}\n${qrText(playLink, ui).replace(/^/gm, "  ")}`,
      );
    }
    const block = Boolean(claim) && (ui.live || ui.person === true);
    if (block) out.claimShown();
    const account = claim ? (block ? undefined : claimRow(claim, ui)) : agentMade(session) ? ["Account", `claimed by ${printable(me?.name ?? "its person")}`] : undefined;
    const linkRow = (label, link, sent, style) => [label, sent && (link ? ui.link(link, style(link)) : refusedLink(origin))];
    const claimPath = (link) => new URL(link).pathname.startsWith("/claim/");
    const shownRows = rows([linkRow("Play", playLink, play, (link) => ui.strong(link)), ...(claim ? [] : [linkRow("Build", pageLink, game?.page, ui.underline)]), ...(account ? [account] : [])], {
      width: ui.width,
      style: ui.dim,
      cut: true,
      whole: [playLink, pageLink, claim?.url],
      links: [playLink, pageLink].filter((link) => link && !claimPath(link)),
      guard: linkWords,
      ...(account?.[0] === "Account" ? { gap: 1 } : {}),
    });
    const watchLink = typeof game?.watch === "string" ? originLink(game.watch, origin) : undefined;
    const watching = watchLink ? ["", `Watch it live: ${ui.link(watchLink, ui.underline(watchLink))}`] : [];
    const found = (checks?.checks ?? []).filter((check) => check?.error && typeof check.error.code === "string" && (check.result === "warn" || check.result === "fail"));
    const checkWarnings = found.map((check) => ({ code: check.error.code, message: String(check.error.message ?? "") }));
    const held = checks?.servedTo === "owner" && found.find((check) => ["miner", "phishing"].includes(check.id));
    const heldLine = held ? ["", wrap(`${heed(ui)} Only you can play this version: ${printable(held.error.message ?? "")}`, ui.width, "  ", { even: true })] : [];
    const waitLine = checks?.result === "pending" ? ["", wrap(`${ui.dim("…")} Only you can play this version until its deploy checks finish. Nimble Fox runs them again by itself within minutes; until then, others who open it are told it is being checked.`, ui.width, "  ", { even: true })] : [];
    const asking = out.unprintable ? undefined : (out.rerun?.(undefined, ["--visibility", "public"], { drop: ["--visibility"] }) ?? rerun);
    const ask = (lead, again) => [...under(`${lead} ${asking ? `run${again ? " this again" : ""}:` : `run the same command${again ? " again" : " with --visibility public"}.`}`), ...(asking ? [commandLine(asking, ui.width, ui.bold)] : [])];
    const stays = `${shown === "private" || shown === "unlisted" ? `It's released, and stays ${shown}.` : "It's released."}`;
    const changeHead = wrap(`${heed(ui)} Not listed in Explore: Nimble Fox's checks found something to change.`, ui.width, "  ", { even: true });
    const refusal = refused && listingWarnings[refused.code];
    const notice = refusal
      ? [wrap(`${heed(ui)} Not listed in Explore: ${refusal.head}`, ui.width, "  ", { even: true }), ...checkRows(refused.checks), ...noteRows(refused.notes), ...ask(`${stays} ${refusal.when(refused)}`, true)]
      : listing?.state === "refused"
        ? [changeHead, ...checkRows(listing.checks), ...noteRows(listing.notes), ...ask(`${stays} Make the changes, then`)]
        : listing?.state === "held"
          ? typeof listing.message === "string" && listing.message
            ? [wrap(`${heed(ui)} Held for a check:${said(listing.message)}`, ui.width, "  ", { cut: true, even: true }), ...checkRows(listing.checks), ...noteRows(listing.notes)]
            : [wrap(`${heed(ui)} Out of Explore: Nimble Fox's checks found something to change.`, ui.width, "  ", { even: true }), ...checkRows(listing.checks), ...noteRows(listing.notes), ...ask("Make the changes, then")]
          : [];
    lines.push("", shownRows, ...watching, ...(block ? ["", claimLine(claim, ui)] : []), ...heldLine, ...waitLine, ...(notice.length ? ["", ...notice] : []), ...(overtook && ui.live ? ["", wrap(`${heed(ui)} ${overtaken}`, ui.width, "  ", { even: true })] : []));
    return {
      json: { game, version, play, visibility: shown, ...(listing ? { listing } : {}), release: released?.release, ...(again && !updated.length ? { unchanged: true } : {}), claim: claim && { ...claim, says: claimWords(claim).join(" ").replace(/\u00a0/g, " ") }, ...(updated.length ? { updated } : {}), ...(claim ? { next: [{ command: nextCommand("claim", ui), why: "show the claim link again" }] } : {}), warnings: [...warnings, ...session.warnings, ...checkWarnings, ...(refused ? [refused] : [])], ...(rollback ? { rollback } : {}), ...(multiplayer && game?.multiplayer ? { multiplayer: game.multiplayer } : {}), ...(watchLink ? { watch: game.watch } : {}), ...(checks ? { checks } : {}) },
      human: lines.join("\n"),
      page: pageLink && visible(shownRows).split("\n").some((line) => line.endsWith(pageLink)) ? pageLink : undefined,
    };
  }
}
