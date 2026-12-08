
export const exitCodes = { ok: 0, usage: 2, auth: 3, validation: 4, limit: 5, server: 6, network: 7, interrupted: 130 };

export class CliError extends Error {
  constructor(error, exit) {
    super(error.message);
    this.error = error;
    this.exit = exit;
  }
}

const cliMade = new WeakSet();
export const cliError = (code, message, fix, exit, extras = {}) => {
  const failure = new CliError({ code, message, fix, retryable: false, ...extras }, exit);
  cliMade.add(failure.error);
  return failure;
};
export const madeByCli = (error) => cliMade.has(error);

export const ownCodes = new Set([
  "BAD_JSON", "BUNDLE_FILE_TYPE", "BUNDLE_LAYOUT", "BUNDLE_PATH", "BUNDLE_TOO_LARGE", "BUNDLE_TOO_MANY_FILES", "CHROME_FAILED", "CHROME_NOT_FOUND",
  "BUILD_NEEDED", "CLAIM_EXPIRED", "CONSOLE_ERROR", "CREDENTIALS_UNREADABLE", "EXPIRED_TOKEN", "EXTERNAL_REQUEST", "INTERNAL", "INTERRUPTED", "JOB_TIMEOUT",
  "LOGIN_TIMEOUT", "MANIFEST_INVALID", "MISSING_SDK", "MULTIPLAYER_TURNED_OFF", "NETWORK", "PORT_IN_USE", "RELEASE_REPLAYED", "REQUEST_FAILED", "SERVER_ERROR",
  "CONFIG_IN_BUILD", "SAVE_NOT_KEPT", "TEST_TIMEOUT", "UNCAUGHT_EXCEPTION", "UPLOAD_FAILED", "USAGE",
  "ACCESS_DENIED", "FOLDER_UNREADABLE", "PERMISSION_DENIED", "UNCLAIMED_SIGN_OUT",
  "DEV_RUNNING",
  "GAME_UNRESPONSIVE", "MATCH_NOT_OVER", "PLAYER_NEVER_JOINED", "PLAYER_NEVER_SENT", "PLAYERS_SPLIT", "ROOM_NOT_LISTED", "ROOM_REQUEST_FAILED", "STATE_NOT_RECEIVED", "WORLD_NOT_KEPT",
]);

const ownMade = new WeakSet();
export const ownWords = (error) => (ownMade.add(error instanceof CliError ? error.error : error), error);
export const ownError = (error) => ownMade.has(error);

export const usageError = (message, fix = "Run nimblefox --help for the commands and their flags.", extra) => {
  const failure = cliError("USAGE", message, fix, exitCodes.usage, extra);
  ownWords(failure.error);
  return failure;
};

export function exitFor(error, status) {
  const code = error?.code ?? "";
  if (["AUTH_REQUIRED", "AUTH_INVALID", "SCOPE_MISSING", "NOT_CLAIMED"].includes(code)) return exitCodes.auth;
  if (code.startsWith("LIMIT_") || code === "RATE_LIMITED") return exitCodes.limit;
  if (status >= 500) return exitCodes.server;
  return exitCodes.validation;
}

const oauthFixes = {
  INVALID_GRANT: "Run nimblefox login (or nimblefox login --device) to sign in again. To leave this stored sign-in alone, set NIMBLEFOX_CONFIG_DIR to an empty folder outside your project (/tmp/my-agent, say): deploy then makes a new unclaimed account there.",
  EXPIRED_TOKEN: "Run nimblefox login --device again for a new code, and approve it within its time.",
  ACCESS_DENIED: "Run nimblefox login again once the account holder agrees to approve it.",
  SLOW_DOWN: "Wait a while, then run nimblefox login again.",
  TEMPORARILY_UNAVAILABLE: "Wait a while, then run nimblefox login again.",
};
const oauthOwn = {
  ACCESS_DENIED: ["Sign-in was denied.", "The code was denied on the site."],
  EXPIRED_TOKEN: ["The sign-in code expired.", "The code wasn't approved before its time ran out."],
};
export function oauthError(body, status) {
  const code = String(body.error).toUpperCase().replace(/[^A-Z0-9_]/g, "_");
  if (Object.hasOwn(oauthOwn, code)) {
    const [message, cause] = oauthOwn[code];
    return ownWords(cliError(code, message, oauthFixes[code], exitCodes.auth, { cause }));
  }
  const message = typeof body.error_description === "string" && body.error_description ? body.error_description : `The sign-in was refused (${body.error}).`;
  const exit = code === "SLOW_DOWN" && status === 429 ? exitCodes.limit : status >= 500 ? exitCodes.server : exitCodes.auth;
  return cliError(code, message, oauthFixes[code] ?? "Run nimblefox login to sign in again.", exit);
}
