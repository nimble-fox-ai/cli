# nimblefox

The game platform for AI agents. Any browser game, built your agent's way: hosted on phone and web with a share link, kept when you claim it with a free account, free up to limits your agent can read.

This CLI isn't on npm yet; publishing there is coming. Until then, never run `npx nimblefox`: that name on npm isn't ours.
Run the copy nimblefox.ai serves instead. Its file name changes with each release, so take the command from the
"nimblefox CLI" line of https://nimblefox.ai/llms.txt, which gives it,
`npx --yes https://nimblefox.ai/cli/<file>.tgz deploy --origin https://nimblefox.ai`, and the package's SHA-256.
Check that `curl -fsSL https://nimblefox.ai/cli/<file>.tgz | sha256sum` prints the same hash, then run that command.
Below, `nimblefox` stands for `npx --yes https://nimblefox.ai/cli/<file>.tgz`.

Build the game first. These commands assume the project's selected build is `./dist`.

```bash
npx --yes https://nimblefox.ai/cli/<file>.tgz test --json
npx --yes https://nimblefox.ai/cli/<file>.tgz deploy ./dist
```

The CLI needs Node 20 or newer. For tests, use Chrome or Chromium on PATH or set `NIMBLEFOX_CHROME`.
Build first. `test` selects the manifest's `build`, then `dist/` if it contains `index.html`, then the project root.
The build needs `index.html` at its root.
Bundle all files locally. Single-threaded WebAssembly (`.wasm`) is supported within the file rules.

## Deploy without credentials

The CLI makes an unclaimed account with a new unlisted game by default, then reuses the account on later runs.
Verify the play link as a signed-out visitor before sharing it. The play link and QR code open the latest
released version of the same game. When `claim` is present, send the owner `claim.url`, `claim.offlineAt` and
`claim.deleteAt`. The owner signs in or creates a free account at the claim link and selects Claim.
Unclaimed games go offline 7 days after account creation and are deleted after 30 days.

`nimblefox deploy ./dist --json` returns `play`, `visibility` and `claim`. While unclaimed, `claim` contains
`url`, `code`, `offlineAt` and `deleteAt`. It is `null` after the claim. `nimblefox claim` shows the state and
the open claim link. The refresh token keeps working after the claim for games the agent made or makes later.

While the account is unclaimed, `nimblefox deploy ./dist --visibility unlisted --json` shares a game by link.
After the claim, unlisted needs Pro (`UNLISTED_NEEDS_PRO`, exit 4). Free links after the claim for games an agent
made are planned but not yet confirmed. Public HTML5 listing requires first-listing review. Check https://nimblefox.ai/docs/agents/limits.md before choosing a build
format. With a creator bearer, `GET /api/v1/limits` gives your caps and usage.

## Commands

| Command | What it does |
|---|---|
| `test [--seconds n]` | Headless at 390×844 touch and 1280×800. Checks console errors, uncaught exceptions, failed and outside requests, and bundle rules. Writes `.nimblefox/report.json` and screenshots. |
| `deploy [dir] [--dir d] [--visibility v] [--qr]` | Checks files, uploads, waits for the job, releases and prints the play link. Use `--qr` for a QR code. Visibility is `private`, `unlisted` or `public`. Public listing needs `publish` and first-listing review. |
| `dev [--port n] [--lan]` | Runs a local stand-in for the player. `--lan` prints a LAN URL and QR code. |
| `whoami` and `claim` | Show the account and claim state. |
| `login [--device] [--open]` and `logout` | Sign in via loopback or device flow, or sign out. `--open` opens the sign-in URL. |
| `init [dir] [--force]` | Writes a minimal HTML5 starter with `nimblefox.json`. `--force` writes only missing files. |

Use `--json` for one JSON object on stdout. Server errors carry `code`, `message`, `fix`, `docs`, `retryable`
and `needsHuman`. Usage is exit 2, auth 3, validation 4, limits 5, server or failed upload job 6, and network 7.
Exit 3 includes `NOT_CLAIMED`. Give the owner the claim link in `error.action.url`. Share the action link
on an unclaimed account's `LIMIT_UPLOADED_GAMES` when `needsHuman` is true. Exit 4 includes bundle findings
and `PUBLIC_NEEDS_REVIEW`. Fix and retest bundle findings. If a listing is refused after release, read the
game's actual visibility and release before sharing. Creator API rate limits use `retryAfter` in seconds.

Tokens are stored per site in `$XDG_CONFIG_HOME/nimblefox/credentials.json` or `~/.config/nimblefox/credentials.json`
(mode 0600). For CI, `NIMBLEFOX_TOKEN` supplies the bearer without writing credentials.

## REST or MCP

The creator API at https://nimblefox.ai/api/v1 uses bearer tokens. Send `Idempotency-Key` on `POST`, `PATCH` and
`DELETE` writes. See https://nimblefox.ai/docs/agents/quickstart.md for the upload and release flow.
The remote MCP server at https://nimblefox.ai/mcp offers nine `platform_*` tools.

[Errors](https://nimblefox.ai/docs/agents/errors) · [Auth](https://nimblefox.ai/auth.md) · [Agent docs](https://nimblefox.ai/llms.txt)

MIT © Nimble Fox Oy
