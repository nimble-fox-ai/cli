import { agentMade, agentState, claimExpired, claimLine, claimOf, claimTime, deleted, expiredWhen, lastDay, noteClaimed, soonWords, stateOf } from "./agent.mjs";
import { boldCommands, commandLine, withSite } from "./args.mjs";
import { commandName, runner } from "./capabilities.mjs";
import { exitCodes, ownWords } from "./errors.mjs";
import { Session } from "./session.mjs";
import { columns, headWrap, printable, rows, siteName, wrap, wrapUntrusted } from "./style.mjs";

export const heed = (ui) => (ui.color ? ui.bold(ui.warn("!")) : "!");
const gluedSite = (command, ui) => command.replace(/ --origin (\S+)/g, (flag, site) => (columns(`--origin ${site}`) <= ui.width - 2 ? ` --origin\u00a0${site}` : flag));
export const nextCommand = (command, ui) => (command.startsWith(`${runner()} `) ? command : withSite(`nimblefox ${command}`, ui.site).replace(/^nimblefox(?= )/, runner()));
export const nextBlock = (steps, ui) => [
  "",
  ui.bold("Next:"),
  ...steps.slice(0, 3).flatMap(([command, says]) => [commandLine(nextCommand(command, ui), ui.width, ui.bold), ...wrap(says, ui.width - 4, "", { even: true }).split("\n").map((line) => `    ${line}`)]),
];
export const expiredNext = [
  ["logout", "sign out of this account"],
  ["deploy", "release the game in a new account, with a new claim link"],
];
export const expiredWords = `It was never claimed, so ${deleted}`;
export const expiredHead = (me) => `This agent account's claim link expired\u00a0${expiredWhen(me?.claim?.expiresAt ?? me?.deleteAt)}`;
export const siteTail = (site) => ` ·\u00a0${site}`;
const spaced = (text) => text.replace(/\u00a0/g, " ");
export function headLine(text, site, ui, options = {}) {
  const wrapped = (line) => spaced(wrap(line, ui.width, "  ", { cut: true, ...options }));
  const head = wrapped(text);
  const withSite = wrapped(`${text}${siteTail(site)}`);
  return withSite.split("\n").length === head.split("\n").length ? withSite : head;
}
export const lastDayHead = (left, ui) => `${heed(ui)} ${ui.bold(left.replace(/ /g, "\u00a0"))} left to claim`;
export const soonLine = (warning, ui) =>
  spaced(wrap(`${heed(ui)} ${boldCommands(withSite(soonWords(warning, commandName(), ui.bold), ui.site), ui)}`, ui.width, "  ", { cut: true, even: true }));

export async function claim({ origin, out }) {
  const session = new Session(origin, { env: out.env, log: out.note, soon: out.soon, retry: out.retry });
  const answered = out.connecting?.(origin);
  let me;
  try {
    ({ json: me } = await session.call("GET", "/api/v1/me"));
  } finally {
    answered?.();
  }
  out.stopNote = undefined;
  await noteClaimed(session, me);
  const kept = !session.envToken && session.entry?.agent ? await agentState(origin, out.env) : undefined;
  if (kept?.claim) return keptClaim(kept.claim, me, origin, out, session);
  if (kept?.claimedBy) return keptClaimed(kept.claimedBy, me, origin, out, session);
  const state = stateOf(me);
  const link = claimOf(me, origin);
  const ui = out.ui;
  const site = ui.bold(siteName(origin));
  const asMember = (name) => (name == null ? "" : ` as ${ui.bold(printable(name))}`);
  const words = { what: "its games", plural: true, heading: true };
  const tail = siteTail(siteName(origin));
  const person = ui.live && {
    unclaimed: () => {
      out.claimShown();
      const left = lastDay(link);
      return [headLine(left ? `${lastDayHead(left, ui)} this agent account` : `${heed(ui)} This agent account isn't claimed yet`, siteName(origin), ui), "", claimLine(link, ui, words)];
    },
    expired: () => [
      headLine(`${heed(ui)} ${expiredHead(me)}`, siteName(origin), ui),
      ...wrap(expiredWords, ui.width - 2, "", { even: true }).split("\n").map((line) => `  ${line}`),
      ...nextBlock(expiredNext.map(([words, why]) => [words, words === "deploy" ? `from the game's folder, ${why}` : why]), ui),
    ],
    claimed: () =>
      agentMade(session)
        ? [spaced(headWrap(`${ui.ok} Claimed${me?.name ? ` by ${ui.bold(printable(me.name))}` : ""}${tail}`, ui.width))]
        : [headWrap(`${ui.ok} Signed in to ${siteName(origin)}${asMember(me?.name)}, a member's account: there is nothing to claim.`, ui.width)],
  };
  const expiredError =
    state === "expired"
      ? ownWords({
          ...claimExpired(me, origin).error,
          message: `This agent account on ${siteName(origin)} was never claimed, and its claim link expired at ${claimTime(link?.deleteAt ?? me?.deleteAt) ?? "an unknown time"}; ${deleted}`,
          fix: `For a new claim link, run ${commandName()} logout, then ${commandName()} deploy: it releases the game again in a new account and prints that account's claim link.`,
        })
      : undefined;
  const human = (person || {
    unclaimed: () => [`This account on ${site} is unclaimed, an agent's own.`, claimLine(link, ui)],
    expired: () => [],
    claimed: () =>
      agentMade(session)
        ? [me?.name ? wrapUntrusted(`${ui.ok} This account on ${site} is claimed: it is ${ui.bold(printable(me.name))}'s.`, ui.width) : `${ui.ok} This account on ${site} is claimed.`]
        : [wrapUntrusted(`${ui.ok} Signed in to ${site}${asMember(me?.name)}, a member's account: there is nothing to claim.`, ui.width)],
  })[state]();
  return {
    json: { origin, state, claim: state === "unclaimed" ? link : null, account: { id: me?.id, name: me?.name ?? null, kind: me?.kind }, warnings: session.warnings },
    human: human.join("\n"),
    ...(expiredError ? { exit: exitCodes.auth, error: expiredError } : {}),
  };
}

function keptClaim(link, me, origin, out, session) {
  const ui = out.ui;
  const name = typeof me?.name === "string" && me.name ? printable(me.name) : undefined;
  if (ui.live) out.claimShown();
  const human = ui.live
    ? [
        headLine(`${heed(ui)} The agent account this computer made isn't claimed yet`, siteName(origin), ui),
        "",
        claimLine(link, ui, { what: "its games", plural: true, heading: true }),
        "",
        `  ${wrap(`${name ? `You're signed in as ${ui.bold(name)}: ` : ""}claiming it while signed in moves its games to your account.`, ui.width - 2, "  ", { cut: true, even: true })}`,
      ]
    : [`The agent account this computer made on ${siteName(origin)} is unclaimed${name ? `; you're signed in as ${name}` : ""}.`, claimLine(link, ui)];
  return { json: { origin, state: "unclaimed", claim: link, account: { id: null, name: null, kind: "unclaimed" }, signedIn: { id: me?.id, name: me?.name ?? null }, warnings: session.warnings }, human: human.join("\n") };
}

function keptClaimed(by, me, origin, out, session) {
  const ui = out.ui;
  const mine = by.id != null && by.id === me?.id;
  const name = typeof by.name === "string" && by.name ? printable(by.name) : undefined;
  const words = `The agent account this computer made is claimed${name ? ` by ${ui.bold(name)}` : ""}; its games are in ${mine ? "your account" : name ? "their account" : "the account that claimed it"}.`;
  return {
    json: { origin, state: "claimed", account: { id: me?.id ?? null, name: me?.name ?? null, kind: "member" }, kept: { claimedBy: by, yours: mine }, warnings: session.warnings },
    human: headWrap(`${ui.ok} ${words}`, ui.width),
  };
}
