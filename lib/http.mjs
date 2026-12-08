import { setTimeout as delay } from "node:timers/promises";
import { cliError, CliError, exitCodes, exitFor, oauthError, ownWords } from "./errors.mjs";
import { printable } from "./style.mjs";
import { version } from "./version.mjs";

export const userAgent = `nimblefox-cli/${version}`;
const maxTries = 5;
const maxRetryAfterSeconds = 60;

class Dropped extends Error {}
let quietUntil = 0;
function causeOf(text) {
  const said = printable(text);
  const known = [
    [/ECONNREFUSED/, "the connection was refused (ECONNREFUSED)"],
    [/ENOTFOUND|EAI_AGAIN/, "the site's name doesn't resolve (ENOTFOUND)"],
    [/ECONNRESET/, "the connection was reset (ECONNRESET)"],
    [/ETIMEDOUT|no answer in/, said.startsWith("no answer in") ? said : "the connection timed out (ETIMEDOUT)"],
    [/CERT|certificate|SSL|TLS/i, `the site's certificate isn't trusted (${said})`],
  ].find(([pattern]) => pattern.test(said));
  return known ? known[1] : said;
}
export class OutOfTime extends Error {
  constructor(error) {
    super("out of time");
    this.error = error;
  }
}

async function send(origin, method, path, { headers = {}, body, timeoutMs = 60_000 } = {}) {
  try {
    const response = await fetch(new URL(path, origin), {
      method,
      headers: { "User-Agent": userAgent, Accept: "application/json", ...headers },
      body,
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
    });
    return { status: response.status, headers: Object.fromEntries(response.headers), body: Buffer.from(await response.arrayBuffer()) };
  } catch (error) {
    const cause = error?.name === "TimeoutError" ? `no answer in ${Math.round(timeoutMs / 1000)} s` : error?.cause?.message ?? error?.message ?? String(error);
    throw Object.assign(new Dropped(cause), { silent: error?.name === "TimeoutError" });
  }
}

const parseJson = (buffer) => {
  try {
    return JSON.parse(buffer.toString("utf8"));
  } catch {
    return undefined;
  }
};
const catalogueError = (json) =>
  json && typeof json.error === "object" && json.error && typeof json.error.code === "string" ? json.error : undefined;

const refusedDrop = /ECONNREFUSED|ENOTFOUND|EAI_AGAIN|EHOSTUNREACH|ENETUNREACH|bad port/;
const firstTryMs = 15_000;
const laterTryMs = 30_000;
const silentTries = 3;
const writeTryMs = 60_000;
const settleMs = 30_000;
const settlePauseMs = 2_000;
const writeTries = 2;
const triesFor = (drop, dropRetry, read, method) => (dropRetry === false ? 1 : refusedDrop.test(drop.message) ? 2 : drop.silent && read ? silentTries : drop.silent && method !== "PUT" ? writeTries : maxTries);
const pauseFor = (drop, attempt) => (refusedDrop.test(drop.message) ? 300 : Math.min(500 * 2 ** (attempt - 1), 4000));
export async function request(origin, method, path, options = {}) {
  const { idempotent = method === "GET" || method === "PUT", kind = "api", onRetry, noRetry = [], deadline, dropRetry } = options;
  const read = method === "GET";
  const left = () => (deadline === undefined ? Infinity : deadline - Date.now());
  const pause = async (ms, error) => {
    if (ms >= left()) throw new OutOfTime(error);
    await delay(ms);
  };
  let lastDrop;
  const began = Date.now();
  for (let attempt = 1; ; attempt++) {
    let answer;
    if (left() <= 0) throw new OutOfTime();
    try {
      answer = await send(origin, method, path, { ...options, timeoutMs: Math.min(options.timeoutMs ?? (read ? (attempt === 1 ? firstTryMs : laterTryMs) : writeTryMs), left()) });
    } catch (error) {
      if (!(error instanceof Dropped)) throw error;
      if (left() <= 0) throw new OutOfTime();
      lastDrop = error;
      const tries = triesFor(error, dropRetry, read, method);
      const write = error.silent && !read && method !== "PUT";
      if (idempotent && write && attempt < tries) {
        const total = (writeTries * writeTryMs + settleMs) / 60_000;
        onRetry?.(`No answer from ${origin} in ${writeTryMs / 1000} s; checking whether it went through before sending it again (${attempt + 1} of ${tries}), for up to ${total} min in all.`, { live: `No answer from ${origin} yet · checking whether it went through` });
        for (const end = Date.now() + Math.min(settleMs, left()); Date.now() < end; ) {
          await delay(Math.min(settlePauseMs, Math.max(0, end - Date.now())));
          if (!options.settle) continue;
          let done;
          try {
            done = await options.settle();
          } catch {}
          if (done) return { status: 200, headers: {}, json: done, settled: true };
        }
        continue;
      }
      if (idempotent && attempt < tries) {
        const silent = error.silent ? `No answer from ${origin} ${attempt === 1 && read ? `in ${firstTryMs / 1000} s` : "yet"}` : `Can't reach ${origin}`;
        const bound = error.silent && read && attempt === 1 ? `, for up to ${Math.round((firstTryMs + (silentTries - 1) * laterTryMs + 3000) / 1000)} s in all` : "";
        onRetry?.(`${silent}; trying again (${attempt + 1} of ${tries})${bound}.`, { live: `${error.silent ? `No answer from ${origin} yet` : `Can't reach ${origin}`} · trying again (${attempt + 1} of ${tries})` });
        await pause(pauseFor(error, attempt));
        continue;
      }
      throw ownWords(cliError("NETWORK", `Can't reach ${origin}.`, "Check the network connection and the origin (--origin or NIMBLEFOX_ORIGIN), then run the command again.", exitCodes.network, {
        retryable: true,
        cause: lastDrop.silent && attempt > 1 ? `no answer after ${attempt} tries over ${Math.round((Date.now() - began) / 1000)} s` : causeOf(lastDrop.message),
        docs: "https://nimblefox.ai/docs/agents/quickstart#run-the-cli-from-this-site",
      }));
    }
    const json = parseJson(answer.body);
    if (answer.status >= 200 && answer.status < 300) return { status: answer.status, headers: answer.headers, json };
    const error = kind === "oauth" && json && typeof json.error === "string" ? undefined : catalogueError(json);
    if (error) {
      const resets = (Date.parse(error.resetsAt) - Date.now()) / 1000;
      const wait = Math.max(Number(error.retryAfter ?? answer.headers["retry-after"]) || 0, Number.isFinite(resets) ? Math.ceil(resets) : 0);
      if (error.retryable === true && !noRetry.includes(error.code) && attempt < maxTries && !(wait > maxRetryAfterSeconds)) {
        const seconds = wait > 0 ? wait : Math.min(2 ** (attempt - 1), 8);
        if (seconds * 1000 >= left()) throw new OutOfTime(error);
        const words = error.code === "RATE_LIMITED" || error.code === "BUSY" ? `Waiting ${seconds} s: the site asked to slow down.` : `Waiting ${seconds} s: the site isn't ready yet.`;
        if (Date.now() >= quietUntil) onRetry?.(words, { live: `Waiting ${seconds} s for the site` });
        quietUntil = Math.max(quietUntil, Date.now() + seconds * 1000);
        await delay(seconds * 1000);
        continue;
      }
      throw Object.assign(new CliError(error, exitFor(error, answer.status)), { status: answer.status, requestId: answer.headers["x-request-id"] });
    }
    if (kind === "oauth" && json && typeof json.error === "string") throw oauthError(json, answer.status);
    if (answer.status >= 500 && idempotent && attempt < 3) {
      onRetry?.("The site answered with a passing error; trying again.", { live: "The site answered with a passing error · trying again" });
      await pause(1000 * attempt);
      continue;
    }
    const text = printable(answer.body.toString("utf8")).replace(/\s+/g, " ").trim().slice(0, 200);
    const failed = cliError(
      "SERVER_ERROR",
      `${origin} answered ${method} ${new URL(path, origin).pathname} with ${answer.status}${text ? `: ${text}` : ""}.`,
      answer.status === 404
        ? "Check that the origin is a Nimble Fox site with the creator API (--origin or NIMBLEFOX_ORIGIN)."
        : "Run the command again in a few minutes. If it keeps failing, the site may be down.",
      exitCodes.server,
      { retryable: answer.status >= 500, status: answer.status },
    );
    throw Object.assign(failed, { requestId: answer.headers["x-request-id"] });
  }
}

export const postForm = (origin, path, fields, options = {}) =>
  request(origin, "POST", path, {
    ...options,
    kind: "oauth",
    idempotent: false,
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: Buffer.from(new URLSearchParams(fields).toString()),
  });
