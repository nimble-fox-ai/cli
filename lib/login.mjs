import { createHash, randomBytes } from "node:crypto";
import { rm } from "node:fs/promises";
import { createServer } from "node:http";
import { hostname } from "node:os";
import { setTimeout as delay } from "node:timers/promises";
import { accessWords as grantWords } from "./access-words.mjs";
import { agentClaim, agentRecord, claimBy, claimLine, claimOf, claimTime, clockAt, dayMonth, deleted, dropPending, expiredWhen, glued, lastDay, originLink, restRow, restWords, soonDue, stateOf } from "./agent.mjs";
import { boldCommands, commandText, withSite } from "./args.mjs";
import { expiredHead, expiredNext, expiredWords, headLine, heed, lastDayHead, nextBlock } from "./claim.mjs";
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
  if (reach) words.push(...grantWords({ scopes, reach }));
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
      rows([["Access", accessWords(entry.scopes, { games: me?.games, agent: me?.claimed === false })], ["Saved", ui.dim(homePath(credentialsPath(out.env), out.env))]], { width: ui.width, style: ui.dim, links: [homePath(credentialsPath(out.env), out.env)] }),
      ...(entry.agent ? [commandText(asRun(withSite(`The agent account's games stay in it until it's claimed${dayMonth(kept?.deleteAt) ? `, or deleted on ${glued(dayMonth(kept.deleteAt))}` : ""}; nimblefox claim shows its link.`, out.originFlag)), { width: ui.width, indent: "  ", bold: ui.bold }).replace(/\u00a0/g, " ")] : []),
    ].join("\n"),
  };
}

const page = (title, text) =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title}</title></head>` +
  `<body style="font:16px/1.5 system-ui,sans-serif;max-width:32rem;margin:15vh auto;padding:0 1rem"><h1 style="font-size:1.4rem">${title}</h1><p>${text}</p></body></html>`;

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
    const reply = (status, title, text) => {
      res.writeHead(status, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
      res.end(page(title, text));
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
      reply(200, "Signed in", "The Nimble Fox CLI is signed in. You can close this tab.");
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
  const noBrowser = ui.live ? commandText(asRun(withSite("No browser here? Use nimblefox login --device.", out.originFlag)), { width: ui.width, bold: ui.bold }).replace(/\u00a0/g, " ") : commandText(asRun(withSite("No browser here? Use nimblefox login --device.", out.originFlag)), { width: ui.width });
  const signInPage = `${new URL(url.href).origin}/oauth/authorize`;
  const address = ui.hyperlinks ? ui.link(url.href, ui.strong(signInPage)) : url.href;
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
  const expiresRow = [["Expires", ui.live ? `${clockAt(deadline, true)} (in ${timeLeft(deadline - Date.now())})` : claimTime(code.expiresAt, { left: true })]];
  const valueColumn = valueIndent.length;
  const openLink = link && columns(link) > ui.width - valueColumn ? new URL("/device", origin).href : shownLink;
  const lead = saved
    ? `The sign-in to ${siteName(origin)}${projectSite(out)} started here earlier is still waiting: open the link and approve the code.`
    : out.siteFrom === "file"
      ? `Sign in to ${siteName(origin)}${projectSite(out)} from any device: open the link and approve the code.`
      : "Sign in from any device: open the link and approve the code.";
  out.log(
    `${wrap(lead, ui.width, "", { cut: columns(siteName(origin)) > ui.width, joints: true, even: true })}\n\n` +
      rows([["Open", ui.link(openLink, ui.strong(openLink))], ["Code", ui.bold(userCode)], ...expiresRow], { width: ui.width, style: ui.dim, cut: true, whole: [openLink], gap: expiresRow.length ? 1 : 2 }) +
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
  out.stopNote = `Stopped. The code stays saved until ${clockAt(deadline, ui.live)}: run ${out.rerun?.() ?? `${runner()} login${out.originFlag ?? ""}`} to wait for the approval.`;
  if (!out.status(waiting, { clock: false })) out.log(commandText(asRun(keepRunning(out.originFlag ?? "")), { width: ui.width }));
  else if (ui.spinner === false) out.log(`  Waiting for approval · the code expires at ${clockAt(deadline, ui.live)} (in ${timeLeft(deadline - Date.now())}) · Ctrl+C to stop`);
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

export async function logout({ origin, out }) {
  const path = credentialsPath(out.env);
  const before = await claimBeforeDropping(origin, out);
  const claim = before?.expired ? undefined : before;
  const claimed = before?.expired ? { claim: null } : claim ? { claim } : {};
  const held = !before && (await readCredentials(path)).origins[origin];
  const keptClaim = held && held.unclaimed !== true && held.agent ? await agentClaim(origin, out.env) : undefined;
  if (keptClaim) showClaim(keptClaim, origin, out, true);
  const entry = (await readCredentials(path)).origins[origin];
  const kept = entry?.unclaimed !== true && typeof entry?.agent?.refreshToken === "string" ? entry.agent : undefined;
  await dropPending(out.env, origin);
  await dropDevice(out.env, origin);
  const ui = out.ui;
  if (!entry) return { json: { origin, signedOut: true, revoked: false }, human: `Not signed in to ${siteName(origin)}; nothing to do.` };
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
  const access = ["Access", me?.scopes ? accessWords(me.scopes, { games: me.games, agent: me.claimed === false }) : undefined];
  const made = me?.claimed === false && !session.envToken && typeof session.entry?.client === "string" ? session.entry.client : undefined;
  const client = made === undefined || !/ via /.test(made) ? undefined : ["Agent", ui.dim(printable(made))];
  const json = { origin, me, ...(made === undefined ? {} : { agent: made }) };
  const agent = me?.name == null && me?.claimed === false;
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
    ].filter(Boolean).join("\n"),
  };
}
