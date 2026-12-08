import { agentHeader, checkedClaimUrl, claimTime } from "./agent.mjs";
import { CliError } from "./errors.mjs";
import { postForm, request } from "./http.mjs";
import { printable } from "./style.mjs";
import { clientId, credentialsPath, entryFrom, readCredentials, writeCredentials } from "./credentials.mjs";

export class Session {
  constructor(origin, { env = process.env, log, soon, retry = log } = {}) {
    this.origin = origin;
    this.retry = retry;
    this.log = log;
    this.soon = soon;
    this.envToken = env.NIMBLEFOX_TOKEN || undefined;
    this.path = credentialsPath(env);
    this.refreshed = false;
    this.warnings = [];
    this.agent = agentHeader(env);
  }

  async source() {
    if (this.envToken) return "env";
    this.entry ??= (await readCredentials(this.path)).origins[this.origin] ?? null;
    return this.entry ? "stored" : "none";
  }
  get signedIn() {
    return Boolean(this.envToken || this.entry);
  }

  async refresh(deadline) {
    this.refreshed = true;
    const { json } = await postForm(this.origin, "/oauth/token", {
      grant_type: "refresh_token",
      refresh_token: this.entry.refreshToken,
      client_id: clientId,
    }, { onRetry: this.retry, deadline });
    const entry = { ...this.entry, ...entryFrom(json, this.entry.scopes) };
    entry.refreshToken ??= this.entry.refreshToken;
    await this.store(entry);
  }

  async store(given) {
    const file = await readCredentials(this.path);
    const { agent: _, ...entry } = given;
    const kept = file.origins?.[this.origin]?.agent;
    if (kept) entry.agent = kept;
    file.origins = { ...file.origins, [this.origin]: entry };
    await writeCredentials(file, this.path);
    this.entry = entry;
  }

  note(json) {
    for (const warning of Array.isArray(json?.warnings) ? json.warnings : []) {
      if (!warning || typeof warning.code !== "string" || this.warnings.some((seen) => seen.code === warning.code)) continue;
      if (warning.code === "CLAIM_SOON" || warning.claim?.url !== undefined) checkedClaimUrl(warning.claim?.url, this.origin);
      this.warnings.push(warning);
      if (warning.code === "CLAIM_SOON" && Date.parse(warning.claim?.expiresAt) <= Date.now()) continue;
      if (warning.code === "CLAIM_SOON" && this.soon?.(warning)) continue;
      const link = warning.claim?.url;
      const when = claimTime(warning.offlineAt, { left: true }) ?? "an unknown time";
      const until = claimTime(warning.claim?.expiresAt, { left: true });
      if (warning.code === "OWNER_MESSAGES") {
        const count = Number.isSafeInteger(warning.count) && warning.count > 0 ? warning.count : undefined;
        this.log?.(`Warning OWNER_MESSAGES: the game's owner sent ${count === 1 ? "a message" : `${count ?? "some"} messages`} for you in its chat on the site.${typeof warning.fix === "string" ? ` ${printable(warning.fix)}` : ""}`, []);
        continue;
      }
      if (warning.code === "LIMIT_REACHED") {
        this.log?.("Warning LIMIT_REACHED: the game was released to play alone, as this account has online play on for as many games as an unclaimed account may. Have its person claim it (nimblefox claim shows the link), then run nimblefox deploy --multiplayer to put it online.", []);
        continue;
      }
      this.log?.(
        warning.code === "CLAIM_SOON"
          ? Date.parse(warning.offlineAt) <= Date.now()
            ? `Warning CLAIM_SOON: this account's games stopped playing for others at ${when}; its person can still claim it${until ? ` until ${until}, when the account and its games are due to be deleted` : ""}: ${link}`
            : `Warning CLAIM_SOON: this account's games stop playing for others at ${when} unless the person the agent works for claims it: ${link}`
          : `Warning ${printable(warning.code)}${warning.message ? `: ${printable(warning.message)}` : ""}${link ? ` ${link}` : ""}`,
        link ? [link] : [],
      );
    }
  }

  async bearer(deadline, margin = 30_000) {
    const source = await this.source();
    if (source === "env") return this.envToken;
    if (source === "none") return undefined;
    if (!this.refreshed && !(Date.parse(this.entry.expiresAt) > Date.now() + margin)) await this.refresh(deadline);
    return this.entry.accessToken;
  }

  async call(method, path, { body, key, raw, timeoutMs, noRetry, deadline, dropRetry, settle, margin } = {}) {
    for (;;) {
      const token = await this.bearer(deadline, margin);
      const headers = {
        ...this.agent,
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(key ? { "Idempotency-Key": key } : {}),
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(raw ? { "Content-Type": "application/octet-stream" } : {}),
      };
      const payload = raw ?? (body !== undefined ? Buffer.from(JSON.stringify(body)) : undefined);
      try {
        const answer = await request(this.origin, method, path, {
          headers,
          body: payload,
          timeoutMs,
          noRetry,
          deadline,
          dropRetry,
          settle,
          idempotent: method === "GET" || method === "PUT" || Boolean(key),
          onRetry: this.retry,
        });
        this.note(answer.json);
        if (typeof answer.headers?.date === "string") this.lastDate = answer.headers.date;
        return answer;
      } catch (error) {
        const stored = token && !this.envToken;
        if (error instanceof CliError && error.error.code === "AUTH_INVALID" && stored && !this.refreshed) {
          await this.refresh(deadline);
          continue;
        }
        throw error;
      }
    }
  }
}
