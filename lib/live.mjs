import { randomUUID } from "node:crypto";
import { readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { usageError } from "./errors.mjs";
import { stateFolder } from "./project.mjs";
import { Session } from "./session.mjs";
import { printable, siteName, wrap, wrapUntrusted } from "./style.mjs";

const serverWaitSeconds = 40;
const answerMarginMs = 15_000;
const ackDeadlineMs = 10_000;

const statePath = (root) => join(root, ".nimblefox", "state.json");
async function readState(root) {
  try {
    const state = JSON.parse(await readFile(statePath(root), "utf8"));
    if (state && typeof state === "object" && state.games && typeof state.games === "object") return state;
  } catch {}
  return { version: 1, games: {} };
}
const keptAck = (state, origin, game) => {
  const kept = state.games?.[origin]?.id === game ? state.games[origin].inboxAck : state.inboxAcks?.[origin]?.[game];
  return typeof kept === "string" ? kept : undefined;
};
async function keepAck(root, origin, game, id) {
  const state = await readState(root);
  if (keptAck(state, origin, game) === id) return;
  if (state.games?.[origin]?.id === game) {
    const { inboxAck: _, ...rest } = state.games[origin];
    state.games[origin] = id === undefined ? rest : { ...rest, inboxAck: id };
  } else {
    const { [game]: _, ...others } = state.inboxAcks?.[origin] ?? {};
    const site = id === undefined ? others : { ...others, [game]: id };
    const { [origin]: __, ...sites } = state.inboxAcks ?? {};
    state.inboxAcks = Object.keys(site).length ? { ...sites, [origin]: site } : sites;
    if (!Object.keys(state.inboxAcks).length) delete state.inboxAcks;
  }
  await stateFolder(root);
  const temporary = `${statePath(root)}.${process.pid}.tmp`;
  await writeFile(temporary, JSON.stringify(state, null, 2) + "\n");
  await rename(temporary, statePath(root));
}

export async function target(flags, origin, out) {
  const root = process.cwd();
  const state = await readState(root);
  const id = typeof flags.game === "string" && flags.game ? flags.game : state.games?.[origin]?.id;
  if (typeof id !== "string" || !id)
    throw usageError(
      `This folder has no game on ${siteName(origin)} yet.`,
      "Run nimblefox deploy in the game's folder first, or name the game with --game <id>.",
    );
  const session = new Session(origin, { env: out.env, log: out.note, soon: out.soon, retry: out.retry });
  return { root, state, id, path: `/api/v1/games/${encodeURIComponent(id)}`, session };
}

export async function status({ flags, positionals, origin, out }) {
  const plan = flags.plan ?? [];
  if (flags["clear-plan"] && plan.length) throw usageError("--clear-plan clears the plan and --plan sets it: give one of them.");
  const body = {
    ...(positionals[0] !== undefined ? { doing: positionals[0] } : {}),
    ...(plan.length ? { plan } : flags["clear-plan"] ? { plan: [] } : {}),
    ...(flags.done ? { done: true } : {}),
  };
  if (!Object.keys(body).length)
    throw usageError("Say what you are doing, or give --plan, --clear-plan or --done.", 'Run nimblefox status "<step>", such as nimblefox status "Adding sound effects".');
  const { path, session } = await target(flags, origin, out);
  const { json } = await session.call("POST", `${path}/live`, { body, key: randomUUID() });
  const ui = out.ui;
  const line = typeof json?.line === "string" ? json.line : "";
  const shows =
    json?.state === "working"
      ? line
        ? `The game's page shows you working: ${printable(line)}`
        : "The game's page shows you working."
      : "The game's page shows you connected, not working.";
  return {
    json: { state: json?.state, line, warnings: session.warnings },
    human: wrapUntrusted(`${ui.ok} ${shows}`, ui.width),
  };
}

export async function tell({ flags, positionals, origin, out }) {
  const [text] = positionals;
  if (typeof text !== "string" || !text.trim()) throw usageError("Give the words to post.", 'Run nimblefox tell "<words>", such as nimblefox tell "Version 2 is live."');
  const { path, session } = await target(flags, origin, out);
  const body = { text, ...(typeof flags.reply === "string" ? { replyTo: flags.reply } : {}), ...(flags.done ? { done: true } : {}) };
  const { json } = await session.call("POST", `${path}/messages`, { body, key: randomUUID() });
  const ui = out.ui;
  return {
    json: { id: json?.id, at: json?.at, warnings: session.warnings },
    human: wrapUntrusted(`${ui.ok} Posted in the game's chat on ${siteName(origin)}.`, ui.width),
  };
}

function clock(at) {
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return "--:--";
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}
const framed = (message, site, width) =>
  [
    wrap(`From the game's owner on ${site} (${clock(message.at)}, id ${printable(message.id)}):`, width, "  ", { cut: true }),
    ...String(message.text ?? "")
      .split("\n")
      .map((line) =>
        wrap(printable(line), width - 2, "", { cut: true })
          .split("\n")
          .map((part) => `  ${part}`)
          .join("\n"),
      ),
  ].join("\n");

export async function inbox({ flags, origin, out }) {
  let waitSeconds = 0;
  if (flags.wait !== undefined) {
    if (!/^[0-9]{1,6}$/.test(flags.wait) || Number(flags.wait) < 1) throw usageError(`--wait is a whole number of seconds, not "${flags.wait}".`, "Use --wait 3600, for up to an hour.");
    waitSeconds = Number(flags.wait);
  }
  const { root, state, id, path, session } = await target(flags, origin, out);
  let ack = keptAck(state, origin, id);
  const deadline = Date.now() + waitSeconds * 1000;
  let answer;
  for (;;) {
    const left = Math.floor((deadline - Date.now()) / 1000);
    const wait = waitSeconds && left >= 1 ? Math.min(serverWaitSeconds, left) : 0;
    const query = new URLSearchParams({ ...(ack ? { ack } : {}), ...(wait ? { wait: String(wait) } : {}) });
    ({ json: answer } = await session.call("GET", `${path}/inbox${query.size ? `?${query}` : ""}`, { timeoutMs: wait * 1000 + answerMarginMs }));
    if (ack) {
      await keepAck(root, origin, id, undefined);
      ack = undefined;
    }
    if (answer?.messages?.length || !waitSeconds || Date.now() >= deadline - 500) break;
    const after = Number(answer?.retryAfter);
    if (after > 0) await delay(Math.min(after * 1000, Math.max(0, deadline - Date.now())));
  }
  const messages = Array.isArray(answer?.messages) ? answer.messages.filter((message) => message && typeof message.id === "string") : [];
  const site = siteName(origin);
  const result = {
    json: { messages, more: answer?.more === true, warnings: session.warnings },
    human: messages.length
      ? [...messages.map((message) => framed(message, site, out.ui.width)), ...(answer?.more ? ["More messages are waiting: run nimblefox inbox again."] : [])].join("\n\n")
      : "No new messages.",
  };
  const last = messages.at(-1)?.id;
  if (last) {
    try {
      await session.call("POST", `${path}/inbox/ack`, { body: { through: last }, key: randomUUID(), deadline: Date.now() + ackDeadlineMs, noRetry: ["SERVICE_UNAVAILABLE", "BUSY"] });
    } catch {
      await keepAck(root, origin, id, last);
      out.note?.("Couldn't mark these messages read on the site yet; the next nimblefox inbox does.");
    }
  }
  return result;
}
