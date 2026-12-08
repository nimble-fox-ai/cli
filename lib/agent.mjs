import { createHash, randomBytes } from "node:crypto";
import { readFile, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { CliError, cliError, exitCodes, ownWords } from "./errors.mjs";
import { postForm, request } from "./http.mjs";
import { clientId, credentialsPath, entryFrom, readCredentials, writeCredentials } from "./credentials.mjs";
import { columns, rows, siteName, size, timeLeft, valueIndent, widest, wrap } from "./style.mjs";
import { version } from "./version.mjs";
import { asRun } from "./capabilities.mjs";

export const cliClient = `nimblefox-cli/${version}`;
const clientLimit = 100;
const markers = [["Claude Code", (env) => env.CLAUDE_CODE_CHILD_SESSION === "1"]];
const agentNamePattern = /^[\p{L}0-9 ._()/+:-]+$/u;
export const agentNameRule = "letters, digits, spaces and ._()/+:-, without :// or @";
const nameAllowed = (name) => agentNamePattern.test(name) && !name.includes("://") && !/\p{Default_Ignorable_Code_Point}/u.test(name) && Boolean(name.trim());
const nameLimit = clientLimit - ` via ${cliClient}`.length;
function brokenRule(given) {
  const name = given.trim();
  if (!name) return ["blank", "is blank"];
  if (/[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}\u2028\u2029]/u.test(given)) return ["control", "holds a control or invisible character"];
  if (given.includes("://")) return ["link", "holds ://"];
  if (!agentNamePattern.test(given)) return ["character", "holds a character other than letters, digits, spaces and ._()/+:-"];
  if (name.length > nameLimit) return ["long", `is longer than ${nameLimit} UTF-16 code units`];
  return nameAllowed(given) ? undefined : ["character", "holds a character other than letters, digits, spaces and ._()/+:-"];
}
export function agentName(env = {}) {
  const given = env.NIMBLEFOX_AGENT;
  const broken = typeof given === "string" && given !== "" ? brokenRule(given) : undefined;
  if (typeof given === "string" && given !== "" && !broken) return { name: given.trim() };
  const found = markers.filter(([, set]) => set(env));
  return { name: found.length === 1 ? found[0][0] : undefined, refused: broken };
}
export const agentHeader = (env = {}) => {
  const { name } = agentName(env);
  return name && /^[\x20-\x7e]+$/.test(name) ? { "Nimblefox-Agent": name } : {};
};
export const agentFields = (env = {}) => {
  const { name } = agentName(env);
  return { client: cliClient, ...(name ? { agent: name } : {}) };
};
export const agentOf = ({ client, agent } = {}) =>
  typeof agent === "string" && agent ? agent : typeof client === "string" ? /^(.+) via nimblefox-cli\/\S+$/.exec(client)?.[1] : undefined;
export const agentRefused = (name, [, words] = []) =>
  `NIMBLEFOX_AGENT ${words ?? "isn't a name this CLI sends"}, so this CLI sends ${name ? `${name} as the agent's name instead` : "no agent's name"} (it sends only ${agentNameRule}, up to ${nameLimit} UTF-16 code units).`;
const challengePath = "/api/v1/agent-accounts/challenge";
export const proofOfWork = { maxDifficulty: 26, maxTries: 2 ** 28 };
const maxChallenges = 3;
const progressMs = 5_000;

function leadingZeros(digest) {
  let zeros = 0;
  for (const byte of digest) {
    if (byte) return zeros + Math.clz32(byte) - 24;
    zeros += 8;
  }
  return zeros;
}

export async function solve(challenge, difficulty, { maxTries = proofOfWork.maxTries, progress } = {}) {
  const prefix = createHash("sha256").update(challenge, "utf8");
  let next = Date.now() + progressMs;
  for (let n = 0; n < maxTries; n++) {
    const nonce = n.toString(36);
    if (leadingZeros(prefix.copy().update(nonce, "utf8").digest()) >= difficulty) return nonce;
    if ((n & 0xffff) === 0xffff) {
      await new Promise(setImmediate);
      if (progress && Date.now() >= next) {
        progress(n + 1);
        next = Date.now() + progressMs;
      }
    }
  }
  throw cliError(
    "SERVER_ERROR",
    `The site's proof of work (${difficulty} bits) found no solution in ${maxTries.toLocaleString("en-US")} tries.`,
    "Run nimblefox deploy again: it asks for a fresh challenge.",
    exitCodes.server,
    { retryable: true },
  );
}

const pendingPath = (env) => join(dirname(credentialsPath(env)), "pending.json");
async function readPending(path) {
  try {
    const file = JSON.parse(await readFile(path, "utf8"));
    if (file && typeof file.origins === "object" && file.origins) return file;
  } catch {}
  return { version: 1, origins: {} };
}
async function setPending(path, origin, call) {
  if (!call && !(await readPending(path)).origins[origin]) return;
  const file = await readPending(path);
  file.origins = { ...file.origins, [origin]: call };
  if (Object.values(file.origins).some(Boolean)) await writeCredentials(file, path);
  else await rm(path, { force: true });
}

export const dropPending = (env, origin) => setPending(pendingPath(env), origin, undefined);

async function newCall(session, out, progress, told, fields) {
  let challenge;
  try {
    ({ json: challenge } = await request(session.origin, "GET", challengePath, { headers: session.agent, onRetry: session.retry }));
  } catch (failure) {
    const status = failure instanceof CliError ? failure.status ?? failure.error.status : undefined;
    if (status === 401 || status === 404) await session.call("GET", "/api/v1/me");
    throw failure;
  }
  const difficulty = challenge?.difficulty;
  if (typeof challenge?.challenge === "string" && Number.isInteger(difficulty) && difficulty > proofOfWork.maxDifficulty)
    throw cliError(
      "SERVER_ERROR",
      `${session.origin} asks for a ${difficulty}-bit proof of work for a new agent account; the CLI solves up to ${proofOfWork.maxDifficulty} bits.`,
      `The site's agent-account-difficulty setting is above the ${proofOfWork.maxDifficulty} bits the CLI solves. Sign in with nimblefox login instead, or run the deploy again once the setting is ${proofOfWork.maxDifficulty} or lower.`,
      exitCodes.server,
      { signIn: "device" },
    );
  if (typeof challenge?.challenge !== "string" || !Number.isInteger(difficulty) || difficulty < 0 || difficulty > proofOfWork.maxDifficulty)
    throw Object.assign(cliError(
      "SERVER_ERROR",
      `${session.origin} answered ${challengePath} with no challenge the CLI can solve (difficulty ${JSON.stringify(difficulty)}; it solves up to ${proofOfWork.maxDifficulty} bits).`,
      "Check that the origin is a Nimble Fox site (--origin or NIMBLEFOX_ORIGIN), or sign in with nimblefox login.",
      exitCodes.server,
    ), { shown: { originCheck: true } });
  const versionBytes = Number.isSafeInteger(challenge.limits?.versionBytes) && challenge.limits.versionBytes > 0 ? challenge.limits.versionBytes : 50_000_000;
  if (Number.isFinite(out.buildBytes) && out.buildBytes > versionBytes)
    throw Object.assign(
      ownWords(cliError(
        "LIMIT_VERSION_BYTES",
        `This build is ${size(out.buildBytes)}; a deploy with no sign-in takes ${size(versionBytes)} a version.`,
        "Make the build smaller (compress images and audio, leave out files the game doesn't load), or sign in with nimblefox login for more room; then run nimblefox deploy again.",
        exitCodes.limit,
        { retryable: false, limit: versionBytes, used: out.buildBytes, cause: "No agent account was made: it couldn't hold this build." },
      )),
      { next: [{ command: asRun(`nimblefox login${out.originFlag ?? ""}`), why: "sign in for more room" }] },
    );
  told();
  if (!out.status("Making an agent account", { still: false })) out.log(`Solving the site's proof of work (${difficulty} bits).`);
  const started = Date.now();
  const nonce = await solve(challenge.challenge, difficulty, {
    progress:
      progress &&
      !out.logUi.live &&
      ((tries) => out.log(`Still solving: ${tries.toLocaleString("en-US")} tries in ${Math.round((Date.now() - started) / 1000)} s.`)),
  });
  return { key: randomBytes(24).toString("base64url"), body: JSON.stringify({ ...fields, challenge: challenge.challenge, nonce }) };
}

export async function makeAccount(session, out, head = () => {}) {
  try {
    return await newAccount(session, out, head);
  } catch (failure) {
    throw accountLimited(failure, out.originFlag ?? "", out.loginPublish ?? "");
  }
}
export const loginSays = "Your agent asks you to approve its sign-in to Nimble Fox, so it can put your game in your account.";
const hourMs = 3_600_000;
const noWaitLogin = "nimblefox login --device --no-wait";
const noWaitWords = (flag, login = flag) => `If your shell stops long commands, run ${noWaitLogin}${login} for the link and code, then nimblefox login${login} to wait for the approval.`;
const leftTo = (resetsAt) => `(in ${timeLeft(Date.parse(resetsAt) - Date.now())})`;
export const accountLimitFix = ({ resetsAt, signIn, soon, flag = "", login = flag }, { instant = false } = {}) =>
  signIn
    ? soon && resetsAt
      ? `${instant ? `New agent accounts open again at ${claimTime(resetsAt, { left: true, within: hourMs + 60_000 })}: run nimblefox deploy${flag} again then` : `Run nimblefox deploy${flag} again once new agent accounts open ${leftTo(resetsAt)}`}, or sign in now with nimblefox login --device${login} (the person approves it once). ${noWaitWords(flag, login)}`
      : `Run nimblefox login --device${login} now, then send your person its Open link and code to approve once. ${noWaitWords(flag, login)}${instant && resetsAt ? ` New agent accounts open again at ${claimTime(resetsAt)}.` : ""}`
    : resetsAt
      ? `Run nimblefox deploy${flag} again once new agent accounts open ${leftTo(resetsAt)}.`
      : `New agent accounts are used up for now: run nimblefox deploy${flag} again later.`;
function accountLimited(failure, flag = "", publish = "") {
  const login = `${publish}${flag}`;
  if (!(failure instanceof CliError) || failure.error?.code !== "RATE_LIMITED") return failure;
  const sent = Date.parse(failure.error.resetsAt);
  const after = Number(failure.error.retryAfter);
  const at = Number.isFinite(sent) ? sent : Number.isFinite(after) && after > 0 ? Date.now() + after * 1000 : undefined;
  const resetsAt = at === undefined ? null : new Date(at).toISOString();
  const signIn = failure.error.signIn === "device";
  const scope = ["address", "network", "everyone"].includes(failure.error.scope) ? failure.error.scope : undefined;
  const limit = Number.isInteger(failure.error.limit) && failure.error.limit > 0 ? failure.error.limit : undefined;
  const window = ["hour", "day"].includes(failure.error.window) ? failure.error.window : undefined;
  const block = typeof failure.error.block === "string" && /^ipv6\/\d{1,3}$/.test(failure.error.block) ? failure.error.block.slice(4) : undefined;
  const shared = failure.error.shared === true;
  const wait = Number.isFinite(after) && after > 0 ? after * 1000 : at === undefined ? undefined : at - Date.now();
  const soon = wait !== undefined && wait <= hourMs;
  failure.shown = { ...failure.shown, accountLimit: { resetsAt, signIn, scope, limit, window, block, shared, soon, flag, login } };
  if (signIn)
    failure.extra = {
      ...failure.extra,
      login: { command: asRun(`nimblefox login${login}`), device: asRun(`${noWaitLogin}${login}`), needsHuman: true, approval: "person", resetsAt, fix: asRun(accountLimitFix({ resetsAt, signIn, soon, flag, login }, { instant: true })), says: loginSays },
    };
  return failure;
}
const namesOf = (call) => {
  try {
    const { client, agent } = JSON.parse(call.body);
    if (typeof client === "string") return { client, ...(agentOf({ client, agent }) ? { agentName: agentOf({ client, agent }) } : {}) };
  } catch {}
  return { client: cliClient };
};
async function newAccount(session, out, head) {
  const path = pendingPath(out.env);
  const fields = agentFields(out.env);
  const { refused } = agentName(out.env);
  const progress = !out.json && Boolean(out.stderr?.isTTY);
  let said = false;
  const told = () => {
    if (said) return;
    said = true;
    if (out.logUi.live) head();
    else out.log(out.logUi.dim(wrap(`No sign-in is stored for ${siteName(session.origin)}: making an agent account for this deploy, which a person can claim later.`, out.logUi.width, "", { cut: true })));
  };
  let warned = !refused;
  const warn = () => {
    if (warned) return;
    warned = true;
    const message = agentRefused(fields.agent, refused);
    session.warnings.push({ code: "AGENT_NAME_REFUSED", message, rule: refused[0], sent: fields.agent ?? null });
    out.log(wrap(`${heedMark(out.logUi)} ${message}`, out.logUi.width, "  ", { cut: true }));
  };
  let call = (await readPending(path)).origins[session.origin];
  if (call) told();
  for (let tries = 1; ; tries++) {
    if (!call) {
      call = await newCall(session, out, progress, () => (told(), warn()), fields);
      await setPending(path, session.origin, call);
    }
    let json;
    try {
      ({ json } = await request(session.origin, "POST", "/api/v1/agent-accounts", {
        headers: { ...session.agent, "Idempotency-Key": call.key, "Content-Type": "application/json" },
        body: Buffer.from(call.body),
        idempotent: true,
        noRetry: ["CHALLENGE_INVALID"],
        onRetry: session.retry,
      }));
    } catch (failure) {
      const status = failure instanceof CliError ? failure.status ?? failure.error.status : undefined;
      if (status >= 400 && status < 500) await setPending(path, session.origin, undefined);
      if (failure instanceof CliError && failure.error.code === "CHALLENGE_INVALID" && tries < maxChallenges) {
        call = undefined;
        continue;
      }
      throw failure;
    }
    if (typeof json?.access_token !== "string" || typeof json?.refresh_token !== "string")
      throw cliError("SERVER_ERROR", `${session.origin} made an agent account but sent no tokens for it.`, "Run nimblefox deploy again.", exitCodes.server);
    await session.store({ ...entryFrom(json, ["games", "offline_access"]), unclaimed: true, ...namesOf(call) });
    await setPending(path, session.origin, undefined);
    if (!out.step("Made an agent account")) out.log(out.logUi.dim(`Made an unclaimed agent account; its tokens are in ${session.path}.`));
    return;
  }
}

const heedMark = (ui) => (ui.color ? ui.bold(ui.warn("!")) : "!");

export function originLink(url, origin) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {}
  return typeof url === "string" && parsed?.href === url && !parsed.username && !parsed.password && parsed.origin === new URL(origin).origin ? url : undefined;
}

export const refusedLink = (origin) => `(the site's link isn't on ${origin}, so it isn't shown)`;
export const tooWide = "(too wide to show here; widen the terminal to see it)";
export const tooLong = "(too long to show here)";
export const linkWords = (link, column) => (columns(link) <= widest - column ? tooWide : tooLong);

export function checkedClaimUrl(url, origin) {
  if (originLink(url, origin) && /^[^?#]*$/.test(url) && /^\/claim\/[A-Za-z0-9-]+$/.test(new URL(url).pathname)) return url;
  throw cliError(
    "SERVER_ERROR",
    `${origin} sent a claim link that isn't on ${origin}/claim/, so the CLI doesn't show it.`,
    "Check that --origin (or NIMBLEFOX_ORIGIN) is the Nimble Fox site you meant, then run the command again.",
    exitCodes.server,
  );
}

export function claimOf(me, origin) {
  if (me?.claimed !== false) return null;
  const url = checkedClaimUrl(me.claim?.url, origin);
  return { url, code: new URL(url).pathname.slice("/claim/".length), offlineAt: isoDate(me.offlineAt), deleteAt: isoDate(me.deleteAt) };
}
const isoDate = (value) => {
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
};
export function stateOf(me) {
  if (me?.claimed !== false) return "claimed";
  const ends = Date.parse(me.claim?.expiresAt ?? me.deleteAt);
  return ends <= Date.now() ? "expired" : "unclaimed";
}
const midnight = (time) => {
  const date = new Date(time);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
};
export const calendarDays = (value) => Math.round((midnight(Date.parse(value)) - midnight(Date.now())) / 86_400_000);
const daysWords = (days) => `${days} ${Math.abs(days) === 1 ? "day" : "days"}`;
const inDays = (value) => `in ${daysWords(calendarDays(value))}`;
const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const dayMonth = (value) => {
  const date = new Date(Date.parse(value));
  return Number.isFinite(date.getTime()) ? `${date.getDate()} ${months[date.getMonth()]}` : undefined;
};
export function deletedBy(deleteAt, { inside = false } = {}) {
  const time = claimTime(deleteAt, { left: true, inside });
  return time ? `${deleted.slice(0, -1)} at ${time}` : undefined;
}
export function claimBy(deleteAt, { inside = false } = {}) {
  const time = claimTime(deleteAt, { left: true, inside });
  return time ? `claim by ${time}` : undefined;
}
export const zoned = (at) => {
  const time = new Date(at);
  const clock = `${String(time.getHours()).padStart(2, "0")}:${String(time.getMinutes()).padStart(2, "0")}`;
  const day = time.toDateString() === new Date().toDateString() ? clock : `${clock} on ${dayMonth(at)}`;
  const zone = new Intl.DateTimeFormat("en-GB", { timeZoneName: "short" }).formatToParts(time).find((part) => part.type === "timeZoneName")?.value;
  return zone ? `${day} ${zone}` : day;
};
export const clockAt = (at, live) => (live ? zoned(at) : claimTime(at));
export function claimTime(deleteAt, { left = false, within = dayMs, inside = false } = {}) {
  const time = Date.parse(deleteAt);
  if (!Number.isFinite(time)) return undefined;
  const shown = new Date(Math.floor(time / 60_000) * 60_000).toISOString().replace(/:00\.000Z$/, "Z");
  const ms = time - Date.now();
  if (!(left && ms > 0 && ms < within)) return shown;
  return inside ? `${shown}, in ${timeLeft(ms)}` : `${shown} (in ${timeLeft(ms)})`;
}
export function restRow(offlineAt, { inside = false } = {}) {
  const time = Date.parse(offlineAt);
  if (!Number.isFinite(time)) return undefined;
  return time <= Date.now() ? `its games don't play for others, since ${claimTime(offlineAt)}` : `its games stop playing for others at ${claimTime(offlineAt, { left: true, inside })}`;
}
export const claimRow = (claim, ui) => {
  const by = deletedBy(claim.deleteAt, { inside: true });
  const rest = restRow(claim.offlineAt, { inside: true }) ?? "its games stop playing for others";
  return [
    "Claim",
    `${ui.strong(claim.url)} ${ui.dim(
      Date.parse(claim.offlineAt) <= Date.now()
        ? `(for the person the agent works for; while it is unclaimed, ${rest}${by ? `; ${by}` : ""})`
        : `(for the person the agent works for; unless it is claimed, ${rest}${by ? `; ${by}` : ""})`,
    )}`,
  ];
};
export const glued = (text) => text.replace(/ /g, "\u00a0");
const dayMs = 86_400_000;
export const deleted = "the account and its games are due to be deleted.";
export function lastDay(claim) {
  const left = Date.parse(claim?.deleteAt) - Date.now();
  return left > 0 && left < dayMs ? timeLeft(left) : undefined;
}
export function claimWords(claim, { what = "the game", plural = false, subject, heading = false, strong = (time) => time } = {}) {
  const [they, stop, doesnt] = plural ? [subject ?? "they", "stop", "don't"] : ["it", "stops", "doesn't"];
  const now = Date.now();
  const offline = Date.parse(claim.offlineAt);
  const signIn = "sign in or make a free account.";
  if (offline > now) {
    const left = glued(offline - now < dayMs ? `in ${timeLeft(offline - now)}` : inDays(claim.offlineAt));
    const gone = Number.isFinite(Date.parse(claim.deleteAt)) ? [`Unclaimed, ${deleted.slice(0, -1)} ${glued(`on ${dayMonth(claim.deleteAt)}`)}.`] : [];
    return [`Open this link to claim ${what}: ${signIn}`, `If not claimed, ${they} ${stop} playing for others ${offline - now < dayMs ? left : `${glued(`on ${dayMonth(claim.offlineAt)}`)}, ${left}`}.`, ...gone];
  }
  const until = dayMonth(claim.deleteAt);
  const left = lastDay(claim);
  if (left)
    return heading
      ? [`Open this link to claim ${what}: ${signIn}`, ...(offline <= now ? [`Until claimed, ${they} ${doesnt} play for others.`] : []), `Unclaimed by then, ${deleted}`]
      : [`Open this link within\u00a0${strong(glued(left))} to claim ${what}: ${signIn}`, `Unclaimed by then, ${deleted}`];
  if (Number.isFinite(offline) && until) return [`Open this link to claim ${what}: ${signIn}`, `Until claimed, ${they} ${doesnt} play for others.`, `Unclaimed, ${deleted.slice(0, -1)} ${glued(`on ${until}`)}.`];
  return [`Open this link to claim ${what}: ${signIn}`, `If not claimed, ${they} ${stop} playing for others.`];
}
export const soonDue = (offlineAt) => {
  const left = Date.parse(offlineAt) - Date.now();
  return left > 0 && left < 3 * dayMs;
};
export function claimLine(claim, ui, words) {
  if (!ui.live && !ui.person) return rows([claimRow(claim, ui)], { width: ui.width, style: ui.dim, cut: true, whole: [claim.url] });
  const row = rows([["Claim", ui.link(claim.url, ui.strong(claim.url))]], { width: ui.width, style: ui.dim, cut: true, whole: [claim.url], links: [claim.url], guard: linkWords, keep: [claim.url] });
  const stacked = columns(claim.url) > ui.width - valueIndent.length;
  const indent = stacked || ui.width - valueIndent.length < 20 ? "  " : valueIndent;
  const widest = Math.max(10, Math.min(ui.width, 100) - indent.length);
  const measure = (sentence) => (columns(sentence) <= widest ? widest : Math.max(10, Math.min(ui.width, 80) - indent.length));
  const fit = (word, room) => {
    if (columns(word) <= room || !word.includes("\u00a0")) return word;
    const at = word.indexOf("\u00a0");
    return `${word.slice(0, at)} ${fit(word.slice(at + 1), room)}`;
  };
  const set = (sentence, hang = 0) => {
    const room = measure(`${" ".repeat(hang)}${sentence}`) - hang;
    return wrap(sentence.split(" ").map((word) => fit(word, room)).join(" "), room, "", { cut: true, even: true }).replace(/\u00a0/g, " ").split("\n");
  };
  const phrased = (sentence, hang = 0) => {
    const lines = set(sentence, hang);
    if (lines.length < 2) return lines;
    for (const mark of [": ", ", "]) {
      const at = sentence.indexOf(mark);
      if (at < 0) continue;
      const parts = [...set(sentence.slice(0, at + 1), hang), ...set(sentence.slice(at + 2), hang)];
      if (parts.length <= lines.length) return parts;
    }
    return lines;
  };
  const soon = soonDue(claim.offlineAt);
  const [first, ...rest] = claimWords(claim, { ...words, strong: ui.bold });
  const weight = (index) => (soon || index === 0 ? (line) => line : ui.dim);
  const lines = rest.flatMap((sentence, index) =>
    soon && index === 0 ? phrased(sentence, 2).map((line, at) => indent + (at ? `  ${line}` : `${heedMark(ui)} ${line}`)) : phrased(sentence).map((line) => indent + weight(index)(line)),
  );
  return [row, ...phrased(first).map((line) => indent + line), ...lines].join("\n");
}
export function restWords(claim) {
  const now = Date.now();
  const offline = Date.parse(claim.offlineAt);
  if (!Number.isFinite(offline)) return "If not claimed, its games stop playing for others.";
  if (offline <= now) return "Until claimed, its games don't play for others.";
  const left = glued(offline - now < dayMs ? `in ${timeLeft(offline - now)}` : inDays(claim.offlineAt));
  return `If not claimed, its games stop playing for others ${offline - now < dayMs ? left : `${glued(`on ${dayMonth(claim.offlineAt)}`)}, ${left}`}.`;
}
export function soonWords(warning, command, strong = (time) => time) {
  const offline = Date.parse(warning?.offlineAt);
  const now = Date.now();
  const left = lastDay({ deleteAt: warning?.claim?.expiresAt });
  const run = ` Run ${command} claim for its link.`;
  if (left) return `${strong(glued(left))} left to claim this account.${run}`;
  if (offline > now) {
    const when = glued(offline - now < dayMs ? `in ${timeLeft(offline - now)}` : inDays(warning.offlineAt));
    return `This account isn't claimed yet: its games stop playing for others ${offline - now < dayMs ? when : `${glued(`on ${dayMonth(warning.offlineAt)}`)}, ${when}`}.${run}`;
  }
  return `This account isn't claimed yet, so its games don't play for others.${run}`;
}

export function expiredWhen(value) {
  const time = Date.parse(value);
  if (!Number.isFinite(time)) return "on\u00a0an\u00a0unknown\u00a0date";
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const shown = dayMonth(value);
  return shown === dayMonth(new Date().toISOString()) ? "today" : shown === dayMonth(yesterday.toISOString()) ? "yesterday" : glued(`on ${shown}`);
}

export async function noteClaimed(session, me) {
  if (session.entry?.unclaimed === true && me?.claimed === true) await session.store({ ...session.entry, unclaimed: false });
}
export const agentMade = (session) => typeof session.entry?.unclaimed === "boolean";

export function claimExpired(me, origin) {
  const failure = cliError(
    "CLAIM_EXPIRED",
    `This agent account was never claimed, and its claim link has expired; ${deleted}`,
    "Run nimblefox logout, then nimblefox deploy: it releases the game again in a new account and prints that account's claim link.",
    exitCodes.auth,
    { needsHuman: false, ...(origin ? { docs: new URL("/auth.md#lifetime", origin).href } : {}) },
  );
  failure.shown = { expiredAt: me?.claim?.expiresAt ?? me?.deleteAt ?? "" };
  return failure;
}

export const notClaimed = (claim) =>
  cliError(
    "NOT_CLAIMED",
    "This account is an agent's own, which no person has claimed yet, so its games can't be public.",
    `The person the agent works for opens the claim link in action.url (${claim.url}), signs in or makes a free account, and claims it; listing a game publicly then needs their leave too. ${
      Date.parse(claim.offlineAt) <= Date.now()
        ? "Until then its games don't play for others, and it takes no new uploads."
        : "Until then a game is unlisted (the default, a link that works for anyone who has it) or private."
    }`,
    exitCodes.auth,
    {
      needsHuman: true,
      action: { url: claim.url, says: "Your agent made a Nimble Fox account for your game. Open this link, sign in or make a free account, and claim it to keep the game and share it." },
    },
  );

export async function agentCall(origin, env, path) {
  const file = credentialsPath(env);
  const record = (await readCredentials(file)).origins[origin]?.agent;
  if (!record || typeof record.refreshToken !== "string") return undefined;
  const deadline = Date.now() + 5_000;
  const refresh = async () => {
    const { json } = await postForm(origin, "/oauth/token", { grant_type: "refresh_token", refresh_token: record.refreshToken, client_id: clientId }, { deadline });
    const fresh = entryFrom(json);
    const current = await readCredentials(file);
    if (current.origins[origin]?.agent) {
      current.origins[origin] = { ...current.origins[origin], agent: { ...current.origins[origin].agent, accessToken: fresh.accessToken, refreshToken: fresh.refreshToken ?? record.refreshToken, expiresAt: fresh.expiresAt } };
      await writeCredentials(current, file);
    }
    return fresh.accessToken;
  };
  const read = (access) => request(origin, "GET", path, { headers: { ...agentHeader(env), Authorization: `Bearer ${access}` }, deadline });
  try {
    const fresh = !(Date.parse(record.expiresAt) > Date.now() + 30_000);
    const access = fresh ? await refresh() : record.accessToken;
    try {
      return (await read(access)).json;
    } catch (failure) {
      if (fresh || !(failure instanceof CliError && failure.error.code === "AUTH_INVALID")) throw failure;
      return (await read(await refresh())).json;
    }
  } catch {
    return undefined;
  }
}
export const agentRecord = (entry) => ({
  accessToken: entry.accessToken,
  refreshToken: entry.refreshToken,
  expiresAt: entry.expiresAt,
  ...(typeof entry.client === "string" ? { client: entry.client } : {}),
  ...(typeof entry.agentName === "string" ? { agentName: entry.agentName } : {}),
  ...(Array.isArray(entry.scopes) ? { scopes: entry.scopes } : {}),
});
export async function dropAgent(origin, env) {
  const file = credentialsPath(env);
  const current = await readCredentials(file);
  const entry = current.origins[origin];
  if (!entry?.agent) return;
  const { agent: _, ...rest } = entry;
  current.origins[origin] = rest;
  await writeCredentials(current, file);
}
export async function agentState(origin, env) {
  const me = await agentCall(origin, env, "/api/v1/me");
  if (!me) return undefined;
  if (me.claimed === true || stateOf(me) === "expired") {
    await dropAgent(origin, env);
    return me.claimed === true ? { claimedBy: { id: me.id ?? null, name: me.name ?? null } } : { expired: true };
  }
  return { claim: claimOf(me, origin) };
}
export const agentClaim = async (origin, env) => (await agentState(origin, env))?.claim;
