import { runner } from "./capabilities.mjs";
import { cliError, exitCodes } from "./errors.mjs";
import { Session } from "./session.mjs";
import { siteName } from "./style.mjs";

export const tokenMargin = 5 * 60_000;

export async function token({ origin, out }) {
  const session = new Session(origin, { env: out.env, log: out.note, soon: out.soon, retry: out.retry });
  const source = await session.source();
  if (source === "none")
    throw cliError(
      "AUTH_REQUIRED",
      `This computer has no sign-in for ${siteName(origin)}, so there is no token to print.`,
      "Run nimblefox login, or nimblefox login --device with no browser.",
      exitCodes.auth,
    );
  out.stopNote = `Stopped before ${siteName(origin)} answered. Run ${out.rerun?.() ?? `${runner()} token${out.originFlag ?? ""}`} again.`;
  const slow = setTimeout(() => out.status(`Connecting to ${siteName(origin)}`), 800);
  try {
    await session.call("GET", "/api/v1/me", { dropRetry: false, margin: tokenMargin });
  } finally {
    clearTimeout(slow);
    out.stopNote = undefined;
  }
  const value = source === "env" ? session.envToken : session.entry.accessToken;
  return {
    json: { token: value, expiresAt: source === "env" ? null : session.entry.expiresAt, origin, source },
    human: value,
  };
}
