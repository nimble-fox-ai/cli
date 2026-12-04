import { createHash, randomBytes } from "node:crypto";
import { rm } from "node:fs/promises";
import { createServer } from "node:http";
import { hostname } from "node:os";
import { setTimeout as delay } from "node:timers/promises";
import { accessWords as grantWords } from "./access-words.mjs";
import { agentClaim, agentOf, agentRecord, claimBy, claimLine, claimOf, claimTime, clockAt, dayMonth, deleted, dropPending, expiredWhen, glued, lastDay, originLink, restRow, restWords, soonDue, stateOf } from "./agent.mjs";
import { boldCommands, commandText, withSite } from "./args.mjs";
import { expiredHead, expiredNext, expiredWords, headLine, heed, lastDayHead, nextBlock, nextCommand } from "./claim.mjs";
import { CliError, cliError, exitCodes, usageError } from "./errors.mjs";
import { OutOfTime, postForm } from "./http.mjs";
import { clientId, credentialsPath, entryFrom, loginScopes, publishScopes, readCredentials, storeEntry, writeCredentials } from "./credentials.mjs";
import { openUrl } from "./open.mjs";
import { asRun, runner } from "./capabilities.mjs";
import { Session } from "./session.mjs";
import { columns, headWrap, printable, rows, siteName, timeLeft, valueIndent, wrap, wrapUntrusted } from "./style.mjs";

export function accessWords(scopes = [], { games, agent = false } = {}) {
  const reach = agent ? "agent" : games === "made" || games === "all" ? games : scopes.includes("games:all") ? "all" : undefined;
  const words = [];
  if (reach) words.push(...grantWords({ scopes, reach }).map((line) => (agent ? line.replace(/, where your plan allows$/, "") : line)));
  else {
    if (scopes.includes("games")) words.push("See your games", "Create games and change them");
    if (scopes.includes("publish")) words.push("List your games publicly, where Nimble Fox allows it");
  }
  for (const scope of scopes) if (!["games", "games:all", "publish", "offline_access"].includes(scope)) words.push(printable(scope));
  return words.join(" · ");
}

const homePath = (path, env) => (env.HOME && path.startsWith(`${env.HOME}/`) ? `~${path.slice(env.HOME.length)}` : path);

const deviceGrant = "urn:ietf:params:oauth:grant-type:device_code";
const projectSite = (out) => (out.siteFrom === "file" ? " (this project's site)" : "");
const loopbackWaitMs = 15 * 60_000;

const claimReadMs = 5_000;
async function claimBeforeDropping(origin, out) {
  const session = new Session(origin, { env: { ...out.env, NIMBLEFOX_TOKEN: "" }, log: out.note, soon: out.soon, retry: out.retry });
  if ((await session.source()) !== "stored" || session.entry.unclaimed !== true) return undefined;
  const ui = out.logUi;
  let claim;
  try {
    const { json: me } = await session.call("GET", "/api/v1/me", { deadline: Date.now() + claimReadMs });
    if (stateOf(me) === "expired") {
      if (ui.live) out.log(`${headLine(`${heed(ui)} ${expiredHead(me)}`, siteName(origin), ui)}\n${wrap(expiredWords, ui.width - 2, "", { even: true }).split("\n").map((line) => `  ${line}`).join("\n")}\n`);
      else out.log(wrap(`The agent account signed in here on ${siteName(origin)} was never claimed, and its claim link has expired.`, ui.width, "", { cut: true }));
      return { expired: true };
    }
    claim = claimOf(me, origin);
  } catch (failure) {
    if (failure instanceof OutOfTime) {
      out.log(ui.dim(`The agent account's claim link couldn't be read: ${siteName(origin)} didn't answer within ${claimReadMs / 1000} s.`));
      return undefined;
    }
    if (!(failure instanceof CliError)) throw failure;
    out.note(ui.dim(`The agent account's claim link couldn't be read (${printable(failure.error.code)}: ${printable(failure.error.message)}).`));
    return undefined;
  }
  showClaim(claim, origin, out);
  return claim;
}
async function askYes(question) {
  const { createInterface } = await import("node:readline/promises");
  const asked = createInterface({ input: process.stdin, output: process.stderr });
  try {
    return /^\s*y(es)?\s*$/i.test(await asked.question(question));
  } finally {
    asked.close();
  }
}
function showClaim(claim, origin, out, made = false) {
  const ui = out.logUi;
  const what = made ? "The agent account this computer made" : "The agent account here";
  if (claim && ui.live) {
    out.claimShown();
    const left = lastDay(claim);
    const head = left ? `${lastDayHead(left, ui)} ${what[0].toLowerCase()}${what.slice(1)}` : `${heed(ui)} ${what} isn't claimed yet`;
    out.log(`${headLine(head, siteName(origin), ui)}\n\n${claimLine(claim, ui, { what: "the account and its games", plural: true, heading: true })}\n`);
  }
  else if (claim) out.log(`${wrap(`${made ? "The agent account this computer made" : "The agent account signed in here"} on ${ui.bold(siteName(origin))} isn't claimed yet; its person can still claim it and its games.`, ui.width, "", { cut: true })}\n${claimLine(claim, ui)}`);
}

const devicePath = (env) => credentialsPath(env);
async function readDevice(path) {
  const file = await readCredentials(path);
  return { ...file, devices: file.devices && typeof file.devices === "object" ? file.devices : {} };
}
async function setDevice(path, origin, code) {
  const file = await readDevice(path);
  if (!code && !file.devices[origin]) return;
  const devices = { ...file.devices };
  if (code) devices[origin] = code;
  else delete devices[origin];
  const { devices: _, ...rest } = file;
  if (!Object.keys(devices).length && !Object.keys(rest.origins ?? {}).length) return rm(path, { force: true });
  await writeCredentials(Object.keys(devices).length ? { ...rest, devices } : rest, path);
}
async function savedCode(env, origin, publish = false) {
  const path = devicePath(env);
  const code = (await readDevice(path)).devices[origin];
  const valid = code && typeof code.deviceCode === "string" && typeof code.userCode === "string" && Date.parse(code.expiresAt) > Date.now();
  if (code && !valid) await setDevice(path, origin, undefined);
  if (valid && publish && !String(code.scope ?? "").split(" ").includes("publish")) return undefined;
  return valid ? code : undefined;
}
export const dropDevice = (env, origin) => setDevice(devicePath(env), origin, undefined);

export async function login({ flags, origin, out }) {
  const noWait = flags["no-wait"] === true;
  if (noWait && !flags.device) throw usageError("--no-wait only goes with --device: only the device flow has a code to save.", "Run nimblefox login --device --no-wait.");
  const asked = flags.publish === true ? publishScopes : loginScopes;
  const scopes = flags["all-games"] === true ? asked.flatMap((scope) => (scope === "games" ? ["games", "games:all"] : [scope])) : asked;
  const stale = (await readDevice(devicePath(out.env))).devices[origin];
  if (!noWait && stale && typeof stale.deviceCode === "string" && !(Date.parse(stale.expiresAt) > Date.now())) {
    await setDevice(devicePath(out.env), origin, undefined);
    throw cliError("EXPIRED_TOKEN", `The sign-in code from ${clockAt(Date.parse(stale.issuedAt ?? "") || Date.parse(stale.expiresAt) - 600_000, out.logUi.live)} expired before it was approved.`, "Run nimblefox login --device --no-wait for a new code, then nimblefox login --device to wait for the person's approval.", exitCodes.auth);
  }
  const saved = await savedCode(out.env, origin, flags.publish === true);
  if (noWait) return deviceLogin(origin, out, flags.open, { saved, noWait, scopes });
  const before = await claimBeforeDropping(origin, out);
  const claim = before?.expired ? undefined : before;
  const path = credentialsPath(out.env);
  const keptClaim = !claim && (await readCredentials(path)).origins[origin]?.agent ? await agentClaim(origin, out.env) : undefined;
  const tokens = flags.device || saved ? await deviceLogin(origin, out, flags.open, { saved, scopes }) : await loopbackLogin(origin, out, flags.open, scopes);
  const entry = entryFrom(tokens, saved?.scope ? saved.scope.split(" ") : scopes);
  const current = (await readCredentials(path)).origins[origin];
  if (claim && current?.unclaimed === true && typeof current.refreshToken === "string") entry.agent = agentRecord(current);
  else if (current?.unclaimed !== true && typeof current?.agent?.refreshToken === "string") entry.agent = current.agent;
  await storeEntry(origin, entry, path);
  const agentMadeEntry = typeof current?.unclaimed === "boolean";
  const forgotten = agentMadeEntry && current.unclaimed === false && typeof (current.refreshToken ?? current.accessToken) === "string";
  const replaced = !agentMadeEntry ? (current?.refreshToken ?? current?.accessToken) : undefined;
  if (typeof replaced === "string" && replaced !== entry.refreshToken && replaced !== entry.accessToken)
    try {
      await postForm(origin, "/oauth/revoke", { token: replaced, token_type_hint: current.refreshToken ? "refresh_token" : "access_token", client_id: clientId }, { onRetry: () => {} });
    } catch {}
  if (forgotten) out.note(`${out.logUi.live ? "! " : ""}The earlier sign-in here, an agent account since claimed, is forgotten on this computer; it works until disconnected in Settings on ${siteName(origin)}.`);
  if (out.env.NIMBLEFOX_TOKEN) out.note(`${out.logUi.live ? "! " : ""}NIMBLEFOX_TOKEN is set in this shell and is sent in place of this sign-in; unset it to use this one.`);
  const kept = entry.agent ? (claim ?? keptClaim) : undefined;
  const ui = out.ui;
  let name;
  let me = null;
  try {
    ({ json: me } = await new Session(origin, { env: { ...out.env, NIMBLEFOX_TOKEN: "" }, log: out.note, retry: out.retry }).call("GET", "/api/v1/me", { deadline: Date.now() + claimReadMs }));
    if (typeof me?.name === "string" && me.name) name = printable(me.name);
  } catch (failure) {
    if (!(failure instanceof CliError || failure instanceof OutOfTime)) throw failure;
  }
  return {
    json: { origin, scopes: entry.scopes, expiresAt: entry.expiresAt, me: me ?? null, ...(claim ? { claim } : {}) },
    human: [
      headWrap(`${ui.ok} Signed in to ${siteName(origin)}${name ? ` as ${ui.bold(name)}` : ""}`, ui.width),
      rows([["Access", accessWords(entry.scopes, { games: me?.games, agent: me?.claimed === false || me?.agent === true })], ["Saved", ui.dim(homePath(credentialsPath(out.env), out.env))]], { width: ui.width, style: ui.dim, links: [homePath(credentialsPath(out.env), out.env)] }),
      ...(entry.agent ? [commandText(asRun(withSite(`The agent account's games stay in it until it's claimed${dayMonth(kept?.deleteAt) ? `, or deleted on ${glued(dayMonth(kept.deleteAt))}` : ""}; nimblefox claim shows its link.`, out.originFlag)), { width: ui.width, indent: "  ", bold: ui.bold }).replace(/\u00a0/g, " ")] : []),
    ].join("\n"),
  };
}

const foxPaths = [
  ["M11.9844 11.4641C11.9844 11.3052 12.0492 11.1527 12.1645 11.0404C12.4288 10.7829 12.8581 10.7829 13.1224 11.0404L15.9312 13.7764C16.1956 14.0339 16.1956 14.452 15.9312 14.7095L13.9696 16.6203L11.9843 14.6864C11.9843 14.6864 11.9843 12.2584 11.9844 11.4641Z", true],
  ["M9.97441 4.00238L6.99353 1.09876L9.29584 0.061696C9.74533 -0.140729 10.2586 0.179733 10.2575 0.662043L10.2511 3.47165C10.2506 3.69842 10.1383 3.886 9.97441 4.00238Z"],
  ["M0.759659 4.00238L3.74054 1.09876L1.43823 0.061696C0.988739 -0.140729 0.475512 0.179733 0.476596 0.662043L0.482962 3.47165C0.483437 3.69842 0.595808 3.886 0.759659 4.00238Z"],
  ["M6.1015 12.2315C6.1015 12.1818 6.11051 12.1324 6.12813 12.0857C6.15094 12.0282 6.1889 11.9525 6.25077 11.8887C6.41627 11.7179 6.68051 11.6819 6.86719 11.7114C7.04127 11.739 7.17181 11.7894 7.32249 11.9203L12.7184 17.1764C12.8227 17.278 12.8859 17.4046 12.9079 17.5364C12.9142 17.5745 12.9171 17.6131 12.9166 17.6516C12.9144 17.8176 12.8484 17.983 12.7184 18.1095L7.2003 23.4847C6.94555 23.6852 6.6701 23.6502 6.4587 23.5654C6.24295 23.4789 6.10212 23.2741 6.10212 23.0468C6.1015 21.3469 6.1015 12.9889 6.1015 12.2315Z", true],
  ["M4.62615 12.0796C4.62662 12.0086 4.60605 11.939 4.56692 11.8791C4.55409 11.8624 4.54061 11.845 4.52483 11.8288C4.41248 11.7129 4.23312 11.6884 4.1064 11.7085C3.98824 11.7271 3.89963 11.7614 3.79735 11.8503L0.134571 15.4181C0.0637932 15.487 0.0209231 15.573 0.00599289 15.6625C0.00167799 15.6883 -0.000308514 15.7145 3.33786e-05 15.7406C0.00153446 15.8533 0.04638 15.9656 0.134571 16.0515L3.88028 19.7001C3.98581 19.7832 4.09656 19.8067 4.19948 19.7994C4.43986 19.781 4.62529 19.5856 4.62529 19.3507C4.62615 18.1016 4.62615 12.6864 4.62615 12.0796Z", true],
  ["M4.8782 1.86809C5.00531 1.74374 5.17806 1.67383 5.35821 1.67383C5.53836 1.67383 5.71109 1.74374 5.83819 1.86809C6.79868 2.80775 8.94679 4.9093 9.90382 5.84562C10.167 6.10303 10.167 6.51923 9.90382 6.77666C8.94679 7.71296 6.79868 9.81451 5.83819 10.7542C5.71109 10.8785 5.53836 10.9485 5.35821 10.9485C5.17806 10.9485 5.00531 10.8785 4.8782 10.7542C3.91771 9.81451 1.76962 7.71296 0.812581 6.77666C0.549452 6.51923 0.549452 6.10303 0.812581 5.84562C1.76962 4.9093 3.91771 2.80775 4.8782 1.86809Z", true],
];
const foxMark = (size) => `<svg class="fox" viewBox="0 -0.2 16.4 24" width="${Math.round(size * 0.68)}" height="${size}" fill="currentColor" aria-hidden="true">${foxPaths.map(([d, odd]) => `<path${odd ? ' fill-rule="evenodd" clip-rule="evenodd"' : ""} d="${d}"/>`).join("")}</svg>`;
const pageStyle =
  ":root{color-scheme:dark}*{box-sizing:border-box}" +
  "body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px 16px;color:#f3f4f7;" +
  "background:radial-gradient(1160px 600px at 50% -300px,#ff590099,#ff590033 45%,#ff590000 75%) no-repeat,linear-gradient(#13131599 160px,#13131500 480px) no-repeat,#131315;" +
  "font:16px/1.5 Inter,ui-sans-serif,system-ui,-apple-system,'Segoe UI',sans-serif}" +
  "main{width:100%;max-width:25rem;text-align:center}" +
  ".brand{display:flex;align-items:center;justify-content:center;gap:8px;margin:0 0 40px;color:#f3f4f7;font-weight:700;font-size:1.125rem;letter-spacing:-0.01em}" +
  ".done{display:block;margin:0 auto 20px;color:#ff7424}h1{margin:0 0 8px;font-size:1.75rem;font-weight:650;letter-spacing:-0.02em}" +
  "p{margin:0;color:#bdbdc0}p.tail{margin-top:16px;color:#8d94a1;font-size:.875rem}";
const page = (title, text, tail = "", { done = false } = {}) =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} — Nimble Fox CLI</title><style>${pageStyle}</style></head>` +
  `<body><main><p class="brand">${foxMark(24)}<span>Nimble Fox</span></p>${done ? foxMark(72).replace('class="fox"', 'class="fox done"') : ""}<h1>${title}</h1><p>${text}</p>${tail ? `<p class="tail">${tail}</p>` : ""}</main></body></html>`;

async function loopbackLogin(origin, out, open, scopes = loginScopes) {
  const verifier = randomBytes(48).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const state = randomBytes(24).toString("base64url");
  let settle;
  const done = new Promise((resolve, reject) => (settle = { resolve, reject }));
  let redirectUri;
  let busy = false;
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://127.0.0.1");
    const reply = (status, title, text, tail, look) => {
      res.writeHead(status, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
      res.end(page(title, text, tail, look));
    };
    if (url.pathname !== "/callback") return reply(404, "Not found", "This address only takes Nimble Fox's sign-in callback.");
    if (url.searchParams.get("state") !== state || busy)
      return reply(400, "Sign-in not accepted", "This callback doesn't belong to the sign-in the CLI started. The CLI is still waiting for its own.");
    busy = true;
    const error = url.searchParams.get("error");
    if (error) {
      reply(400, "Sign-in refused", "The sign-in was refused. You can close this tab.");
      const description = url.searchParams.get("error_description");
      return settle.reject(
        cliError(
          error.toUpperCase().replace(/[^A-Z0-9_]/g, "_"),
          description || `The sign-in was refused (${error}).`,
          "Run nimblefox login again, and approve the request on the site.",
          exitCodes.auth,
        ),
      );
    }
    try {
      const { json } = await postForm(origin, "/oauth/token", {
        grant_type: "authorization_code",
        code: url.searchParams.get("code") ?? "",
        code_verifier: verifier,
        client_id: clientId,
        redirect_uri: redirectUri,
      }, { onRetry: out.retry ?? out.note });
      reply(200, "Approved", "Go back to your terminal: the Nimble Fox CLI is signed in.", "You can close this tab.", { done: true });
      settle.resolve(json);
    } catch (failure) {
      reply(400, "Sign-in failed", "The CLI couldn't finish the sign-in; it says why in the terminal. You can close this tab.");
      settle.reject(failure);
    }
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  redirectUri = `http://127.0.0.1:${server.address().port}/callback`;
  const url = new URL("/oauth/authorize", origin);
  for (const [key, value] of Object.entries({
    response_type: "code",
    client_id: clientId,
    redirect_uri: redirectUri,
    code_challenge: challenge,
    code_challenge_method: "S256",
    state,
    scope: scopes.join(" "),
  }))
    url.searchParams.set(key, value);
  const ui = out.logUi;
  out.event?.({ event: "authorize_url", url: url.href, next: [{ command: nextCommand("login --device --no-wait", ui), why: "with no browser here: print a code for the person to approve on any device" }] });
  const noBrowser = ui.live ? commandText(asRun(withSite("No browser here? Use nimblefox login --device.", out.originFlag)), { width: ui.width, bold: ui.bold }).replace(/\u00a0/g, " ") : commandText(asRun(withSite("No browser here? Use nimblefox login --device.", out.originFlag)), { width: ui.width });
  const address = ui.hyperlinks ? ui.link(url.href, ui.strong("Open the sign-in page ↗")) : url.href;
  out.log(
    ui.live
      ? `${wrap(`Sign in to ${siteName(origin)}${projectSite(out)} in a browser on this computer.`, ui.width)}\n  ${address}\n  Press Enter to open it in the browser.\n\n${noBrowser}\n`
      : `${wrap(`Sign in to ${siteName(origin)}${projectSite(out)} in a browser on this computer:`, ui.width)}\n\n  ${url.href}\n\n${noBrowser}`,
  );
  const enter = () => {
    keys?.off("data", enter);
    openUrl(url.href, { origin });
  };
  const keys = ui.live && process.stdin.isTTY ? process.stdin : undefined;
  keys?.on("data", enter);
  keys?.resume();
  out.stopNote = asRun(withSite("Stopped; not signed in. Run nimblefox login again, or nimblefox login --device with no browser here.", out.originFlag));
  if (!out.status("Waiting for sign-in · Ctrl+C to stop", { clock: false })) out.log("Waiting for the sign-in (Ctrl+C stops).");
  else if (ui.spinner === false) out.log("  Waiting for sign-in · Ctrl+C to stop");
  if (open) await openUrl(url.href, { origin });
  const timer = setTimeout(
    () => settle.reject(cliError("LOGIN_TIMEOUT", "No sign-in arrived within 15 minutes.", "Run nimblefox login again, or nimblefox login --device.", exitCodes.auth)),
    loopbackWaitMs,
  );
  try {
    return await done;
  } finally {
    keys?.off("data", enter);
    keys?.pause();
    clearTimeout(timer);
    server.closeAllConnections?.();
    server.close();
  }
}

export const keepRunning = (flag = "") =>
  `Keep this command running until the person approves; if your shell stops long commands, run nimblefox login --device --no-wait${flag} instead, give the person the Open link, then run nimblefox login --device${flag} to wait.`;
export const deviceName = (host) => {
  let name = "";
  let points = 0;
  for (const { segment } of new Intl.Segmenter().segment(String(host))) {
    const size = [...segment].length;
    if (points + size > 60) break;
    name += segment;
    points += size;
  }
  return name.trim() || undefined;
};
const machine = () => {
  const name = deviceName(hostname());
  return name ? { device_name: name } : {};
};
const seconds = (value, fallback) => (typeof value === "number" && Number.isFinite(value) && value > 0 ? value : fallback);

async function deviceLogin(origin, out, open, { saved, noWait = false, scopes = loginScopes } = {}) {
  const path = devicePath(out.env);
  let code = saved;
  if (!code) {
    const answered = out.connecting?.(origin);
    let grant;
    try {
      ({ json: grant } = await postForm(origin, "/oauth/device_authorization", { client_id: clientId, scope: scopes.join(" "), ...machine() }, { onRetry: out.retry ?? out.note }));
    } finally {
      answered?.();
    }
    out.lap?.();
    if (!grant?.device_code || !grant?.user_code) throw cliError("SERVER_ERROR", `${origin} gave no device code.`, "Run nimblefox login --device again in a few minutes.", exitCodes.server);
    code = {
      deviceCode: String(grant.device_code),
      userCode: String(grant.user_code),
      link: originLink(grant.verification_uri_complete ?? grant.verification_uri, origin) ?? null,
      interval: Math.max(1, seconds(grant.interval, 5)),
      expiresAt: new Date(Date.now() + Math.min(Math.max(seconds(grant.expires_in, 600), 1), 3600) * 1000).toISOString(),
      scope: scopes.join(" "),
      issuedAt: new Date().toISOString(),
    };
    await setDevice(path, origin, code);
  }
  const link = code.link ?? undefined;
  const shownLink = link ?? new URL("/device", origin).href;
  const ui = out.logUi;
  const userCode = printable(code.userCode);
  const deadline = Date.parse(code.expiresAt);
  out.event?.({ event: "device_code", url: shownLink, code: code.userCode, expiresAt: new Date(deadline).toISOString() });
  const expiresRow = [["Expires", ui.live ? `${clockAt(deadline, true)} (in\u00a0${timeLeft(deadline - Date.now()).replace(/ /g, "\u00a0")})` : claimTime(code.expiresAt, { left: true })]];
  const valueColumn = valueIndent.length;
  const openLink = link && columns(link) > ui.width - valueColumn ? new URL("/device", origin).href : shownLink;
  const lead = saved
    ? `The sign-in to ${siteName(origin)}${projectSite(out)} started here earlier is still waiting: open the link and approve the code.`
    : out.siteFrom === "file"
      ? `Sign in to ${siteName(origin)}${projectSite(out)} from any device: open the link and approve the code.`
      : "Sign in from any device: open the link and approve the code.";
  out.log(
    `${wrap(lead, ui.width, "", { cut: columns(siteName(origin)) > ui.width, joints: true, even: true })}\n\n` +
      rows([["Open", ui.link(openLink, ui.strong(openLink))], ["Code", ui.bold(userCode)], ...expiresRow], { width: ui.width, style: ui.dim, cut: true, whole: [openLink], links: [openLink], gap: expiresRow.length ? 1 : 2 }).replace(/\u00a0/g, " ") +
      "\n",
  );
  if (!link && !saved) out.log(ui.dim(`The site sent a sign-in link that isn't on ${origin}, so it isn't shown${open ? " or opened" : ""}.`));
  if (noWait) {
    const ui = out.ui;
    const flag = out.originFlag ?? "";
    const handoff = `Give the person the Open link${openLink.includes(code.userCode) || openLink.includes(encodeURIComponent(code.userCode)) ? "" : " and the code"}.`;
    return {
      json: { origin, state: "waiting", device: { url: shownLink, code: code.userCode, expiresAt: new Date(deadline).toISOString() }, next: [{ command: asRun(`nimblefox login --device${flag}`), why: `wait for the person's approval, before ${new Date(deadline).toISOString()}` }] },
      human: ui.live
        ?
          [wrap(handoff.replace("the Open link", "the\u00a0Open\u00a0link"), ui.width).replace(/\u00a0/g, " "), ...nextBlock([[`login --device${flag}`, "wait for the approval"]], ui)].join("\n")
        :
          commandText(asRun(`${handoff} The code stays saved until it expires: run nimblefox login --device${flag} to wait for their approval.`), { width: ui.width }),
    };
  }
  const waiting = () => {
    const room = ui.width - 5;
    let line = "Waiting for approval";
    for (const part of [` · code expires in ${timeLeft(deadline - Date.now())}`, " · Ctrl+C to stop"]) if (columns(line + part) <= room) line += part;
    return line;
  };
  const expiresAt = new Date(deadline).toISOString();
  out.stopExtra = { expiresAt };
  out.stopNote = `Stopped. The code stays saved until ${clockAt(expiresAt, ui.live)}: run ${out.rerun?.() ?? `${runner()} login${out.originFlag ?? ""}`} to wait for the approval.`;
  const resumedWait = `Waiting for the person's approval. A stop leaves the code saved until ${clockAt(expiresAt, ui.live)}: run nimblefox login --device${out.originFlag ?? ""} again to wait.`;
  if (!out.status(waiting, { clock: false })) out.log(commandText(asRun(saved ? resumedWait : keepRunning(out.originFlag ?? "")), { width: ui.width }));
  else if (ui.spinner === false) {
    let line = "  Waiting for approval";
    for (const part of [` · the code expires at ${clockAt(new Date(deadline).toISOString(), ui.live)} (in ${timeLeft(deadline - Date.now())})`, " · Ctrl+C to stop"]) if (columns(line + part) <= ui.width) line += part;
    out.log(line);
  }
  if (open && link && !(await openUrl(link, { origin })))
    out.log(`The link isn't an http(s) address on ${origin}, so it wasn't opened; open it yourself only if you trust it.`);
  let interval = code.interval;
  for (;;) {
    await delay(interval * 1000);
    if (Date.now() > deadline) {
      await setDevice(path, origin, undefined);
      throw cliError("EXPIRED_TOKEN", "The device code expired before it was approved.", "Run nimblefox login --device again for a new code.", exitCodes.auth);
    }
    try {
      const { json } = await postForm(origin, "/oauth/token", { grant_type: deviceGrant, device_code: code.deviceCode, client_id: clientId });
      await setDevice(path, origin, undefined);
      return json;
    } catch (failure) {
      const error = failure?.error?.code;
      if (error === "AUTHORIZATION_PENDING") continue;
      if (error === "SLOW_DOWN") {
        interval += 5;
        continue;
      }
      if (failure instanceof CliError && failure.exit === exitCodes.auth) await setDevice(path, origin, undefined);
      throw failure;
    }
  }
}

export async function logout({ flags = {}, origin, out }) {
  const path = credentialsPath(out.env);
  const before = await claimBeforeDropping(origin, out);
  const claim = before?.expired ? undefined : before;
  if (claim && flags.yes !== true) {
    const flag = out.originFlag ?? "";
    if (!(out.logUi.person && process.stdin.isTTY))
      throw Object.assign(
        cliError(
          "UNCLAIMED_SIGN_OUT",
          "This sign-in is an unclaimed agent account: signed out, its games stay reachable only by their claim link.",
          "Give the person the claim link (Action) first; then run nimblefox logout --yes to sign out anyway.",
          exitCodes.usage,
          { action: { url: claim.url, says: "Your agent made a Nimble Fox account for your game. Open this link, sign in, and claim it to keep the game." } },
        ),
        {
          next: [
            { command: `${runner()} claim${flag}`, why: "show the claim link again" },
            { command: `${runner()} logout --yes${flag}`, why: "sign out anyway, once the person has the link" },
          ],
        },
      );
    if (!(await askYes("Its games stay reachable only by the claim link above. Sign out anyway? [y/N] ")))
      return { json: { origin, signedOut: false, revoked: false, claim }, human: "Not signed out: the agent account stays signed in here." };
  }
  const claimed = before?.expired ? { claim: null } : claim ? { claim } : {};
  const held = !before && (await readCredentials(path)).origins[origin];
  const keptClaim = held && held.unclaimed !== true && held.agent ? await agentClaim(origin, out.env) : undefined;
  if (keptClaim) showClaim(keptClaim, origin, out, true);
  const entry = (await readCredentials(path)).origins[origin];
  const kept = entry?.unclaimed !== true && typeof entry?.agent?.refreshToken === "string" ? entry.agent : undefined;
  await dropPending(out.env, origin);
  await dropDevice(out.env, origin);
  const ui = out.ui;
  if (!entry) return { json: { origin, signedOut: false, revoked: false }, human: `Not signed in to ${siteName(origin)}; nothing to do.` };
  let failed;
  const answered = out.connecting?.(origin);
  try {
    await postForm(origin, "/oauth/revoke", { token: entry.refreshToken ?? entry.accessToken, token_type_hint: entry.refreshToken ? "refresh_token" : "access_token", client_id: clientId }, { onRetry: out.retry ?? out.note });
  } catch (failure) {
    if (!(failure instanceof CliError)) throw failure;
    failed = failure.error;
  } finally {
    answered?.();
  }
  out.lap?.();
  out.stopNote = undefined;
  const file = await readCredentials(path);
  if (kept) file.origins[origin] = { ...kept, scopes: kept.scopes ?? loginScopes, unclaimed: true };
  else delete file.origins[origin];
  await writeCredentials(file, path);
  const again = kept ? withSite(`The agent account this computer made is signed in here again, so its game and claim link stay; run ${runner()} logout again to sign it out too.`, out.originFlag) : undefined;
  const agentLine = again ? [`  ${wrap(boldCommands(again, ui), ui.width - 2, "  ", { even: true })}`] : [];
  const keptJson = kept ? { agentKept: true, ...(keptClaim ? { claim: keptClaim } : {}) } : {};
  if (failed)
    return {
      json: { origin, signedOut: true, revoked: false, revokeError: failed, ...claimed, ...keptJson },
      human: [
        `${ui.ok} Signed out of ${siteName(origin)} on this computer: its tokens are removed.`,
        `  ${wrap(`The token wasn't revoked on the site (${printable(failed.code)}: ${printable(failed.message)}): it is deleted here, but the site may still accept it until it expires.`, ui.width - 2, valueIndent, { cut: true })}`,
        ...agentLine,
      ].join("\n"),
    };
  const next = !before?.expired ? [] : ui.live ? nextBlock(expiredNext.filter(([command]) => command === "deploy"), ui) : [withSite("Run nimblefox deploy to release the game in a new account, with a new claim link.", out.originFlag)];
  const signedOut = ui.live ? `${ui.ok} Signed out of ${siteName(origin)}\u00a0·\u00a0token revoked and removed` : `${ui.ok} Signed out of ${siteName(origin)}. Its token is revoked and removed.`;
  return {
    json: { origin, signedOut: true, revoked: true, ...claimed, ...keptJson },
    human: [wrap(signedOut, ui.width, "  ", { cut: true }).replace(/\u00a0/g, " "), ...agentLine, ...next].join("\n"),
  };
}

export async function whoami({ origin, out }) {
  const session = new Session(origin, { env: out.env, log: out.note, soon: out.soon, retry: out.retry });
  out.stopNote = `Stopped before ${siteName(origin)} answered. Run ${out.rerun?.() ?? `${runner()} whoami${out.originFlag ?? ""}`} again.`;
  const slow = setTimeout(() => out.status(`Connecting to ${siteName(origin)}`), 800);
  let me;
  try {
    ({ json: me } = await session.call("GET", "/api/v1/me", { dropRetry: false }));
  } finally {
    clearTimeout(slow);
    out.stopNote = undefined;
  }
  const ui = out.ui;
  const access = ["Access", me?.scopes ? accessWords(me.scopes, { games: me.games, agent: me.claimed === false || me.agent === true }) : undefined];
  const made = me?.claimed === false && !session.envToken && session.entry ? agentOf({ client: session.entry.client, agent: session.entry.agentName }) : undefined;
  const client = made === undefined ? undefined : ["Agent", ui.dim(printable(made))];
  const json = { origin, me, ...(made === undefined ? {} : { agent: made }) };
  const agent = me?.name == null && me?.claimed === false;
  const keptAgent = me?.claimed !== false && me?.agent !== true && !session.envToken && typeof session.entry?.agent?.refreshToken === "string";
  const open = agent && stateOf(me) !== "expired" && !ui.live;
  const by = open ? claimBy(me.deleteAt) : undefined;
  const rest = open ? restRow(me.offlineAt) : undefined;
  const who = agent ? ` as an unclaimed agent account${by ? `; ${by}` : ""}${rest ? `; ${rest}` : ""}` : me?.name == null ? "" : ` as ${ui.bold(printable(me.name))}`;
  if (ui.live && agent) {
    const expired = stateOf(me) === "expired";
    const left = !expired && lastDay({ deleteAt: me.deleteAt });
    if (!expired) out.claimShown();
    const said = (text, style, mark = 0) => wrap(text, ui.width - 2 - mark, "", { cut: true, even: true }).split("\n").map((line) => `  ${style(line.replace(/\u00a0/g, " "))}`);
    const deadline = expired
      ? said(`Its claim link expired ${expiredWhen(me.claim?.expiresAt ?? me.deleteAt)}. ${expiredWords}`, ui.dim)
      : left
        ? said(`Unclaimed by then, ${deleted}`, ui.dim)
        : soonDue(me.offlineAt)
          ?
            said(restWords({ offlineAt: me.offlineAt }), (line) => ui.bold(line))
          :
            said(restWords({ offlineAt: me.offlineAt }), (line) => line);
    const heading = left
      ? wrap(`${heed(ui)} Signed in to ${siteName(origin)}\u00a0· ${ui.bold(left.replace(/ /g, "\u00a0"))} left to claim this agent account`, ui.width, "  ", { cut: true, even: true }).replace(/\u00a0/g, " ")
      : wrap(`${heed(ui)} Signed in to ${siteName(origin)}${who}`, ui.width, "  ", { cut: true, even: true });
    return {
      json,
      human: [
        heading,
        ...deadline,
        rows([...(client ? [client] : []), access], { width: ui.width, style: ui.dim, cut: true, even: true }),
        ...nextBlock(expired ? expiredNext : [["claim", "show the claim link"]], ui),
      ].join("\n"),
    };
  }
  return {
    json,
    human: [
      headWrap(`${ui.live || !agent ? `${ui.ok} ` : ""}Signed in to ${siteName(origin)}${who}`, ui.width),
      rows([...(client ? [client] : []), access], { width: ui.width, style: ui.dim, cut: true, even: true }),
      keptAgent ? commandText(asRun(withSite("This computer also keeps an unclaimed agent account for this site; nimblefox claim shows its link.", out.originFlag)), { width: ui.width, indent: "  ", bold: ui.bold }) : undefined,
    ].filter(Boolean).join("\n"),
  };
}
