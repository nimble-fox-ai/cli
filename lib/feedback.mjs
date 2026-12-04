import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { usageError } from "./errors.mjs";
import { Session } from "./session.mjs";
import { printable, wrapUntrusted } from "./style.mjs";
import { version } from "./version.mjs";

export const feedbackKinds = ["bug", "feedback", "docs", "feature_request", "security"];
const logsChars = 16_000;
const lf = (text) => text.replace(/\r\n/g, "\n");
const ansi = /\u001b\[[0-?]*[ -/]*[@-~]|\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)|\u001b[@-Z\\-_]/g;
const refused = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069]/g;
function cleanLog(text) {
  const plain = lf(text).replace(ansi, "").replace(/\r/g, "\n");
  const dropped = plain.match(refused)?.length ?? 0;
  return { text: plain.replace(refused, ""), dropped };
}

async function stdinText() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8");
}

async function logsOf(path) {
  let read;
  try {
    read = await readFile(path, "utf8");
  } catch {
    throw usageError(`Can't read the log file ${printable(path)}.`, "Give --logs a text file you can read, or leave it out.");
  }
  const { text, dropped } = cleanLog(read);
  const characters = [...text];
  return characters.length > logsChars ? { logs: characters.slice(-logsChars).join(""), cut: true, dropped } : { logs: text, cut: false, dropped };
}

export async function feedback({ flags, positionals, origin, out }) {
  const [title] = positionals;
  if (typeof title !== "string" || !title.trim())
    throw usageError("Give the report a title, one line in quotes.", 'Run nimblefox feedback "<title>" --details "<what happened>".');
  if (typeof flags.details !== "string")
    throw usageError("Say what happened with --details.", 'Use --details "<what happened>", or --details - to read it from stdin.');
  const details = lf(flags.details === "-" ? await stdinText() : flags.details);
  if (!details.trim()) throw usageError("The details are empty.", 'Use --details "<what happened>", or --details - to read it from stdin.');
  const { logs, cut, dropped } = typeof flags.logs === "string" ? await logsOf(flags.logs) : {};
  const agent = typeof flags.agent === "string" ? flags.agent : out.env?.NIMBLEFOX_AGENT || undefined;
  const text = (name) => (typeof flags[name] === "string" ? lf(flags[name]) : undefined);
  const body = Object.fromEntries(
    Object.entries({
      kind: flags.kind ?? "bug",
      title,
      details,
      steps: text("steps"),
      expected: text("expected"),
      actual: text("actual"),
      gameId: flags.game,
      version: flags["game-version"],
      requestId: flags["request-id"],
      clientVersion: `nimblefox-cli/${version}`,
      agent,
      os: `${process.platform} ${process.arch}`,
      logs,
    }).filter(([, value]) => value !== undefined),
  );
  if (dropped) out.note?.(`The log file holds ${dropped} control or bidi character${dropped === 1 ? "" : "s"} the site refuses, so ${dropped === 1 ? "it is" : "they are"} left out.`);
  if (cut) out.note?.("The log file is longer than 16,000 characters, so only its last 16,000 are sent.");
  const session = new Session(origin, { env: out.env, log: out.note, soon: out.soon, retry: out.retry });
  const { json } = await session.call("POST", "/api/v1/feedback", { body, key: randomUUID() });
  const id = typeof json?.id === "string" ? json.id : "";
  return {
    json: { id, ...(session.warnings.length ? { warnings: session.warnings } : {}) },
    human: wrapUntrusted(`${out.ui.ok} Sent report ${printable(id)} to the Nimble Fox team.`, out.ui.width),
  };
}
