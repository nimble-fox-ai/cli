import { boldCommands, builtCommand, commandHelp, forgetShort, shortNote, commandLayout, commandLine, commandText, commands, defaultOrigin, forgetBuilt, mainHelp, originOf, originWord, parse, shellSplitWords, shellWord, siteCommandNames, siteOf, withSite } from "./args.mjs";
import { accountLimitFix, checkedClaimUrl, claimLine, claimTime, dayMonth, expiredWhen, linkWords, originLink, refusedLink } from "./agent.mjs";
import { personTypeFix, typeFix } from "./bundle.mjs";
import { expiredNext, expiredWords, heed, nextBlock, nextCommand, soonLine } from "./claim.mjs";
import { asRun, runner } from "./capabilities.mjs";
import { configFolder, credentialsPath, knownSite, noteSite, readCredentials } from "./credentials.mjs";
import { CliError, exitCodes, madeByCli, ownCodes, ownError, ownWords, usageError } from "./errors.mjs";
import { columns, cutAt, elapsed, plainFirstWord, printable, rowLabels, rows, siteName, size as byteSize, statusLine, stepLine, styleFor, tenths, timeLeft, timeOf, valueIndent, visible, wrap, wrapUntrusted } from "./style.mjs";
import { version } from "./version.mjs";
import { watchLauncher } from "./launcher.mjs";

const loaders = {
  login: () => import("./login.mjs").then((m) => m.login),
  logout: () => import("./login.mjs").then((m) => m.logout),
  whoami: () => import("./login.mjs").then((m) => m.whoami),
  token: () => import("./token.mjs").then((m) => m.token),
  init: () => import("./init.mjs").then((m) => m.init),
  dev: () => import("./dev.mjs").then((m) => m.dev),
  test: () => import("./check.mjs").then((m) => m.test),
  deploy: () => import("./deploy.mjs").then((m) => m.deploy),
  claim: () => import("./claim.mjs").then((m) => m.claim),
  status: () => import("./live.mjs").then((m) => m.status),
  tell: () => import("./live.mjs").then((m) => m.tell),
  inbox: () => import("./live.mjs").then((m) => m.inbox),
  multiplayer: () => import("./online-play.mjs").then((m) => m.multiplayer),
  feedback: () => import("./feedback.mjs").then((m) => m.feedback),
};

const folderCommands = new Set(["init", "dev", "test", "deploy"]);
const controlChar = /[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/;
const personFixes = {
  AUTH_REQUIRED: "Run nimblefox login, or nimblefox login --device with no browser.",
  INVALID_GRANT: "Sign in again here: run nimblefox login, or nimblefox login --device with no browser. To leave this stored sign-in alone, set NIMBLEFOX_CONFIG_DIR to an empty folder outside your project (/tmp/my-agent, say): deploy then makes a new unclaimed account there.",
  LIMIT_UPLOADED_GAMES: "This account has as many games as it may. Remove one on the site, or update one from its own folder, then run nimblefox deploy again.",
  BUILD_TOO_LARGE: "Make the build smaller (compress images and audio, leave out files the game doesn't load), then run nimblefox deploy again.",
  STORAGE_LIMIT: "Free space in this account by removing old games or versions on the site, then run nimblefox deploy again.",
  INVALID_REQUEST: "The site refused this CLI's request. Run the current CLI from the site's docs, then run nimblefox deploy again.",
  GAME_NOT_FOUND: "The game this folder deploys to isn't in this account. Run nimblefox deploy --new-game to make a new one.",
  LIMIT_REACHED: "This account has online play on for as many games as an unclaimed account may. Have its person claim it (nimblefox claim shows the link), or remove multiplayer.json from the build to release this game alone, then run nimblefox deploy again.",
  MULTIPLAYER_OFF: "Nimble Fox doesn't offer online play for this game now. Remove multiplayer.json from the build to release it alone, then run nimblefox deploy again.",
  MULTIPLAYER_NEEDS_HTML5: "Only an HTML5 game plays online. Remove multiplayer.json from the build to release it alone, then run nimblefox deploy again.",
  MULTIPLAYER_PUBLISH_FAILED: "The site couldn't publish this version's online play. Check multiplayer.json against the multiplayer page of the site's docs, or remove it to release the game alone, then run nimblefox deploy again.",
  SERVERS_NEED_PRO: "The free plan allows 4 persistent servers a game and Pro 16. List at most 4 in multiplayer.json's servers, then run nimblefox deploy again; or the person gets Pro.",
};
const commandFixes = {
  multiplayer: {
    MULTIPLAYER_OFF: "Nimble Fox doesn't offer online play for this game now, so the game plays solo; running this again changes nothing.",
    MULTIPLAYER_NEEDS_HTML5: "Only an HTML5 game plays online; this game plays solo.",
    LIMIT_REACHED: "Have its person claim the account (nimblefox claim shows the link), which lifts the limit, or turn online play off for another of its games, with nimblefox multiplayer off in that game's folder, then run this again.",
    GAME_NOT_FOUND: "That game isn't in this account, or doesn't exist. Check the ID given to --game, or run this in the game's own folder.",
  },
};
const grantCause = "This sign-in was disconnected or replaced: on the site's settings, by a newer sign-in here, or as the oldest of many.";
const testFixes = {
  CONSOLE_ERROR: ["Correct the console.error at that line, then run nimblefox test again.", "Correct the error the game logs, then run nimblefox test again."],
  UNCAUGHT_EXCEPTION: ["Catch or correct the exception there, then run nimblefox test again.", "Catch or correct the game's exception, then run nimblefox test again."],
};
const personMessages = {
  AUTH_REQUIRED: (origin) => (origin ? `You're not signed in to ${siteName(origin)}.` : "You're not signed in."),
  NETWORK: (origin) => (origin ? `Can't reach ${origin}.` : undefined),
  RELEASE_REPLAYED: () => "Not released: another build went live after this one.",
  INVALID_GRANT: () => "This sign-in has ended.",
};
const namedScopes = new Set(["games", "publish"]);
const personNeeds = {
  NEEDS_MEMBER_PUBLISH: {
    deploy: true,
    above: true,
    head: "Not made public: listing it needs your OK.",
    says: ({ above }) => (above ? "Open Build above, select Edit details, then Public and Publish." : "Open its page, select Edit details, then Public and Publish:"),
  },
  LIMIT_PUBLIC_GAMES: { deploy: true, head: "Not made public: your plan keeps no more games public.", says: () => "Make another game private to make room, or keep more public with Pro:" },
  LIMIT_UPLOADED_GAMES: {
    deploy: true,
    head: "Not deployed: this account has no room for another game.",
    says: ({ claim }) => (claim ? "Claim the account to keep more games:" : "Delete a game you no longer need, on its page, to make room:"),
  },
  GAME_IN_UNCLAIMED_ACCOUNT: {
    deploy: true,
    head: "This folder's game is in an unclaimed account.",
    says: () => "Open this link while signed in to claim the game into your account:",
  },
  HTML5_NOT_ENABLED: { deploy: true, link: false, head: "Not deployed: this account can't upload HTML5 games yet.", says: ({ site }) => (site === defaultOrigin ? "Ask support@nimblefox.ai to enable them." : "Ask this site's operators to enable them.") },
  SCOPE_MISSING: {
    link: false,
    fix: true,
    head: ({ token, scope, command }) => `${token ? "NIMBLEFOX_TOKEN" : "This sign-in"} lacks ${typeof scope === "string" && namedScopes.has(scope) ? `the ${scope} access` : "access"} that ${command} needs.`,
    says: ({ token, scope, page, flag = "" }) =>
      scope === "publish" && page
        ? token
          ? `Unset it, then sign in with that access: nimblefox login --device --publish${flag}`
          : `Open Build above, select Edit details, then Public and Publish, or sign in with that access: nimblefox login --device --publish${flag}`
        : token
          ? `Unset it, then sign in again: nimblefox login${flag}`
          : `Sign in again to give the CLI that access: nimblefox login${flag}`,
  },
  NEEDS_MEMBER_SIGN_IN: { head: "This needs your own sign-in, not your agent's.", says: () => "Connect your agent to your account with a sign-in of your own:" },
  GAME_HIDDEN: { deploy: true, head: "Not made public: Nimble Fox has hidden this game.", says: () => "It stays private until Nimble Fox shows it again. Your games:" },
  GAME_SOLD: { deploy: true, head: "Not made private: people bought this game.", says: () => "Its buyers keep playing it for as long as Nimble Fox runs. Your games:" },
  ITEMS_NEED_OWNER: {
    deploy: true,
    head: "Not released: this version adds items to one of Nimble Fox's own games.",
    says: () => "Its owner publishes versions like this: open it from Your games and publish this version in its Publish dialog:",
  },
};
const listingWords = {
  PUBLIC_NEEDS_REVIEW: { link: false, head: "Not public: listing web games isn't open yet." },
};
const wordsOf = (needs, context) => (typeof needs === "function" ? needs(context) : needs);

export function docsPage(link, origin) {
  let url;
  try {
    url = new URL(link);
  } catch {
    return link;
  }
  if (url.origin !== origin) return link;
  url.username = url.password = "";
  if (url.pathname === "/auth.md") url.pathname = "/docs/agents/auth";
  else if (/^\/docs\/agents\/[a-z0-9-]+\.md$/.test(url.pathname)) url.pathname = url.pathname.slice(0, -3);
  else return link;
  return url.href;
}

function shownAction(url, code, origin) {
  const link = originLink(url, origin);
  if (!link) return refusedLink(origin);
  if (code !== "NOT_CLAIMED" && !new URL(link).pathname.startsWith("/claim/")) return link;
  try {
    return checkedClaimUrl(link, origin);
  } catch {
    return `(the site's link isn't on ${origin}/claim/, so it isn't shown)`;
  }
}

export function errorText(error, ui = styleFor(undefined), given = [], { origin, expiredAt, located, command, claim, listing, released, page, token = false, accountLimit, trust, originFlag = "", uploadLimit, visibility, skip = [], rerun, unlisted, unprinted = false, buildFix, withFolder, signedIn = false, sentence: whole = false, next, snippet, fixWords } = {}) {
  const person = ui.live;
  const sizesOf = (each) => (typeof each?.where?.viewport === "string" ? [each.where.viewport] : []);
  const same = (a, b) => a.code === b.code && a.message === b.message;
  const headSizes = [...sizesOf(error), ...given.filter((other) => same(other, error)).flatMap(sizesOf)];
  const also = [];
  for (const other of given.filter((each) => !same(each, error))) {
    const kept = also.find((each) => same(each, other));
    if (kept) kept.where = { ...kept.where, viewport: [...sizesOf(kept), ...sizesOf(other)].join(", ") };
    else also.push({ ...other });
  }
  if (headSizes.length > 1) error = { ...error, where: { ...error.where, viewport: headSizes.join(", ") } };
  const site = origin ?? originOf({}, {});
  const layoutDocs = person && typeof error.docs === "string" ? originLink(docsPage(error.docs, site), site) : undefined;
  if (person && trust) return trustText(ui, trust, error);
  const again = command === "deploy" && unprinted ? null : command === "deploy" && typeof rerun === "string" ? rerun : undefined;
  if (person && error.code === "CLAIM_EXPIRED" && expiredAt) return expiredText(ui, site, expiredAt, again);
  if (person && accountLimit) return accountLimitText(ui, accountLimit, layoutDocs, again);
  if (person && error.code === "NOT_CLAIMED" && claim) return claimRefusal(ui, claim, listing, layoutDocs, listing && command === "deploy" && !unprinted && typeof unlisted === "string" ? unlisted : again);
  if (person && uploadLimit) return uploadLimitText(ui, uploadLimit, layoutDocs, again);
  if (person && released) return releasedWarning(error, ui, site, { token, page, command, originFlag, visibility });
  const shown = (value) => (value === undefined || value === null ? undefined : printable(value));
  const entries = error.where && typeof error.where === "object" ? Object.entries(error.where) : [];
  const lone = entries.length === 1 && entries[0][0] === "file" && typeof entries[0][1] === "string" ? entries[0][1] : undefined;
  const size = typeof error.where?.viewport === "string" ? sizeName(error.where.viewport) : undefined;
  const at = located?.path ? [located.path, located.line, located.column].filter((part) => part !== undefined).join(":") : undefined;
  const address = typeof error.where?.url === "string" ? error.where.url : typeof error.where?.address === "string" ? error.where.address : undefined;
  const rootWhere = person && error.code === "BUNDLE_ROOT_PATH" && typeof error.where?.path === "string" && typeof error.where.file === "string" && String(error.message).includes(error.where.file);
  const where = !entries.length
    ? undefined
    : rootWhere
      ? printable(Array.isArray(error.where.paths) ? error.where.paths.join(", ") : error.where.path)
    : person && error.code === "EXTERNAL_REQUEST" && address && typeof error.where.file === "string"
      ?
        printable(`${Array.isArray(error.where.urls) ? error.where.urls.join(", ") : address} · ${error.where.file}`)
    : error.code === "EXTERNAL_REQUEST" && address && typeof error.where.file === "string"
      ?
        printable(byFile(Array.isArray(error.where.found) ? error.where.found : [{ file: error.where.file, url: address }], "url") + (Number.isSafeInteger(error.where.more) && error.where.more > 0 ? `; and ${error.where.more} more` : ""))
    : error.code === "BUNDLE_ROOT_PATH" && typeof error.where?.file === "string" && typeof error.where.path === "string"
      ? printable(`${error.where.file}: ${Array.isArray(error.where.paths) ? error.where.paths.join(", ") : error.where.path}`)
    : Number.isSafeInteger(error.where?.player)
      ?
        printable([address && !String(error.message).includes(address) ? address : undefined, `player ${error.where.player}`, error.where.step, error.where.mode === "dom" ? "without Chrome" : error.where.mode === "chrome" ? "in Chrome" : undefined].filter(Boolean).join(" · "))
    : at
      ? printable([at, size ?? error.where.viewport].filter(Boolean).join(" · "))
      : person && size
        ? printable([address && !String(error.message).includes(address) ? address : undefined, size].filter(Boolean).join(" · "))
        : person && lone !== undefined
        ? (String(error.message).includes(lone) ? undefined : printable(lone))
        : printable(entries.map(([key, value]) => `${key} ${key === "viewport" && typeof value === "string" ? sizeName(value) : typeof value === "string" ? value : JSON.stringify(value)}`).join(", "));
  const actionLink = error.action?.url ? shownAction(error.action.url, error.code, site) : undefined;
  const claimPath = (link) => URL.canParse(link) && new URL(link).pathname.startsWith("/claim/");
  const needs = person && command && typeof error.code === "string" && Object.hasOwn(personNeeds, error.code) && (!personNeeds[error.code].deploy || command === "deploy") ? personNeeds[error.code] : undefined;
  const says = needs ? needs.says({ claim: Boolean(actionLink && claimPath(actionLink)), token, command, scope: error.scope, flag: originFlag, site }) : printable(error.action?.says ?? "");
  const publishFix =
    !person && released && command === "deploy" && error.code === "SCOPE_MISSING" && error.scope === "publish" && !token
      ? `List the game from its Build page (above), or run nimblefox login --device --publish${originFlag} to sign in with that access, then nimblefox deploy --visibility public${originFlag} again.`
      : undefined;
  const loginRoute = !person && (accountLimit?.signIn || publishFix);
  const action = loginRoute ? undefined : needs?.link === false ? boldCommands(asRun(says), ui) : actionLink && `${asRun(says)} ${actionLink}`.replace(/\s+/g, " ").trim();
  const ownTyped = error.code === "BUNDLE_FILE_TYPE" && typeof error.where?.file === "string" && error.fix === typeFix(error.where.file);
  const ownType = person && ownTyped;
  const sentDocs = ownTyped && (error.docs === undefined || error.docs === null) ? new URL(`/docs/agents/errors${person ? "" : ".md"}#bundle_file_type`, site).href : error.docs;
  const docs = sentDocs === undefined || sentDocs === null ? undefined : ownError(error) && error.code === "NETWORK" ? sentDocs : (originLink(person ? docsPage(sentDocs, site) : sentDocs, site) ?? refusedLink(site));
  const docsShown = docs && docs !== refusedLink(site) ? ui.link(docs) : docs;
  const viewport = (other) => (other.where?.viewport ? ` (${printable(sizeName(String(other.where.viewport)))})` : "");
  const code = printable(error.code);
const sentence = (text) => (typeof text === "string" && text ? `${/^[\w.-]*[./]\w/.test(text) ? text[0] : text[0].toUpperCase()}${text.slice(1)}${/[.!?]$/.test(text) ? "" : "."}` : text);
  const fixes = Object.hasOwn(commandFixes, command) ? { ...personFixes, ...commandFixes[command] } : personFixes;
  const own = (table) => (typeof error.code === "string" && Object.hasOwn(table, error.code) && !(table === fixes && ownError(error)) ? (table === fixes ? withSite(table === fixes && error.code === "AUTH_REQUIRED" && signedOutReads.has(command) ? `${table[error.code].slice(0, -1)}; ${noAccount}` : table[error.code], originFlag) : table[error.code]) : undefined);
  const tokenRefused = token && error.code === "AUTH_INVALID";
  const tokenFix = tokenRefused
    ? withSite(signedIn && rerun ? `Set NIMBLEFOX_TOKEN to a current token, or run it on this computer's sign-in without the variable: env -u NIMBLEFOX_TOKEN ${rerun}.` : "Set NIMBLEFOX_TOKEN to a current token, or sign in without it: env -u NIMBLEFOX_TOKEN nimblefox login --device.", originFlag)
    : undefined;
  const scopeFix = !person && error.code === "SCOPE_MISSING" ? withSite(`Sign in again with the access needed, by running nimblefox login --device${error.scope === "publish" ? " --publish" : ""}, then run the command again.`, originFlag) : undefined;
  const gamesFix = error.code === "LIMIT_UPLOADED_GAMES" && actionLink && claimPath(actionLink) ? withSite("Give the person the claim link (Action, below), since a claimed account holds more games, or update one of this account's games from its own folder with nimblefox deploy.", originFlag) : undefined;
  const ownHead = tokenRefused && person ? "NIMBLEFOX_TOKEN was refused: it is unknown, expired or revoked." : own(personMessages)?.(origin) ?? (needs ? wordsOf(needs.head, { token, scope: error.scope, command }) : undefined);
  const message = error.code === "UNCAUGHT_EXCEPTION" && at ? String(error.message).split("\n")[0] : error.message;
  const authHead = tokenRefused ? "NIMBLEFOX_TOKEN was refused: it is unknown, expired or revoked." : error.code === "AUTH_REQUIRED" ? personMessages.AUTH_REQUIRED(origin) : undefined;
  const head = person
    ? withCode(`${ui.fail} ${ownHead ?? printable(message)}`, code, ui, ownHead !== undefined || (ownError(error) && "named"))
    :
      accountLimit
      ? `${ui.fail} ${ui.bold(`${code}:`)} ${limitLine(accountLimit)}${limitReason(accountLimit) ? `\n${limitReason(accountLimit)}` : ""}`
      : error.code === "NOT_CLAIMED" && claim
        ? `${ui.fail} ${ui.bold(`${code}:`)} ${refusalHead(claim, listing)}`
        : uploadLimit
          ? `${ui.fail} ${ui.bold(`${code}:`)} ${uploadHead(uploadLimit, claimWhen)}`
          :
            authHead
            ? `${ui.fail} ${ui.bold(`${code}:`)} ${authHead}`
            : wrapUntrusted(`${ui.fail} ${ui.bold(`${code}:`)} ${printable(message)}`, ui.width);
  const options = { width: ui.width, style: ui.dim, cut: true, whole: [actionLink, docs], guard: linkWords, keep: [actionLink].filter((link) => link && claimPath(link)) };
  const links = { links: [actionLink, docs].filter((link) => link && !claimPath(link)) };
  const testFix = (person || at) && Object.hasOwn(testFixes, error.code) ? testFixes[error.code][located?.line ? 0 : 1] : undefined;
  const limitFix = accountLimit ? accountLimitFix(accountLimit) : undefined;
  const restingFix = !person && error.code === "NOT_CLAIMED" && claim && !listing && Date.parse(claim.offlineAt) <= Date.now() ? `Give the person the claim link (Action, below); once they claim it, run nimblefox deploy${originFlag} again.` : undefined;
  const uploadFix = !person && uploadLimit ? withSite(`Run nimblefox deploy again after ${claimWhen(uploadLimit.resetsAt)}.`, originFlag) : undefined;
  const reviewFix = !person && released && error.code === "PUBLIC_NEEDS_REVIEW" ? withSite(`Nothing to do now: the game is released${stays.has(visibility) ? ` and stays ${visibility}` : ""}. Run nimblefox deploy --visibility public again once listing web games opens.`, originFlag) : undefined;
  const signInWords = person && next?.length && !ownError(error) && error.code === "AUTH_REQUIRED" && signedOutReads.has(command)
    ? "Sign in here, with a browser or a code, or deploy to make an agent account a person can claim later; the commands are under Next."
    : undefined;
  const ownFix = buildFix ?? tokenFix ?? limitFix ?? restingFix ?? publishFix ?? scopeFix ?? gamesFix ?? uploadFix ?? reviewFix ?? signInWords ?? own(fixes) ?? testFix ?? (ownType ? personTypeFix(printable(error.where.file)) : undefined);
  const place = person && at ? printable(at) : undefined;
  const placeUnder = place && columns(place) > ui.width - valueIndent.length && columns(place) <= ui.width - headIndent.length && !rowLabels.test(place) && !linkStart.test(place) && plainFirstWord(place);
  const external = person && error.code === "EXTERNAL_REQUEST" && typeof error.where?.url === "string" && typeof error.where.file === "string"
    ? [...(Array.isArray(error.where.found) ? error.where.found : [error.where]).map(({ url, file }) => printable(`${url} · ${file}`)), ...(Number.isSafeInteger(error.where.more) && error.where.more > 0 ? [`and ${error.where.more} more`] : [])]
    : undefined;
  const externalRow = external
    ? external.every((line) => columns(line) <= ui.width - valueIndent.length)
      ? external.map((line, index) => (index ? valueIndent : `${headIndent}${ui.dim("Where")}${" ".repeat(valueIndent.length - headIndent.length - 5)}`) + line).join("\n")
      : [`${headIndent}${ui.dim("Where")}`, ...external.map((line) => headIndent + line)].join("\n")
    : undefined;
  const whereRow = externalRow ?? (placeUnder
    ? [`${headIndent}${ui.dim("Where")}`, `${headIndent}${place}`, ...(size ? wrap(printable(size), ui.width - headIndent.length, "", { cut: true }).split("\n").map((line) => headIndent + line) : [])].join("\n")
    : rows([["Where", where]], options));
  const ownText = (person ? !needs : !whole) ? (ownFix ?? (madeByCli(error) || ownError(error) ? (!whole && fixWords ? fixWords : error.fix) : undefined)) : undefined;
  const laid = ownText !== undefined ? commandLayout(asRun(ownText)) : undefined;
  const fixValue = needs ? undefined : laid ? laid.prose : person ? boldCommands(asRun(ownFix ?? shown(error.fix)), ui, undefined, { glue: ui.width - valueIndent.length }) : asRun(buildFix ?? tokenFix ?? limitFix ?? restingFix ?? publishFix ?? scopeFix ?? gamesFix ?? uploadFix ?? reviewFix ?? own(fixes) ?? testFix ?? shown(error.fix));
  const fixUnder = person && fixValue !== undefined && (own(fixes) ?? testFix) !== undefined && ui.width - valueIndent.length < 20;
  const fixRow = fixUnder
    ? [`${headIndent}${ui.dim("Fix")}`, ...wrap(fixValue, ui.width - headIndent.length, "", { even: true }).split("\n").map((line) => headIndent + line)].join("\n")
    : rows([["Fix", fixValue]], { ...options, even: ownFix !== undefined });
  const fromArgv = (each) => {
    const match = /^(?:env -u NIMBLEFOX_TOKEN )?(?:npx --yes \S+|nimblefox) (\S+)(.*)$/.exec(each);
    if (!match || (match[1] !== command && !folderCommands.has(match[1]))) return each;
    if (match[1] !== command || typeof withFolder !== "function") return undefined;
    let folder;
    try {
      const parsed = parse([match[1], ...shellSplitWords(match[2].trim()).filter(Boolean).map(unshell)]);
      folder = parsed.positionals[0] ?? parsed.flags.dir;
    } catch {}
    const found = [error.deploy, error.folder].filter((each) => typeof each === "string" && each).map(plainFolder);
    const built = typeof folder === "string" && found.includes(plainFolder(folder)) ? withFolder(folder) : undefined;
    return built && canon(built) !== canon(rerun ?? "") ? built : undefined;
  };
  const listed = laid ? (Array.isArray(next) ? laid.commands.map(fromArgv).filter(Boolean) : laid.commands).filter((each) => !skip.includes(each)).map((each) => commandLine(each, ui.width, ui.bold)) : [];
  const fixOnly = (each) => each && !next.some((step) => step.command === each || step.command.startsWith(`${each} `) || canon(step.command) === canon(each));
  const steps = !whole && Array.isArray(next) && next.length ? [...next, ...(laid?.commands ?? []).map(fromArgv).filter(fixOnly).map((each) => ({ command: each, why: "as the Fix says" }))].slice(0, 3) : undefined;
  const nextLines = steps
    ? ["", ui.bold("Next:"), ...steps.flatMap(({ command: line, why }) => [commandLine(line, ui.width, ui.bold), ...(why ? wrap(why, ui.width - 4, "", { even: true }).split("\n").map((each) => `    ${each}`) : [])])].join("\n")
    : undefined;
  const snippetLine = !whole && typeof snippet === "string" ? `  ${snippet}` : undefined;
  const fixLines = [fixRow, snippetLine, ...(nextLines ? [] : listed)].filter(Boolean).join("\n");
  return [
    head,
    whereRow,
    ...(at && located.frame ? codeFrame(located, ui) : []),
    rows([["Detail", typeof error.detail === "string" ? shown(error.detail) : undefined]], options),
    rows([["Cause", sentence(shown(error.cause) ?? (error.code === "AUTH_REQUIRED" && site ? `This computer has no sign-in for ${siteName(site)}.` : tokenRefused ? "The CLI sends this shell's NIMBLEFOX_TOKEN in place of a sign-in, and the site refused it." : error.code === "INVALID_GRANT" ? grantCause : undefined))]], options),
    rows([["Limit", uploadLimit ? undefined : error.limit !== undefined ? printable(sizeLimit(error) ?? `${error.limit}${error.used !== undefined ? ` (used ${error.used})` : ""}`) : undefined]], options),
    fixLines,
    rows([[needs?.fix ? "Fix" : "Action", action]], { ...options, ...links }),
    rows(
      also.map((other) => ["Also", person ? `${printable(other.message)}${viewport(other)} ${ui.dim(printable(other.code))}` : `${printable(other.code)}: ${printable(other.message)}${viewport(other)}`]),
      { ...options, ...links },
    ),
    nextLines,
    rows([["Docs", docsShown]], { ...options, ...links }),
    stillLines(accountLimit, ui),
  ]
    .filter(Boolean)
    .join("\n")
    .replace(/\u00a0/g, " ");
}

const sizeName = (viewport) => (/^\d+x\d+(, \d+x\d+)*$/.test(viewport) ? viewport.replace(/(\d+)x(\d+)/g, "$1×$2") : viewport);

function codeFrame({ frame, line: at, column }, ui) {
  const digits = String(Math.max(...frame.map(({ number }) => number))).length;
  const gutter = (number) => `${valueIndent}${ui.dim(String(number ?? "").padStart(digits))} ${ui.dim("│")} `;
  const room = ui.width - valueIndent.length - digits - 3;
  const shown = frame.map(({ number, text }) => ({ number, text: printable(text).replace(/\s+$/, "") }));
  const error = shown.find(({ number }) => number === at);
  if (room < 12 || !error) return [];
  const indents = shown.filter(({ text }) => text.trim()).map(({ text }) => /^ */.exec(text)[0].length);
  const indent = indents.length ? Math.min(...indents) : 0;
  for (const line of shown) line.text = line.text.slice(indent);
  const unit = Math.max(0, Math.min(error.text.length, (Number(column) || 1) - 1 - indent));
  const caret = columns(error.text.slice(0, unit));
  const from = caret < room - 1 ? 0 : caret - Math.floor(room / 2);
  const view = (text) => {
    const [dropped, rest] = from ? cutAt(text, from + 1) : ["", text];
    const line = (from && text ? "…" : "") + rest;
    return { line: columns(line) > room ? `${cutAt(line, room - 1)[0]}…` : line, dropped: dropped.length };
  };
  const lines = [];
  for (const { number, text } of shown) {
    const { line, dropped } = view(text);
    if (number !== at && from && line === "…") continue;
    lines.push(gutter(number) + (number === at ? line : ui.dim(line)));
    if (number === at) lines.push(gutter() + " ".repeat((from ? 1 : 0) + columns(text.slice(dropped, Math.max(dropped, unit)))) + ui.red("^"));
  }
  return lines;
}

const headIndent = "  ";
const linkStart = /^ {0,4}\S*:\/\//;
function withCode(text, code, ui, own = false) {
  const links = String(text).split(/ +/).map(visible).filter((word) => word.includes("://"));
  const ownWrap = (line, even = true) => wrap(line, ui.width, headIndent, { cut: true, even, whole: links });
  const safe = (wrapped) => wrapped.split("\n").slice(1).every((line) => !rowLabels.test(visible(line)) && !linkStart.test(visible(line)) && plainFirstWord(line));
  let even = true;
  const named = own === "named";
  if (named) {
    const words = String(text).split(/ +/).map(visible);
    const whole = words.every((word) => columns(word) <= ui.width - headIndent.length);
    even = !whole || safe(ownWrap(text, true));
    own = whole && (even || safe(ownWrap(text, false)));
  }
  const indent = own ? headIndent : valueIndent;
  let lines = (own ? ownWrap(text, even) : wrapUntrusted(text, ui.width)).split("\n");
  const loneFirst = (set) => visible(set[0]).trim().split(/ +/).length <= 2 && visible(set.join(" ")).trim().split(/ +/).length > 3;
  if (own && even && lines.length > 1 && loneFirst(lines)) {
    const greedy = ownWrap(text, false).split("\n");
    if (greedy.length <= lines.length && !loneFirst(greedy) && !(named && !safe(greedy.join("\n")))) lines = greedy;
  }
  const last = lines.length - 1;
  if (columns(lines[last]) + 2 + columns(code) <= ui.width) {
    lines[last] += `  ${ui.dim(code)}`;
    return lines.join("\n");
  }
  const layAt = (measure, even = true) => wrap(text, measure, indent, { cut: true, even, balance: false, whole: own ? links : [] }).split("\n");
  const wordCount = (set) => visible(set.join(" ")).trim().split(/ +/).length;
  const lone = (set) => visible(set[0]).trim().split(/ +/).length <= 2 && wordCount(set) > 3;
  let best;
  for (const [strict, evenly] of [[true, true], [true, false], [false, true]])
    for (let measure = ui.width; !best && measure > indent.length + 1; measure--) {
      const set = layAt(measure, evenly);
      if (set.length > lines.length + 1) break;
      if (set.length !== lines.length + 1 || wordCount(set) !== wordCount(lines) || set.some((line) => columns(line) > ui.width) || columns(set.at(-1)) + 2 + columns(code) > ui.width || (own && named && !safe(set.join("\n"))) || (strict && lone(set))) continue;
      best = set;
    }
  if (best) {
    best[best.length - 1] += `  ${ui.dim(code)}`;
    return best.join("\n");
  }
  const cut = String(text).lastIndexOf(" ");
  if (cut > 0) {
    const rest = String(text).slice(0, cut);
    const set = [...(own ? ownWrap(rest, even) : wrapUntrusted(rest, ui.width)).split("\n"), `${indent}${String(text).slice(cut + 1)}  ${ui.dim(code)}`];
    if (columns(set.at(-1)) <= ui.width && !(own && named && !safe(set.join("\n")))) return set.join("\n");
  }
  const whole = ownCodes.has(code) && columns(code) > ui.width - indent.length && columns(code) <= ui.width - headIndent.length;
  if (whole) lines.push(headIndent + ui.dim(code));
  else lines.push(wrap(ui.dim(code), ui.width - indent.length, "", { cut: true }).replace(/^/gm, indent));
  return lines.join("\n");
}

function refusalHead(claim, listing) {
  const offline = Date.parse(claim.offlineAt) <= Date.now();
  return offline
    ? "Not deployed: no new builds until this account is claimed."
    : listing
      ? "Not deployed: an unclaimed account's games can't be public."
      : "Not deployed: this account isn't claimed yet.";
}
function claimRefusal(ui, claim, listing, docs, again = "deploy") {
  const offline = Date.parse(claim.offlineAt) <= Date.now();
  const head = refusalHead(claim, listing);
  const next = listing && !offline ? "release it unlisted, for anyone with its link" : "release this build once the account is claimed";
  return [withCode(`${ui.fail} ${head}`, "NOT_CLAIMED", ui, true), "", claimLine(claim, ui), ...(docs ? ["", ...docsRow(ui, docs)] : []), ...(again === null ? [] : nextBlock([[again, next]], ui))].join("\n");
}

function releasedWarning(error, ui, origin, { token, page, command, originFlag = "", visibility }) {
  const words = typeof error.code === "string" ? (Object.hasOwn(personNeeds, error.code) ? personNeeds[error.code] : Object.hasOwn(listingWords, error.code) ? listingWords[error.code] : undefined) : undefined;
  const code = printable(error.code);
  const head = words
    ? withCode(`${heed(ui)} ${wordsOf(words.head, { token, scope: error.scope, command })}`, code, ui, true)
    : withCode(`${heed(ui)} ${printable(error.message)}`, code, ui);
  const link = words?.link !== false && error.action?.url ? originLink(error.action.url, origin) : undefined;
  const checked = link && !new URL(link).pathname.startsWith("/claim/") ? link : undefined;
  const above = Boolean(words?.above && checked && page && checked === page);
  const shown = words?.says && !above ? checked : undefined;
  const fits = shown && columns(shown) <= ui.width - headIndent.length;
  const sentence = words?.says?.({ claim: false, token, command, above, scope: error.scope, page: Boolean(page), flag: originFlag });
  const says = shown && !fits ? sentence?.replace(/:$/, ".") : sentence;
  const under = (text, style = (line) => line) => wrap(text, ui.width - headIndent.length, "", { even: true }).split("\n").map((line) => headIndent + style(line));
  const outcome = stays.has(visibility) ? `It's released, and stays ${visibility}.` : "It's released.";
  return [
    "",
    head,
    ...under(outcome),
    ...(says ? under(boldCommands(says, ui)) : []),
    ...(shown && says ? (fits ? [headIndent + ui.link(shown, ui.strong(shown))] : [rows([["Link", linkWords(shown, valueIndent.length)]], { width: ui.width, style: ui.dim })]) : []),
  ].join("\n");
}

function expiredText(ui, origin, expiredAt, again) {
  const docs = new URL("/docs/agents/auth#lifetime", origin).href;
  const reason = wrap(expiredWords, ui.width - headIndent.length, "", { even: true }).split("\n");
  return [
    withCode(`${ui.fail} This agent account's claim link expired\u00a0${expiredWhen(expiredAt)}.`, "CLAIM_EXPIRED", ui, true).replace(/\u00a0/g, " "),
    ...reason.map((line) => headIndent + line),
    rows([["Docs", ui.link(docs)]], { width: ui.width, style: ui.dim, cut: true, whole: [docs], links: [docs], guard: linkWords }),
    ...nextBlock(again !== undefined ? expiredNext.flatMap(([words, why]) => (words !== "deploy" ? [[words, why]] : again ? [[again, why]] : [])) : expiredNext, ui),
  ].join("\n");
}

function trustText(ui, { origin, file, token, choices = [], tail }, error) {
  const head = token ? "NIMBLEFOX_TOKEN goes only to a site you name." : "This project names a site this computer doesn't trust yet.";
  const fitting = (links) => links.filter((link) => columns(link) <= ui.width - valueIndent.length);
  const room = ui.width - valueIndent.length;
  const lines = choices.flatMap(([words, command]) => (columns(`${words} ${command}`) <= room ? [`${words} ${ui.bold(command)}`] : [...wrap(words, room, "", { even: true }).split("\n"), ...wrap(ui.bold(command), room, "", { cut: true, whole: [command] }).split("\n")]));
  const fix = [...lines, ...(tail ? wrap(tail, room, "", { even: true }).split("\n") : [])];
  return [
    withCode(`${ui.fail} ${head}`, "USAGE", ui, true),
    rows([["Site", `${origin} (from ${file})`]], { width: ui.width, style: ui.dim, cut: true, whole: fitting([origin]) }),
    fix.length ? fix.map((line, index) => (index ? valueIndent : `${headIndent}${ui.dim("Fix")}${" ".repeat(valueIndent.length - headIndent.length - 3)}`) + line).join("\n") : rows([["Fix", boldCommands(printable(error.fix), ui)]], { width: ui.width, style: ui.dim, cut: true, even: true }),
  ].join("\n");
}

const stays = new Set(["private", "unlisted"]);
function listingLine(code, visibility, context) {
  const words = typeof code === "string" ? (Object.hasOwn(listingWords, code) ? listingWords[code] : Object.hasOwn(personNeeds, code) ? personNeeds[code] : undefined) : undefined;
  const head = words ? wordsOf(words.head, context) : "Not made public: the server refused the listing.";
  return stays.has(visibility) ? `${head} It stays ${visibility}.` : head;
}

function resetWords(resetsAt) {
  const time = new Date(resetsAt);
  const clock = `${String(time.getHours()).padStart(2, "0")}:${String(time.getMinutes()).padStart(2, "0")}`;
  return time.toDateString() === new Date().toDateString() ? clock : `${clock}\u00a0on ${dayMonth(resetsAt).replace(" ", "\u00a0")}`;
}
const limitSubjects = { address: "this network address", network: "this network" };
const accounts = (limit) => `${limit} new account${limit === 1 ? "" : "s"}`;
const limitReasons = {
  address: (limit, per) => `Each address may make ${accounts(limit)} ${per}`,
  network: (limit, per) => `Each network may make ${accounts(limit)} ${per}`,
  everyone: (limit) => `Nimble Fox makes at most ${accounts(limit)} an hour`,
};
function limitHead({ resetsAt, scope, shared }, when) {
  const until = resetsAt ? `until ${when(resetsAt)}` : "for now";
  if (shared) return `Not deployed: ${limitSubjects.network} can't make a new account ${until}.`;
  if (scope === "everyone") return `Not deployed: new agent accounts are paused ${until}.`;
  return Object.hasOwn(limitSubjects, scope ?? "") ? `Not deployed: ${limitSubjects[scope]} can't make a new account ${until}.` : `Not deployed: no new account can be made ${until}.`;
}
const limitLine = (limit) => limitHead(limit, (resetsAt) => claimTime(resetsAt, { left: true, within: 2 * 86_400_000 }));
const limitWhen = () => (resetsAt) => {
  const left = Date.parse(resetsAt) - Date.now();
  return left > 0 ? `${resetWords(resetsAt)} (in\u00a0${timeLeft(left).replace(/ /g, "\u00a0")})` : resetWords(resetsAt);
};
const limitReason = ({ signIn, scope, limit: count, window, block, shared }) => {
  const reason = shared
    ? "This network has used its share of the new accounts an hour; others share the rest"
    : block && count
      ? `Each IPv6 ${block} block may make ${accounts(count)} a day`
      : count && Object.hasOwn(limitReasons, scope ?? "")
        ? limitReasons[scope](count, window === "hour" ? "an hour" : "a day")
        : undefined;
  return reason && `${reason}${signIn ? "; signing in makes none." : "."}`;
};
const claimWhen = (at) => claimTime(at);
const uploadsWhose = ({ limit, scope }) =>
  !limit ? "The" : scope === "account" ? `This account made ${limit} uploads this hour; its` : scope === "address" ? `This network address made ${limit} uploads this hour; its` : `${limit} uploads an hour; the`;
const zoned = (resetsAt) => {
  const zone = new Intl.DateTimeFormat("en-GB", { timeZoneName: "short" }).formatToParts(new Date(resetsAt)).find((part) => part.type === "timeZoneName")?.value;
  return zone ? resetWords(resetsAt).replace(/^\d{2}:\d{2}/, (clock) => `${clock}\u00a0${zone}`) : resetWords(resetsAt);
};
const uploadHead = ({ resetsAt }, when, short = false) => (short ? "Upload limit reached." : `Upload limit reached. The next upload can start at ${when(resetsAt)}.`);
function uploadLimitText(ui, limit, docs, again = "deploy") {
  return [
    withCode(`${ui.fail} ${uploadHead(limit, limitWhen(limit), true)}`, "RATE_LIMITED", ui, true),
    rows([["Cause", `${uploadsWhose(limit)} next upload can start at ${zoned(limit.resetsAt)}${limitWhen(limit)(limit.resetsAt).slice(resetWords(limit.resetsAt).length)}.`]], { width: ui.width, style: ui.dim, even: true }),
    rows([["Fix", "Wait for the time above, then run it again."]], { width: ui.width, style: ui.dim, even: true }),
    ...docsRow(ui, docs),
    ...(again === null ? [] : nextBlock([[again, `run it again after ${resetWords(limit.resetsAt)}`]], ui)),
  ].join("\n").replace(/\u00a0/g, " ");
}
const docsRow = (ui, docs) => (docs ? [rows([["Docs", ui.link(docs)]], { width: ui.width, style: ui.dim, cut: true, whole: [docs], links: [docs], guard: linkWords })] : []);
function accountLimitText(ui, limit, docs, again) {
  const { resetsAt, signIn, soon, flag = "", login = flag } = limit;
  const deploy = again === undefined ? `deploy${flag}` : again;
  const reason = limitReason(limit);
  const after = [deploy, resetsAt ? `run it again after ${resetWords(resetsAt)}` : "run it again later"];
  const steps = !signIn ? [after] : soon && resetsAt ? [after, [`login${login}`, "or sign in now; you approve it once"]] : [[`login${login}`, "sign in to your own account now; you approve it once"], [deploy, "release this build in your account"]];
  return [
    withCode(`${ui.fail} ${limitHead(limit, limitWhen(limit))}`, "RATE_LIMITED", ui, true),
    ...(reason ? wrap(reason, ui.width - headIndent.length, "", { even: true }).split("\n").map((line) => headIndent + line) : []),
    ...docsRow(ui, docs),
    ...nextBlock(steps.filter(([command]) => command), ui),
    ...(stillLines(limit, ui, true) ? [stillLines(limit, ui, true)] : []),
  ].join("\n").replace(/\u00a0/g, " ");
}
function stillWords(limit, full) {
  if (!limit || !["address", "network"].includes(limit.scope)) return undefined;
  const login = `${full ? "nimblefox " : ""}login --device${limit.flag ?? ""}`;
  return `An account already made on this computer keeps working.${limit.signIn ? ` Or the person runs ${login} once, a device sign-in, and deploy then uses their account.` : ""} For CI, a member's token in NIMBLEFOX_TOKEN works for an hour${limit.signIn ? `; or sign in once with ${login} on a machine you keep` : ""}.`;
}
function stillLines(limit, ui, full = false) {
  const words = stillWords(limit, full);
  return words && ["", wrap(words, ui.width, "", { even: true })].join("\n");
}

const jsonText = (value) =>
  JSON.stringify(value).replace(/[\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g, (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`);

const talks = new Set(["login", "logout", "whoami", "token", "claim", "deploy", "status", "tell", "inbox", "multiplayer"]);
export const identityLine = (ui) => wrap(`${ui.accent("nimblefox")} ${ui.dim(version)}`, ui.width, "", { cut: true });

function untrusted(message, fix, trust) {
  const failure = usageError(message, fix);
  failure.shown = { trust };
  return failure;
}

export async function run(argv, { stdout = process.stdout, stderr = process.stderr, env = process.env } = {}) {
  forgetBuilt();
  forgetShort();
  const json = argv.includes("--json");
  const write = (stream, text) => new Promise((resolve) => (text ? stream.write(text.endsWith("\n") ? text : text + "\n", resolve) : resolve()));
  const ui = styleFor(stdout, { env, json });
  const logUi = styleFor(stderr, { env, json });
  const status = statusLine(stderr, logUi, { last: () => [soonText(), stopText()].filter(Boolean).join("\n") });
  let stepAt = Date.now();
  let trail = 0;
  let steps = 0;
  let intro = () => {};
  let soon;
  let folded = false;
  const soonText = () => (soon && !folded ? soonLine(soon, logUi) : "");
  const stopText = (signal) => {
    if (!out.stopNote && !signal) return "";
    out.stopNote ??= `Stopped. Run ${out.rerun?.() ?? `${runner()} ${command ?? ""}`.trim()} again.`;
    const stopped = running ? `${stepLine(running, Date.now() - stepAt, logUi, { stopped: true })}\n` : "";
    const { prose, commands: listed } = commandLayout(out.stopNote);
    const lines = wrap(prose, logUi.width - 2, "", { cut: true, even: true }).split("\n").map((line, index) => `${index ? "  " : `${heed(logUi)} `}${line}`);
    const body = [...lines, ...listed.map((each) => commandLine(each, logUi.width, logUi.bold))].join("\n").replace(/\u00a0/g, " ");
    return `${stopped}${stopped || steps ? "\n" : ""}${body}${shortNote(logUi)}`;
  };
  let running;
  let afterStep = false;
  let ticking;
  const still = (step, { clock = true, still: stillOn = true } = {}) => {
    const stillOff = stillOn === false;
    clearInterval(ticking);
    ticking = undefined;
    if (!step || (logUi.live && logUi.spinner !== false) || clock === false || stillOff) return;
    const since = Date.now();
    const lower = step.charAt(0).toLowerCase() + step.slice(1);
    ticking = setInterval(() => {
      const seconds = Math.round((Date.now() - since) / 10_000) * 10;
      if (seconds >= 10) status.around(() => stderr.write(`${logUi.live ? "  " : ""}Still ${printable(lower)} · ${seconds} s\n`));
    }, 10_000);
    ticking.unref?.();
  };
  const out = {
    json,
    ui,
    logUi,
    status: (text, options) => {
      intro();
      const step = String(typeof text === "function" ? text() : text).split(" · ")[0];
      if (step !== running) still(step, options);
      running = step;
      return status.set(text, options);
    },
    connecting: (origin) => {
      const words = `Connecting to ${siteName(origin)}`;
      intro();
      still("Connecting");
      running = "Connecting";
      const timer = setTimeout(() => {
        const drawn = out.status(words) && logUi.spinner !== false;
        running = "Connecting";
        if (!drawn) logUi.live ? out.log(`  ${words}…`) : out.note(`${words}…`);
      }, 800);
      timer.unref?.();
      return () => clearTimeout(timer);
    },
    step: (text, { failed = false } = {}) => {
      if (!logUi.live) return (still(), false);
      still();
      intro();
      const took = Date.now() - stepAt;
      stepAt = Date.now();
      trail += tenths(took);
      steps++;
      running = undefined;
      afterStep = true;
      status.end(() => stderr.write(`${stepLine(text, took, logUi, { failed })}\n`));
      return true;
    },
    total: (ms) => (steps ? timeOf(trail) : elapsed(ms)),
    retry: (text, { live } = {}) => (live && logUi.live && logUi.spinner !== false ? status.set(live) : out.note(text)),
    lap: () => {
      still();
      status.stop();
      running = undefined;
      stepAt = Date.now();
    },
    space: () => logUi.live && ((afterStep = false), status.around(() => stderr.write("\n"))),
    log: (text) => (intro(), (afterStep = false), status.around(() => stderr.write(`${text}${shortNote(logUi)}\n`))),
    note: (text, whole) => (intro(), (afterStep = false), status.around(() => stderr.write(`${wrapUntrusted(text, logUi.width, whole)}${shortNote(logUi)}\n`))),
    head: (text, tail, after = "") => {
      const lines = (line) => wrapUntrusted(line, logUi.width).split("\n").length;
      const glued = (words) => `${words} ${logUi.dim(tail.replace(/ /g, "\u00a0"))}`;
      if (!after || lines(`${text}${after}`) === 1) {
        const bare = `${text}${after}`;
        return out.note(lines(glued(bare)) === lines(bare) ? `${bare} ${logUi.dim(tail)}` : bare);
      }
      const rest = after.trim().replace(" ", "\u00a0");
      const second = columns(visible(glued(rest))) <= logUi.width - headIndent.length ? `${rest} ${logUi.dim(tail)}` : rest;
      out.note(text);
      out.log(wrap(second, logUi.width - headIndent.length, "", { cut: true }).replace(/\u00a0/g, " ").split("\n").map((line) => headIndent + line).join("\n"));
    },
    event: (value) => json && status.around(() => stderr.write(`${jsonText(value)}\n`)),
    say: (text) => (intro(), status.around(() => (json ? stderr : stdout).write(`${text}\n`))),
    soon: (warning) => logUi.live && Boolean((soon = warning)),
    claimShown: () => (folded = true),
    stdout,
    stderr,
    env,
  };
  let origin;
  let command;
  let stopListener;
  let unwatch = () => {};
  let launcherEnded = false;
  let given = [];
  const withArgv = (value) => (out.unprintable ? { ...value, argv: [...argv] } : value);
  try {
    const parsed = parse(argv[0] === "help" ? (argv[1] && !argv[1].startsWith("-") ? [argv[1], "--help", ...argv.slice(2)] : ["--help", ...argv.slice(1)]) : argv);
    command = parsed.command;
    const { flags, positionals } = parsed;
    given = givenWords(argv[0] === "help" ? [] : argv, command);
    const helpSite = () => {
      try {
        return originOf(flags, env);
      } catch {
        return undefined;
      }
    };
    const versionText = () => (json ? jsonText({ ok: true, version }) : version);
    const helpOut = (text, name) => (json ? jsonText({ ok: true, ...(name ? { command: name } : {}), help: text }) : text);
    if (!command) {
      if (flags.version) return await write(stdout, versionText()), exitCodes.ok;
      if (flags.help || !json) return await write(stdout, helpOut(mainHelp(version, ui, { origin: helpSite() }))), exitCodes.ok;
      throw new CliError(
        ownWords({ code: "USAGE", message: "No command given.", fix: "Run nimblefox --help for the commands; for example nimblefox init, then nimblefox dev.", retryable: false }),
        exitCodes.usage,
      );
    }
    const shellSite = async () => {
      try {
        const site = siteOf(flags, env, process.cwd());
        if (site.from === "file" && site.origin !== defaultOrigin && (env.NIMBLEFOX_TOKEN || !(await knownSite(env, site.origin)))) return undefined;
        return { origin: site.origin, flag: site.from === "flag" ? ` --origin ${originWord(site.origin)}${flags.insecure && site.origin.startsWith("http:") ? " --insecure" : ""}` : "" };
      } catch {
        return undefined;
      }
    };
    if (flags.help) return await write(stdout, helpOut(commandHelp(command, ui, { origin: helpSite(), shell: commands[command]?.shell ? await shellSite() : undefined }), command)), exitCodes.ok;
    if (flags.version) return await write(stdout, versionText()), exitCodes.ok;
    const controlled = [...positionals, flags.dir].some((word) => typeof word === "string" && controlChar.test(word)) ? "folder" : typeof flags.title === "string" && controlChar.test(flags.title) ? "title" : undefined;
    if (controlled) {
      out.unprintable = controlled;
      const words = controlled === "folder" ? "The folder's name has control characters, so no command here names it: rename the folder to have them printed." : "The title has control characters, so no command here names it: give a title without them to have them printed.";
      out.log(logUi.live ? wrap(words, logUi.width - 2, "", { even: true }).split("\n").map((line, index) => (index ? `  ${line}` : `${heed(logUi)} ${line}`)).join("\n") : words);
    }
    out.rerun = (words, extra = [], { drop = [] } = {}) => {
      if (out.unprintable) return extra.length ? `the same command with ${extra.filter((word) => word.startsWith("--")).join(" ")}` : "the same command";
      const kept = without(words ?? given, drop);
      const end = kept.indexOf("--");
      return rerunOf(end < 0 ? [...kept, ...extra] : [...kept.slice(0, end), ...extra, ...kept.slice(end)], out.originFlag ?? "");
    };
    if (stopsOn.has(command) && !(json && ["test", "dev"].includes(command))) {
      stopListener = (signal) => {
        try {
          out.onStop?.();
        } catch {}
        const exit = () => process.exit(signal === "SIGTERM" ? 143 : exitCodes.interrupted);
        if (!json && logUi.live) {
          status.halt();
          const text = [soonText(), stopText(signal)].filter(Boolean).join("\n");
          return stderr.write(text ? `${text}\n` : "", () => {
            for (const each of ["SIGINT", "SIGTERM"]) process.off(each, stopListener);
            process.kill(process.pid, signal);
          });
        }
        status.close();
        const error = interrupted(command, signal, out, { launcher: launcherEnded });
        const said = out.stopWarnings?.() ?? [];
        if (json) stdout.write(`${jsonText(withArgv({ ok: false, error: jsonError({ error }, { command }), ...(said.length ? { warnings: said } : {}), next: nextSteps(error, { command, flag: out.originFlag ?? "", given }) }))}\n`, exit);
        else stderr.write(`${logUi.person ? "\n" : ""}${errorText(error, logUi)}\n`, exit);
      };
      for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, stopListener);
    }
    if (env === process.env)
      unwatch = watchLauncher(env, (signal) => {
        launcherEnded = signal === "SIGTERM";
        process.kill(process.pid, signal);
      });
    const site = siteOf(flags, env, process.cwd());
    origin = site.origin;
    out.siteFrom = site.from;
    if (talks.has(command)) configFolder(env);
    let bare;
    let bareFrom;
    try {
      ({ origin: bare, from: bareFrom } = siteOf({}, env, process.cwd()));
    } catch {}
    out.originFlag = site.from === "flag" && (bare !== origin || (env.NIMBLEFOX_TOKEN && bareFrom === "file")) ? ` --origin ${originWord(origin)}${flags.insecure && origin.startsWith("http:") ? " --insecure" : ""}` : "";
    ui.site = logUi.site = out.originFlag;
    if (origin !== defaultOrigin && (site.from === "flag" || site.from === "env") && !env.NIMBLEFOX_TOKEN && (talks.has(command) || command === "init")) await noteSite(env, origin);
    const trusting = `nimblefox ${command} --origin ${originWord(origin)}`;
    const ours = `nimblefox ${command} --origin ${defaultOrigin}`;
    if (site.from === "file" && origin !== defaultOrigin && env.NIMBLEFOX_TOKEN && talks.has(command))
      throw untrusted(
        `${site.file} names the site ${origin}, and NIMBLEFOX_TOKEN is sent only to a site you name.`,
        `To send the token there on every run: ${trusting}. To send it to Nimble Fox on every run: ${ours}. Or remove "origin" from ${site.file}, or unset NIMBLEFOX_TOKEN.`,
        { origin, file: site.file, token: true, choices: [["Send the token there on every run:", trusting], ["Send it to Nimble Fox on every run:", ours]], tail: `Or remove "origin" from ${site.file}, or unset NIMBLEFOX_TOKEN.` },
      );
    if (site.from === "file" && origin !== defaultOrigin && talks.has(command) && !(await knownSite(env, origin)))
      throw untrusted(
        `${site.file} names the site ${origin}, which this computer doesn't trust yet.`,
        `If you trust the site: ${trusting}. If not, on every run: ${ours}. Or remove "origin" from ${site.file}.`,
        { origin, file: site.file, choices: [["If you trust the site:", trusting], ["If not, on every run:", ours]], tail: `Or remove "origin" from ${site.file}.` },
      );
    out.stopNote = defaultStop(command, flags, origin, out);
    const handler = await loaders[command]();
    const result = await handler({ flags, positionals, origin, out });
    still();
    status.close();
    if (result.done) return exitCodes.ok;
    if (result.error) result.error.fix = asRun(withSite(result.error.fix, out.originFlag));
    if (json) await write(stdout, jsonText(withArgv({ ok: !result.error, ...(result.error ? { error: jsonError({ error: result.error }, { origin, command }) } : {}), ...result.json, ...(result.error ? { next: nextSteps(result.error, { command, flag: out.originFlag ?? "", origin, given }) } : {}) })));
    else {
      intro();
      if (soonText()) await write(stderr, `${soonText()}${ui.live ? "\n" : ""}`);
      await write(stdout, result.error && !ui.live ? errorText(result.error, ui, [], { origin, command, originFlag: out.originFlag, next: nextSteps(result.error, { command, flag: out.originFlag ?? "", origin, given, text: true }) }) : result.human);
      await write(stdout, shortNote(ui).replace(/^\n/, ""));
    }
    return result.exit ?? exitCodes.ok;
  } catch (failure) {
    still();
    status.close();
    if (!json && logUi.live && failure instanceof CliError && failure.error?.code === "INTERRUPTED" && out.stopNote) {
      await write(stderr, `\r\x1b[2K${stopText()}`);
      return failure.exit;
    }
    command ??= argv.find((token) => Object.hasOwn(commands, token));
    if (!(failure instanceof CliError)) {
      const denied = failure?.code === "EACCES" || failure?.code === "EPERM";
      const error = denied
        ? ownWords({
            code: "PERMISSION_DENIED",
            message: `Can't ${failure?.syscall === "open" || failure?.syscall === "scandir" || failure?.syscall === "read" ? "read" : "use"} ${printable(typeof failure.path === "string" ? failure.path : "a file")}: permission denied.`,
            fix: "Make it readable, move it out of the game's folder, or run the command in the game's own folder.",
            retryable: false,
          })
        : {
            code: "INTERNAL",
            message: `The CLI failed: ${failure?.message ?? failure}.`,
            fix: asRun(`Run the command again; if it fails the same way, report it: nimblefox feedback "${command ?? "nimblefox"} failed" --details "<this message>".`),
            retryable: false,
          };
      if (!json) intro();
      if (!json && soonText()) await write(stderr, `${soonText()}\n`);
      if (json) await write(stdout, jsonText(withArgv({ ok: false, error, next: nextSteps(error, { command, given }) })));
      else await write(stderr, `${errorText(error, logUi)}\n${env.NIMBLEFOX_DEBUG ? logUi.dim(failure?.stack ?? "") : ""}`);
      return denied ? exitCodes.validation : exitCodes.server;
    }
    if (!json) intro();
    const blocks = failure.bundle && (failure.extra?.errors?.length ?? 0) > 1 ? failure.extra.errors : undefined;
    for (const each of blocks ?? [failure.error]) {
      if (madeByCli(each)) each.fix = asRun(withSite(each.fix, out.originFlag));
      if (ownError(each) && buildCodes.has(each.code) && each.docs === undefined && origin) each.docs = new URL("/docs/agents/quickstart.md#host-an-html5-build", origin).href;
    }
    if (logUi.live && failure.error?.code === "NOT_CLAIMED" && failure.shown?.claim) folded = true;
    if (!json && soonText()) await write(stderr, `${soonText()}\n`);
    else if (!json && logUi.live && afterStep && !failure.shown?.released) await write(stderr, "\n");
    if (!json && failure.shown?.released)
      await write(stdout, ui.live ? failure.shown.released : `${failure.shown.released}\n\n${listingLine(failure.error?.code, failure.shown.visibility, { token: Boolean(env.NIMBLEFOX_TOKEN), scope: failure.error?.scope, command })}`.trimEnd());
    const signedIn = Boolean(env.NIMBLEFOX_TOKEN) && failure.error?.code === "AUTH_INVALID" && origin ? await storedFor(env, origin) : false;
    const nextArgs = { command, flag: out.originFlag ?? "", origin, given, envToken: Boolean(env.NIMBLEFOX_TOKEN), signedIn, ...(failure.shown ?? {}), login: failure.extra?.login, build: failure.build };
    const vite = failure.vite ? [{ command: "npx vite build --base=./", why: "build it with paths relative to the page" }] : [];
    const next = failure.next ?? [...vite, ...nextSteps(failure.error, nextArgs)];
    const textNext = failure.next ?? [...vite, ...nextSteps(failure.error, { ...nextArgs, person: logUi.live, text: true })];
    if (json) await write(stdout, jsonText(withArgv({ ok: false, error: jsonError(failure, { origin, command, token: Boolean(env.NIMBLEFOX_TOKEN), originFlag: out.originFlag ?? "", rerun: out.rerun?.(), signedIn }), ...(jsonExtra(failure.extra) ?? {}), next })));
    else {
      const options = { origin, command, token: Boolean(env.NIMBLEFOX_TOKEN), originFlag: out.originFlag ?? "", ...(out.unprintable ? { unprinted: true } : { rerun: out.rerun?.(), unlisted: out.rerun?.(undefined, [], { drop: ["--visibility"] }), withFolder: (folder) => rerunOf(swapFolder(given, folder), out.originFlag ?? "") }), signedIn, ...(failure.shown ?? {}) };
      const text = blocks ? blocks.map((each, index) => errorText(each, logUi, [], { ...options, ...(index === blocks.length - 1 ? { next: textNext } : {}) })).join("\n\n") : errorText(failure.error, logUi, (failure.extra?.errors ?? []).slice(1), { ...options, next: textNext });
      await write(stderr, text);
      const report = reportLine(failure, command, out.originFlag);
      if (report) await write(stderr, `${report}\n`);
      await write(stderr, shortNote(logUi).replace(/^\n/, ""));
    }
    return failure.exit;
  } finally {
    unwatch();
    if (stopListener) for (const signal of ["SIGINT", "SIGTERM"]) process.off(signal, stopListener);
  }
}

const expectedWaits = new Set(["BUSY", "UPLOADS_PAUSED", "ACCOUNTS_PAUSED"]);
function reportLine(failure, command, originFlag) {
  const error = failure.error ?? {};
  const status = failure.status ?? error.status;
  if (!(status >= 500) || expectedWaits.has(error.code)) return undefined;
  const code = typeof error.code === "string" && /^[A-Z0-9_]{1,60}$/.test(error.code) ? error.code : "SERVER_ERROR";
  const id = [error.requestId, failure.requestId].find((each) => typeof each === "string" && /^req_[0-9a-f]{16}$/.test(each));
  return asRun(`If this keeps failing, report it: nimblefox feedback "${command ?? "nimblefox"} failed with ${code}" --details "<what happened>"${id ? ` --request-id ${id}` : ""}${originFlag ?? ""}`);
}

const apiFixes = new Set(["AUTH_REQUIRED", "AUTH_INVALID", "INVALID_GRANT", "RATE_LIMITED", "SCOPE_MISSING", "LIMIT_UPLOADED_GAMES", "BUILD_TOO_LARGE", "STORAGE_LIMIT", "INVALID_REQUEST", "GAME_NOT_FOUND", "BUNDLE_LAYOUT", "LIMIT_REACHED", "MULTIPLAYER_OFF", "MULTIPLAYER_NEEDS_HTML5", "MULTIPLAYER_PUBLISH_FAILED", "SERVERS_NEED_PRO"]);
function jsonError(failure, options) {
  const error = failure.error?.code === "INVALID_GRANT" && failure.error.cause === undefined ? { ...failure.error, cause: grantCause } : failure.error;
  if (madeByCli(failure.error) || ownError(failure.error)) return { ...error, ...(typeof error.fix === "string" ? { fix: proseOf(error.fix) } : {}) };
  const out = { ...error };
  if (!apiFixes.has(error.code)) return error;
  if (options.token && error.code === "AUTH_INVALID") out.source = "env";
  const piped = /^ {2}Fix {5}(.*)$/m.exec(errorText(error, styleFor(undefined), [], { ...options, ...(failure.shown ?? {}), released: undefined, sentence: true }))?.[1];
  if (piped && piped !== error.fix) {
    out.serverFix = error.fix;
    out.fix = proseOf(asRun(piped)).replace(/ \(Action, below\)/g, " (action.url)");
    const still = stillWords(failure.shown?.accountLimit, false);
    if (still) out.fix = `${out.fix} ${still}`;
  }
  return out;
}
const proseOf = (text) => commandLayout(text).prose;
const jsonExtra = (extra) =>
  extra && {
    ...extra,
    ...(Array.isArray(extra.errors) ? { errors: extra.errors.map((each) => (typeof each?.fix === "string" ? { ...each, fix: proseOf(each.fix) } : each)) } : {}),
    ...(extra.login && typeof extra.login.fix === "string" ? { login: { ...extra.login, fix: proseOf(extra.login.fix) } } : {}),
  };

async function storedFor(env, origin) {
  try {
    return Boolean((await readCredentials(credentialsPath(env))).origins[origin]);
  } catch {
    return false;
  }
}

const signedOutReads = new Set(["whoami", "claim"]);
const noAccount = "or nimblefox deploy, which makes an agent account a person can claim later, where the site makes them.";

const buildCodes = new Set(["BUILD_NEEDED", "BUNDLE_LAYOUT", "BUNDLE_ROOT_PATH"]);

const stopsOn = new Set(["deploy", "login", "logout", "whoami", "token", "claim"]);
function defaultStop(command, flags, origin, out) {
  const again = `Run ${out.rerun()} again.`;
  const site = siteName(origin);
  if (command === "claim") return `Stopped before ${site} answered. ${again}`;
  if (command === "logout") return `Stopped; still signed in here. ${again}`;
  if (command === "login" && flags.device && !flags["no-wait"]) return `Stopped before ${site} gave a code. ${again}`;
  if (command === "login") return `Stopped; not signed in. ${again}`;
  return undefined;
}
export function interrupted(command, signal, out, { launcher = false } = {}) {
  const note = out.stopNote ?? "";
  const cut = note.search(/\. (?=Run |The code )/);
  const head = (cut >= 0 ? note.slice(0, cut) : note).replace(/\.$/, "");
  const tail = cut >= 0 ? note.slice(cut + 2) : "";
  const what = head.replace(/^Stopped(; | (?=before ))?/, (_, sep) => (sep === "; " ? "; " : sep ? " " : ""));
  const fix = tail ? tail.charAt(0).toUpperCase() + tail.slice(1) : `Run ${out.rerun?.() ?? `nimblefox ${command}`} again.`;
  return ownWords({ code: "INTERRUPTED", message: launcher ? `${command} was stopped because its launcher (npx) ended${what}.` : `${command} was stopped (${signal})${what}.`, fix: asRun(fix), retryable: true, ...(out.stopExtra ?? {}) });
}
function givenWords(argv, command) {
  const words = [];
  for (let index = 0; index < argv.length; index++) {
    const word = argv[index];
    if (word === "--json" || word === "--insecure" || word.startsWith("--origin=")) continue;
    if (word === "--origin") {
      index++;
      continue;
    }
    const split = /^(--[a-z][a-z-]*)=(.*)$/s.exec(word);
    if (split && split[2].startsWith("-")) words.push(shellWord(word));
    else if (split) words.push(split[1], shellWord(split[2]));
    else words.push(shellWord(word));
  }
  return words.length ? words : command ? [command] : [];
}
const rerunOf = (words, flag = "") => printedCommand(words, flag);
const swapFolder = (words, folder) => {
  const kept = without(words, ["folder", "--dir"]);
  return folder === undefined ? kept : [...kept, ...(String(folder).startsWith("-") ? ["--"] : []), shellWord(folder)];
};
const unshell = (word) => (/^'(?:[^']|'\\'')*'$/.test(word) ? word.slice(1, -1).replace(/'\\''/g, "'") : word);
const plainFolder = (folder) => String(folder).replace(/^\.\/(?=.)/, "");
const canon = (command) => {
  const match = /^(?:env -u NIMBLEFOX_TOKEN )?(?:npx --yes \S+|nimblefox) (.*)$/.exec(command);
  if (!match) return command;
  try {
    const { command: name, positionals, flags } = parse(shellSplitWords(match[1]).filter(Boolean).map(unshell));
    return JSON.stringify([name, positionals.map(plainFolder), Object.entries(flags).sort(([a], [b]) => (a < b ? -1 : 1))]);
  } catch {
    return command;
  }
};
function without(words, drop) {
  if (!drop.length) return words;
  const [name, ...rest] = words;
  const kept = [name];
  for (let i = 0; i < rest.length; i++) {
    const word = rest[i];
    const joined = /^(--[a-z][a-z-]*)=/.exec(unshell(word));
    if (joined) {
      if (!drop.includes(joined[1])) kept.push(word);
      continue;
    }
    const flag = /^--?([a-z][a-z-]*)$/.exec(word);
    const valuedFlag = flag && Boolean(commands[name]?.flags?.[flag[1]]?.value);
    if (flag && drop.includes(word)) {
      if (valuedFlag) i++;
      continue;
    }
    if (flag) {
      kept.push(word);
      if (valuedFlag && rest[i + 1] !== undefined) kept.push(rest[++i]);
      continue;
    }
    if (word === "--" && drop.includes("folder")) {
      i++;
      continue;
    }
    if (drop.includes("folder") && word !== "--") continue;
    kept.push(word);
  }
  return kept;
}

const printedCommand = (words, flag = "") => {
  if (!Array.isArray(words)) return withSite(`nimblefox ${words}`, flag).replace(/^nimblefox(?= )/, runner());
  if (words.some((word) => controlChar.test(word))) return undefined;
  const site = flag && siteCommandNames.has(words[0]) && !words.includes("--origin") && !words.includes("--help") ? flag.trim().split(" ") : [];
  const end = words.indexOf("--");
  const placed = end < 0 ? [...words, ...site] : [...words.slice(0, end), ...site, ...words.slice(end)];
  return builtCommand([runner(), ...placed].join(" "));
};

const byFile = (pairs, key) => {
  const files = new Map();
  for (const pair of pairs) if (typeof pair?.file === "string" && typeof pair[key] === "string") files.set(pair.file, [...(files.get(pair.file) ?? []), pair[key]]);
  return [...files].map(([file, values]) => `${file}: ${values.join(", ")}`).join("; ");
};
const sizeLimit = (error) =>
  (error.code === "LIMIT_VERSION_BYTES" || error.code === "LIMIT_STORAGE") && Number.isFinite(error.limit)
    ? `${byteSize(error.limit)} ${error.code === "LIMIT_VERSION_BYTES" ? "a version" : "in all"}${Number.isFinite(error.used) ? ` (${error.code === "LIMIT_VERSION_BYTES" ? "this build" : "held"}: ${byteSize(error.used)})` : ""}`
    : undefined;

export const nextSteps = (error, options) => stepsOf(error, options).filter((step) => typeof step.command === "string");
function stepsOf(error, { command, flag = "", origin, trust, uploadLimit, accountLimit, claim, roomByClaim = false, emptyFolder = false, newFolder, login: loginRoute, build, given = [], upload, busyFolder, starterFolder, withoutFlag, noSdk = false, originCheck = false, envToken = false, signedIn = false, person = false, text = false } = {}) {
  const step = (words, why) => ({ command: printedCommand(words, flag), why });
  const asGiven = given.length && given[0] === command ? given : command ? [command] : undefined;
  const again = (why) => [step(asGiven ?? "--help", why)];
  const plus = (extra) => {
    const words = asGiven ?? [command ?? "deploy"];
    const end = words.indexOf("--");
    return end < 0 ? [...words, ...extra] : [...words.slice(0, end), ...extra, ...words.slice(end)];
  };
  const deployAgain = command === "deploy" && asGiven ? asGiven : ["deploy"];
  const code = typeof error?.code === "string" ? error.code : "";
  if (trust)
    return [
      { command: printedCommand(`${command} --origin ${originWord(trust.origin)}`), why: "if you trust the site this project names" },
      { command: printedCommand(`${command} --origin ${defaultOrigin}`), why: "to use Nimble Fox; pass it on every run, or remove \"origin\" from the project's file" },
    ];
  if (typeof error?.deploy === "string") return [step(command === "deploy" && asGiven ? swapFolder(asGiven, error.deploy || undefined) : `deploy${error.deploy ? ` ${error.deploy}` : ""}`, "deploy the folder that holds index.html")];
  if (code === "FOLDER_COPIED") return [step(plus(["--new-game"]), "make a new game from this folder"), step(plus(["--same-game"]), "keep updating the game it came with")];
  if (code === "USAGE" && noSdk) return [step(without(asGiven ?? ["init"], ["--multiplayer"]), "write the single-player starter instead")];
  if (code === "USAGE" && busyFolder) return [step(plus(["--force"]), "write only the missing files"), step(swapFolder(asGiven ?? ["init"], typeof busyFolder === "string" ? busyFolder : "my-game"), "make the game in a new folder")];
  if (code === "USAGE" && withoutFlag && asGiven) return [step(without(asGiven, [withoutFlag]), `the same command without ${withoutFlag}`)];
  if (code === "USAGE" && starterFolder) return [step(swapFolder(without(asGiven ?? ["init"], ["--force"]), starterFolder), "write the multiplayer starter into a new folder")];
  if (code === "USAGE" && typeof error.guess === "string") return [step(error.guess, "did you mean this?") , step(`${error.guess.split(" ")[0]} --help`, "show its flags"), ...(/^Unknown command /.test(error.message) ? [step("--help", "list every command")] : [])];
  if (code === "USAGE") return [step(command ? `${command} --help` : "--help", command ? `show ${command}'s flags` : "show the commands and their flags")];
  if (code === "BUILD_NEEDED" && build) return [{ command: build, why: "build the game into dist/" }, step(["deploy"], "then deploy the build"), step(["deploy", "."], "or deploy this folder as it is")];
  if (code === "PUBLIC_NEEDS_REVIEW") return [];
  if (code === "BUNDLE_LAYOUT" && typeof newFolder === "string") return [step(["init", newFolder], "write a starter game into a new folder"), { command: `cd ${newFolder}`, why: "then run it from there" }];
  if (code === "BUNDLE_LAYOUT" && emptyFolder) return [step(["init"], "write a starter game into this folder"), step(asGiven ?? [command], `then ${command === "deploy" ? "release it" : `run ${command} on it`}`)];
  if (code === "BUNDLE_LAYOUT" && typeof error.folder === "string") return [{ command: `cd ${error.folder}`, why: "the game's folder, which holds index.html" }, step(asGiven ? swapFolder(asGiven) : command, "run it there")];
  if (code === "CLAIM_EXPIRED") return [step("logout", "sign out of the expired account"), step(deployAgain, command === "deploy" ? "release the game in a new account, with a new claim link" : "from the game's folder, release the game in a new account, with a new claim link")];
  if (code === "NOT_CLAIMED") return [step("claim", "show the claim link for the person"), step(deployAgain, "release this build once the account is claimed")];
  if ((code === "LIMIT_VERSION_BYTES" || code === "LIMIT_STORAGE") && roomByClaim) return [step("claim", "show the claim link: a claimed account has more room"), step(deployAgain, "release this build once the account is claimed or the build is smaller")];
  if (code === "GAME_IN_UNCLAIMED_ACCOUNT") return [step("claim", "show the claim link for the person"), step(deployAgain, "release this build once the account is claimed"), step(plus(["--new-game"]), "or make a new game in the account signed in now")];
  if (code === "RATE_LIMITED" && accountLimit) {
    const again = step(deployAgain, accountLimit.resetsAt && !text ? `run it again after ${accountLimit.resetsAt}` : text ? "run it again once new accounts open" : "run it again later");
    if (loginRoute && text) {
      const logins = [{ command: loginRoute.device.replace(/ --no-wait\b/, ""), why: "sign in now; the person approves it once" }, { command: loginRoute.device, why: "or get the link and code, then login to wait" }];
      return accountLimit.soon ? [again, ...logins] : [...logins, again];
    }
    const logins = loginRoute ? [{ command: loginRoute.device, why: "get a sign-in link and code for the person" }, { command: loginRoute.command, why: "wait for the person's approval" }] : [];
    return accountLimit.soon ? [again, ...logins] : [...logins, again];
  }
  if (code === "RATE_LIMITED" && uploadLimit) return [step(deployAgain, text ? "run it again once the limit resets" : `run it again after ${uploadLimit.resetsAt}`)];
  const unset = envToken && code === "AUTH_INVALID" ? "env -u NIMBLEFOX_TOKEN " : "";
  const login = (words, why) => ({ command: `${unset}${printedCommand(words, flag)}`, why });
  const rerun = unset && asGiven && command !== "login" && printedCommand(asGiven, flag) ? [{ command: `${unset}${printedCommand(asGiven, flag)}`, why: signedIn ? "use this computer's sign-in, not the refused NIMBLEFOX_TOKEN" : "run it again once signed in" }] : [];
  if (rerun.length && signedIn) return rerun;
  if (code === "SERVER_ERROR" && originCheck && !text)
    return command === "deploy" && asGiven
      ? [step(asGiven, "check that the origin is a Nimble Fox site (--origin or NIMBLEFOX_ORIGIN), then run it again"), login("login --device --no-wait", "or sign in instead: get a sign-in link and code for the person"), login("login --device", "wait for the person's approval")]
      : [login("login --device --no-wait", "sign in instead: get a sign-in link and code for the person"), login("login --device", "wait for the person's approval")];
  if (code === "SERVER_ERROR" && error.signIn === "device" && !text)
    return [login("login --device --no-wait", "get a sign-in link and code for the person"), login("login --device", "wait for the person's approval"), ...(command === "deploy" && asGiven ? [step(asGiven, "or run it again once the site allows it")] : [])];
  if (person && !unset && ["AUTH_REQUIRED", "INVALID_GRANT"].includes(code))
    return [
      step("login", "sign in with a browser on this computer"),
      step("login --device", "or with a code, where no browser opens here"),
      ...(code === "AUTH_REQUIRED" && signedOutReads.has(command) ? [step(deployAgain, "or make an agent account a person can claim later")] : []),
    ];
  if (person && !unset && ["EXPIRED_TOKEN", "ACCESS_DENIED"].includes(code)) return [step("login --device", "get a new code and wait for its approval")];
  if (["AUTH_REQUIRED", "AUTH_INVALID", "INVALID_GRANT", "EXPIRED_TOKEN", "ACCESS_DENIED", "CREDENTIALS_UNREADABLE", "NEEDS_MEMBER_SIGN_IN"].includes(code))
    return [
      login("login --device --no-wait", unset ? "get a sign-in code without the refused NIMBLEFOX_TOKEN" : "get a sign-in link and code for the person"),
      login("login --device", "wait for the person's approval"),
      ...(code === "AUTH_REQUIRED" && signedOutReads.has(command) ? [step(deployAgain, "make an agent account a person can claim later, where the site makes them")] : []),
      ...rerun,
    ];
  const scoped = error?.scope === "publish" ? " --publish" : "";
  if (code === "SCOPE_MISSING" && text) return [step(`login --device${scoped}`, "sign in again with the access needed (the person approves it)"), step(asGiven ?? ["deploy"], "then run it again")];
  if (code === "SCOPE_MISSING") return [step(`login --device --no-wait${scoped}`, "sign in again with the access needed"), step(`login --device${scoped}`, "wait for the person's approval")];
  const alone = (why) => step(deployAgain, why);
  if (command === "multiplayer" && code === "LIMIT_REACHED")
    return [
      step("claim", "show the claim link: once the person claims the account, the limit is lifted"),
      step("multiplayer off", "or, in the folder of another of its games, turn that game's online play off"),
      step(asGiven, "then run it again"),
    ];
  if (command === "multiplayer" && (code === "MULTIPLAYER_OFF" || code === "MULTIPLAYER_NEEDS_HTML5")) return [];
  if (command === "multiplayer" && code === "SERVERS_NEED_PRO") return [step(["deploy"], "from the game's folder, release a build that lists at most 4 servers; its release turns online play on")];
  if (code === "SERVERS_NEED_PRO") return [alone("once multiplayer.json lists at most 4 servers")];
  if (code === "LIMIT_REACHED") return [step("claim", "show the claim link: once the person claims the account, the limit is lifted"), alone("or, once multiplayer.json is out of the build, release this game alone")];
  if (code === "MULTIPLAYER_OFF" && asGiven?.includes("--multiplayer")) return [step(asGiven, "once the site offers online play for this game, turn it on"), step(without(asGiven, ["--multiplayer"]), "or, once multiplayer.json is out of the build, release the game alone")];
  if (code === "MULTIPLAYER_OFF" || code === "MULTIPLAYER_NEEDS_HTML5") return [alone("once multiplayer.json is out of the build, release the game alone")];
  if (code === "MULTIPLAYER_PUBLISH_FAILED") return [alone("once multiplayer.json is corrected, or out of the build")];
  if (code === "MULTIPLAYER_TURNED_OFF") return [alone("once multiplayer.json is out of the build, release the game alone, as its owner left it"), step(plus(["--multiplayer"]), "only if the game's owner wants online play back: turns it on and releases this build")];
  if (code === "GAME_NOT_FOUND") return command === "multiplayer" ? [] : [step(plus(["--new-game"]), "make a new game in this account")];
  if (code === "NETWORK") return again("run it again once the site can be reached");
  if (code === "TEST_TIMEOUT" && Number.isSafeInteger(error.suggestedTimeout))
    return [step([...without(asGiven ?? ["test"], ["--timeout"]), "--timeout", String(error.suggestedTimeout)], "run it again with a longer limit, in the background if your shell stops long commands"), step(["deploy"], "or deploy it and open the play link")];
  if (code === "TEST_TIMEOUT") return [step(["deploy"], "deploy it and open the play link"), step(asGiven ?? ["test"], "or run it again once the computer is less busy")];
  if (code === "UPLOAD_IN_PROGRESS") {
    const replace = step(asGiven.includes("--replace-upload") ? asGiven : plus(["--replace-upload"]), "cancel that upload and upload this build; a run still uploading it then fails");
    const wait = step(asGiven, upload?.until ? `wait for that upload to end, by ${upload.until}, then run it again` : "wait for that upload to end, then run it again");
    return upload?.replace === false ? [wait, replace] : upload?.replace === true ? [replace, wait] : [wait];
  }
  if (code === "INTERRUPTED") {
    const note = error.fix ?? "";
    return again(/resumes/.test(note) ? "resume the same upload" : /saved until|stays saved/.test(note) ? "wait on the saved code again" : "run it again");
  }
  return again(error?.retryable ? "run it again" : error?.code === "LIMIT_UPLOADED_GAMES" ? "run it again once a game is removed" : error?.needsHuman ? "run it again once the person has done the Action" : "run it again once the Fix is done");
}
