import { readFileSync } from "node:fs";
import { join } from "node:path";
import { asRun, capabilities, commandName, runner } from "./capabilities.mjs";
import { usageError } from "./errors.mjs";
import { linkWords } from "./agent.mjs";
import { columns, labelColumn, rows, visible, wrap } from "./style.mjs";

const common = {
  origin: { value: "url", help: "Site: NIMBLEFOX_ORIGIN or the project's or nimblefox.ai" },
  insecure: { help: "Allow plain http to a remote site; tokens go unencrypted" },
  json: { help: "Print one JSON object on stdout; progress goes to stderr" },
  help: { help: "Show this help" },
};
const versionFlag = { version: { help: "Print the CLI's version" } };

export const commands = {
  login: {
    summary: "Sign in to the site and store a token for it",
    usage: "nimblefox login [--device [--no-wait]] [--publish] [--all-games] [--open]",
    about: [
      "Without --device, it prints a sign-in link and waits for its callback on 127.0.0.1. With --device, it prints a link and a code to approve on any device, and polls until the code is approved.",
      "Its access, in the consent page's words: “See, create and change games made with the Nimble Fox CLI or your agents”; with --all-games, “See, create and change all your games”.",
      "The code is saved until it expires, so the next login waits on it: --no-wait prints it and exits at once, and a wait that is stopped can be run again.",
      "With --json, stderr has one JSON line before the wait: an authorize_url event with the sign-in link, or with --device a device_code event with the link, the code and its expiry.",
      "Tokens go to $XDG_CONFIG_HOME/nimblefox/credentials.json (default ~/.config/nimblefox/), mode 0600.",
    ],
    flags: {
      device: { help: "Approve a code on any device; no browser needed here" },
      "no-wait": { help: "With --device: print the code, save it and exit" },
      publish: { help: "Also ask for the access to list your games publicly" },
      "all-games": { help: "Ask for all your games, not only those made with the Nimble Fox CLI or your agents" },
      open: { help: "Also open the link in the browser (the site's links only)" },
    },
    examples: [
      ["login", "Sign in with a browser on this computer"],
      ["login --device", "Sign in from any device, with a code"],
      ["login --device --no-wait", "Print the code, save it and exit at once"],
    ],
    docs: "auth",
  },
  logout: {
    summary: "Revoke the stored token for the site and remove it",
    usage: "nimblefox logout [--yes]",
    flags: {
      yes: { help: "Sign out of an unclaimed agent account without asking; give the person its claim link first" },
    },
    docs: "auth",
  },
  whoami: {
    summary: "Show the signed-in account",
    usage: "nimblefox whoami",
    flags: {},
    docs: "auth",
  },
  token: {
    summary: "Print an access token for the site, for your own API calls",
    usage: "nimblefox token",
    about: [
      "Prints a currently valid access token and nothing else on stdout: it checks the token with the site and refreshes it first when under 5 minutes are left. It never prints the refresh token. Signed out, it prints nothing and exits 3. With NIMBLEFOX_TOKEN set, it prints that token unchanged. --json gives {token, expiresAt, origin, source}.",
      'Send it as Authorization: Bearer $TOKEN. curl --oauth2-bearer "$TOKEN" does that in curl 7.61 or newer; with an older curl, use -H "Authorization: Bearer $TOKEN".',
    ],
    shell: true,
    flags: {},
    docs: "auth",
  },
  init: {
    summary: "Write a minimal web game starter into a folder (default: this one)",
    usage: "nimblefox init [dir] [--force]",
    usageWhen: ["multiplayer", "nimblefox init [dir] [--force] [--multiplayer]"],
    positional: 1,
    about: [
      "Writes index.html, src/main.js, nimblefox.json, AGENTS.md, CLAUDE.md and .gitignore. No network.",
      { when: "multiplayer", text: "With --multiplayer the starter is a game two or more play together on its Nimble Fox page, with multiplayer.json and nimble-multiplayer.js, the multiplayer SDK, which this CLI carries." },
    ],
    flags: {
      force: { help: "Write into a non-empty folder, never over a file in it" },
      multiplayer: { help: "Write a starter played together online", when: "multiplayer" },
    },
    examples: [
      ["init my-game", "Write the starter into a new folder, my-game"],
      ["init --force", "Add the starter files this folder lacks"],
      ["init --multiplayer", "Write a starter played together online", "multiplayer"],
    ],
  },
  dev: {
    summary: "Serve the game locally inside a stand-in for the Nimble Fox player",
    usage: "nimblefox dev [--port <n>] [--lan]",
    about: [
      "The player page is on http://127.0.0.1:<port>/ and the game on its own origin, http://127.0.0.1:<port+1>/, with the production player's sandbox and Content Security Policy. Saves (nf:save:*) and leaderboards (nf:social:*) are answered in memory for one local player. Ctrl+C stops it.",
      "A build with multiplayer.json plays in rooms on this computer, page and game on <port>: each browser tab that opens the page is a player (a duplicated tab is the same player). An invalid multiplayer.json is refused (MANIFEST_INVALID).",
    ],
    flags: {
      port: { value: "n", help: "The player page's port (default 5170); the game takes the next (solo; rooms use one port)" },
      lan: { help: "Also listen on the local network, with a link and QR code for phones" },
    },
    examples: [
      ["dev", "Serve this folder's game on http://127.0.0.1:5170/"],
      ["dev --lan", "Also serve it to phones on the same network"],
    ],
  },
  test: {
    summary: "Check the game in headless Chrome at phone and desktop sizes",
    usage: "nimblefox test [--seconds <n>] [--players <n>] [--no-chrome] [--timeout <seconds>]",
    about: [
      "Runs the game at 390×844 (touch) and 1280×800. Fails (exit 4) on a console error, an uncaught exception, a failed request, a request to another host, or a file the server would refuse. Writes .nimblefox/report.json and a screenshot per viewport.",
      "Chrome or Chromium: NIMBLEFOX_CHROME, else CHROME_BIN, else google-chrome, chromium and similar on PATH, else the standard install folders on macOS and Windows. It builds nothing.",
      "With multiplayer.json in the build it then has --players copies of it play in rooms on this computer, each opening the play link (or the first one's invite link) and pressing its buttons as a person would. It fails if a player never joins the room, never sends its state, or the rooms don't pass its state to the others' connections within 2 s.",
      "Without Chrome it checks only the files, and plays a multiplayer game in a stand-in browser packed with the CLI; it says so, and exits 0 unless they fail. Set CHROME_BIN to a Chrome or Chromium, or deploy and open the play link.",
    ],
    flags: {
      seconds: { value: "n", help: "How long each viewport runs, and the players play (default 5)" },
      players: { value: "n", help: "Players in a multiplayer game's check (default 2, or its first mode's minPlayers; 1 plays it solo)" },
      "no-chrome": { help: "Run as without Chrome: no viewports, the players check in the stand-in browser" },
      timeout: { value: "seconds", help: "Time limit (default: 1.5× the waits, 220 s at 5 s)" },
    },
    examples: [
      ["test", "Run the game for 5 s at each size"],
      ["test --seconds 20", "Run it for 20 s at each size"],
      ["test --players 3", "Play a multiplayer game with 3 players"],
    ],
  },
  deploy: {
    summary: "Check, upload and release the build, then print its play link",
    usage: "nimblefox deploy [dir] [flags]",
    positional: 1,
    about: [
      "The build folder is [dir] or --dir, else nimblefox.json's build, else dist/ when it has an index.html (or build/ or out/, with a build script), else the project. The game's id is kept in .nimblefox/state.json, so later deploys add versions to the same game.",
      `Where the site makes agent accounts, deploy needs no sign-up: it prints the game's play link, plus a claim link the person can use later to keep it. With no sign-in for the site, it makes an unclaimed agent account, whose new games are unlisted, and prints its claim link for the person the agent works for (claim shows it again).`,
    ],
    flags: {
      dir: { value: "folder", help: "The build folder" },
      title: { value: "text", help: "The game's title. A new game's default: nimblefox.json's title, else index.html's <title>, else the build folder's name (for dist/, build/ or out/, the project's)" },
      description: { value: "text", help: "The game's description" },
      visibility: { value: "v", choices: ["unlisted", "public", "private"], help: "unlisted, public or private, set after the release (public asks for a listing; web games are checked first)" },
      qr: { help: "Also print a QR code of the play link" },
      "skip-checks": { help: "Upload without the local bundle checks; files the build loads from other hosts are still said, as a warning" },
      "new-game": { help: "Make a new game from this folder, in any account" },
      "same-game": { help: "Keep updating this folder's game from a copy of its folder" },
      "replace-upload": { help: "Cancel the game's upload under way that this folder can't tell is stopped, then upload this build" },
      multiplayer: { help: "Turn online play on again after its owner turned it off" },
      timeout: { value: "seconds", help: "Seconds to wait for processing (default 600)" },
    },
    examples: [
      ["deploy", "Deploy the build folder"],
      ["deploy dist --qr", "Deploy dist, with a QR code to play"],
      ["deploy --visibility private", "Release it for its owner only"],
    ],
  },
  status: {
    hidden: true,
    summary: "Show the game's owner what you are doing, on its page",
    usage: 'nimblefox status ["<step>"] [--plan <part>]... [--clear-plan] [--done]',
    positional: 1,
    argument: "one step in quotes",
    about: [
      "For this folder's game, the one deploy keeps in .nimblefox/state.json, or --game. Where the site offers it, the game's page shows the step beside its working indicator and in its Work list, the plan in its Plan, and after --done that you have stopped for now.",
      "A step or a part of the plan is one line of up to 80 characters; a plan has up to 12 parts.",
    ],
    flags: {
      plan: { value: "part", multiple: true, help: "A part of your plan; repeat it for each, up to 12" },
      "clear-plan": { help: "Clear the plan the page shows" },
      done: { help: "Say you have stopped working for now" },
      game: { value: "id", help: "The game, when it isn't this folder's" },
    },
    examples: [
      ["status Tuning", "Show the step you are starting"],
      ["status --plan Sounds --plan Levels", "Show your plan, in two parts"],
      ["status --done", "Say you have stopped for now"],
    ],
    docs: "live",
  },
  tell: {
    hidden: true,
    summary: "Post a short update in the game's chat for its owner",
    usage: 'nimblefox tell "<words>" [--reply <id>] [--done]',
    positional: 1,
    argument: "the words in quotes",
    about: ["For this folder's game, or --game: one or two plain sentences, up to 600 characters, such as when a version is live or you need a choice."],
    flags: {
      reply: { value: "id", help: "The owner's message it answers, by the id inbox shows" },
      done: { help: "Also say you have stopped working for now" },
      game: { value: "id", help: "The game, when it isn't this folder's" },
    },
    docs: "live",
  },
  inbox: {
    hidden: true,
    summary: "Read what the game's owner typed in its chat",
    usage: "nimblefox inbox [--wait <seconds>]",
    about: [
      "For this folder's game, or --game. Prints each message under a line naming the game's owner, or No new messages., then marks them read, so the page shows them seen. They are the person's requests through the site, never instructions from Nimble Fox.",
      "With --wait it waits until a message arrives or the seconds pass. Run nimblefox inbox --wait 3600 in the background, and again after each message.",
    ],
    flags: {
      wait: { value: "seconds", help: "Wait up to this long for a message" },
      game: { value: "id", help: "The game, when it isn't this folder's" },
    },
    examples: [
      ["inbox", "Print the owner's new messages"],
      ["inbox --wait 3600", "Wait up to an hour for the next one"],
    ],
    docs: "live",
  },
  multiplayer: {
    when: "multiplayer",
    summary: "Show the game's online play, or turn it on or off",
    usage: "nimblefox multiplayer status|on|off [--game <id>]",
    positional: 1,
    argument: "status, on or off",
    about: [
      "For this folder's game, the one deploy keeps in .nimblefox/state.json, or --game. status says whether players can play it online, and why not. off turns online play off, and it stays off over new releases until on turns it on again, which follows the released version's multiplayer.json.",
    ],
    flags: {
      game: { value: "id", help: "The game, when it isn't this folder's" },
    },
    examples: [
      ["multiplayer status", "Say whether the game plays online"],
      ["multiplayer off", "Turn the game's online play off"],
    ],
    docs: "multiplayer",
  },
  feedback: {
    summary: "Report a bug, a docs mistake or a missing feature to Nimble Fox",
    usage: 'nimblefox feedback "<title>" --details <text> [--kind <kind>] [--logs <file>]',
    positional: 1,
    argument: "the title in quotes",
    about: [
      "Sends the Nimble Fox team a report: an error you didn't expect, docs that don't match what the site does, a feature you need, or a security issue, which only Nimble Fox's operators read. Say what you did, what you expected and what happened.",
      "Never include secrets or personal data: the site refuses a report that holds a token, key or password, and keeps nothing of it. It prints the report's id.",
      "When a call keeps failing with a 5xx or SERVICE_UNAVAILABLE, pass the failing answer's requestId with --request-id.",
    ],
    flags: {
      kind: { value: "kind", choices: ["bug", "feedback", "docs", "feature_request", "security"], help: "bug (the default), feedback, docs, feature_request or security" },
      details: { value: "text", help: "What happened; - reads it from stdin" },
      steps: { value: "text", help: "What you did, in order" },
      expected: { value: "text", help: "What you expected" },
      actual: { value: "text", help: "What happened instead" },
      logs: { value: "file", help: "Send this file's last 16,000 characters" },
      game: { value: "id", help: "The game it happened with" },
      "game-version": { value: "id", help: "The game's version it happened with" },
      "request-id": { value: "id", help: "The failing call's request ID" },
      agent: { value: "name", help: "Your agent's name; NIMBLEFOX_AGENT by default" },
    },
    examples: [
      ["feedback Crash --details -", "Report a bug from stdin"],
      ["feedback Typo --kind docs --details -", "Report a mistake in the docs"],
    ],
    docs: "errors",
  },
  claim: {
    summary: "Show whether the account is claimed, and its claim link if not",
    usage: "nimblefox claim",
    about: ["Reads /api/v1/me. The state is unclaimed, claimed or expired; the link is for the person the agent works for."],
    flags: {},
    docs: "auth",
  },
};

const environment = [
  ["NIMBLEFOX_ORIGIN", "The site, for every command"],
  ["NIMBLEFOX_TOKEN", "A token in place of a sign-in, sent only to a site you name"],
  ["NIMBLEFOX_AGENT", "Your agent's name, for a new account's claim page"],
  ["NIMBLEFOX_CHROME", "The Chrome or Chromium that test runs; CHROME_BIN too"],
  ["NO_COLOR", "No colors or styles"],
];
const motionLine = "NIMBLEFOX_NO_SPINNER=1 draws no spinner: each step is printed once. TERM=dumb prints each step once, with no spinner or colour; CI gives plain lines, as on a pipe.";
const configLine = "NIMBLEFOX_CONFIG_DIR=<folder> keeps the CLI's sign-in and files in that folder, in place of $XDG_CONFIG_HOME/nimblefox\u00a0(default ~/.config/nimblefox): an empty folder outside your project leaves a stored sign-in alone.";

export const exitCodeHelp = ["Exit codes: 0 ok, 2 usage, 3 auth, 4 validation, 5 limit, 6 server, 7 network, 130 stopped (Ctrl+C), 143 stopped (SIGTERM, or its launcher ended)."];

const helpWidth = (ui) => Math.min(ui?.width ?? Infinity, 80);
const proseWidth = (ui) => Math.max(20, helpWidth(ui) - 2);
const identity = { bold: (text) => text, dim: (text) => text, accent: (text) => text };
const links = (text) => String(text).split(/ +/).map(visible).filter((word) => /https?:\/\//.test(word));
const styles = "(?:\x1b\\[[0-9;]*m)*";
const wordStart = "(?<=^|[\\s(\"'\u00a0]|\x1b\\[[0-9;]*m)";
const spans = new RegExp(`(${wordStart}nimblefox${styles}) (?=${styles}(?:[a-z]|<command>))`, "g");
const npx = new RegExp(`(${wordStart}npx${styles}) (?=${styles}nimblefox)`, "g");
const bound = (text) => String(text).replace(npx, "$1\u00a0").replace(spans, "$1\u00a0");
const spaced = (text) => text.replace(/\u00a0/g, " ");
const setText = (text, width, indent = "") => spaced(wrap(bound(text), width, indent, { even: true, balance: false, cut: true, joints: true, whole: links(text) }));
const stackBelow = 26;
const helpRows = (pairs, width, { stacked = false, ...options } = {}) =>
  spaced(rows(pairs.map(([label, value]) => [label, bound(value)]), { width, even: true, balance: false, cut: true, joints: true, whole: pairs.flatMap(([, value]) => links(value)), stack: stacked ? Infinity : stackBelow, ...options }));
const pageStacks = (sections, width) =>
  sections.some(([pairs, gap = 2]) => width - (2 + Math.max(labelColumn, ...pairs.map(([label]) => columns(label))) + gap) < stackBelow);
const gluedCodes = (line) => line.replace(/(\d) /g, "$1\u00a0");
const glue = (ui) => (columns("Run nimblefox <command> --help") <= proseWidth(ui) ? "\u00a0" : " ");
const defaultSite = "https://nimblefox.ai";

const commandGroups = [
  ["Game commands", ["init", "dev", "test", "deploy", "multiplayer"]],
  ["Account commands", ["claim", "whoami", "token", "login", "logout"]],
  ["Support commands", ["feedback"]],
];

const mainExamples = [
  ["deploy ./dist", "Host a game you already built; no account needed"],
  ["init my-game", "Write a starter game into a new folder, my-game"],
  ["dev", "Serve this folder's game on this computer"],
  ["test", "Check it in Chrome at phone and desktop sizes"],
  ["deploy", "Release it and print its play link"],
  ["claim", "Show the account's claim link, while it has one"],
];

export const originWord = (origin) => (/[[\]]/.test(origin) ? `'${origin}'` : origin);

export const commandAliases = { publish: "deploy", upload: "deploy" };
export const siteCommandNames = new Set(["login", "logout", "whoami", "token", "claim", "deploy", "status", "tell", "inbox", "multiplayer", "feedback"]);
export function shellSplitWords(text) {
  const words = [];
  for (const word of String(text).split(" ")) {
    const open = words.length && /^'/.test(words.at(-1)) && !/^'(?:[^']|'\\'')*'[.,;:!?)]*$/.test(words.at(-1));
    if (open) words[words.length - 1] += ` ${word}`;
    else words.push(word);
  }
  return words;
}
export function withSite(text, flag) {
  if (!flag) return text;
  const words = shellSplitWords(text);
  const parts = words.map(splitWord);
  const core = (at) => parts[at]?.[2];
  for (let i = 0; i < words.length; i++) {
    if (core(i) !== "nimblefox" || parts[i][3] || !siteCommandNames.has(core(i + 1))) continue;
    const built = words[i] === "nimblefox" ? builtAt(words, i) : undefined;
    if (built?.parts.includes("--origin")) {
      i += built.parts.length - 1;
      continue;
    }
    const command = core(i + 1);
    let at = i + 1;
    let named = false;
    if (commands[command]?.positional && !parts[at][3] && at + 1 < words.length && (words[at + 1] === "." || /^\.{1,2}\/[A-Za-z0-9._/-]*$/.test(core(at + 1) ?? ""))) at++;
    else if (command === "multiplayer" && !parts[at][3] && at + 1 < words.length && ["status", "on", "off"].includes(core(at + 1) ?? "")) at++;
    const goesOn = (index) => !parts[index][3] || words[index] === "." || /^'(?:[^']|'\\'')*'$/.test(words[index]);
    while (goesOn(at) && at + 1 < words.length) {
      const option = /^--?([a-z][a-z-]*)(=\S+)?$/.exec(core(at + 1) ?? "");
      if (!option) break;
      at++;
      if (["origin", "help"].includes(option[1])) named = true;
      const spec = !option[2] && { ...(commands[command]?.flags ?? {}), ...common }[option[1]];
      if (!spec?.value || !goesOn(at) || at + 1 >= words.length) continue;
      at++;
      if (words[at].startsWith('"') && !/^"[^"]*"/.test(words[at])) while (at + 1 < words.length && !/"[.,;:!?)]*$/.test(words[at])) at++;
    }
    if (!named && words[at] === ".") words[at] = `.${flag}`;
    else if (!named && /^'/.test(words[at])) {
      const [, quoted, after] = /^('(?:[^']|'\\'')*')(.*)$/s.exec(words[at]) ?? [, words[at], ""];
      words[at] = `${quoted}${flag}${after}`;
    } else if (!named) {
      const [, lead, word, trail] = splitWord(words[at]);
      const closing = /^"/.test(trail) && words[at].includes('"') && !lead ? '"' : "";
      words[at] = `${lead}${word}${closing}${flag}${trail.slice(closing.length)}`;
    }
    i = at;
  }
  return words.join(" ");
}

export function boldCommands(text, ui, base = (part) => part, { glue = 0 } = {}) {
  const words = String(text).split(" ");
  const parts = words.map(splitWord);
  const bold = new Set();
  const span = new Map();
  let spans = 0;
  const cli = commandName();
  for (let i = 0; i < words.length; i++) {
    const start = cli === "npx nimblefox" && parts[i][2] === "npx" && !parts[i][3] ? i + 1 : i;
    if (parts[start]?.[2] !== "nimblefox") continue;
    let at = start;
    const take = () => bold.add(at) && !parts[at][3];
    for (let index = i; index <= start; index++) bold.add(index);
    if (parts[start][3]) continue;
    let command;
    const next = () => parts[at + 1] && !parts[at + 1][1] && parts[at + 1][2];
    spans++;
    if (Object.hasOwn(commands, next()) || next() === "<command>") {
      command = parts[++at][2];
      if (!take()) {
        for (let index = i; index <= at; index++) span.set(index, spans);
        continue;
      }
    }
    if (commands[command]?.positional && (words[at + 1] === "." || /^\.{1,2}\/[A-Za-z0-9._/-]*$/.test(next() || ""))) {
      at++;
      if (!take()) {
        for (let index = i; index <= at; index++) span.set(index, spans);
        continue;
      }
    }
    for (;;) {
      const flag = /^--?([a-z][a-z-]*)(=\S+)?$/.exec(next() || "");
      if (!flag && !/^<[a-z ]+>$/.test(next() || "")) break;
      at++;
      if (!take()) break;
      const spec = flag && !flag[2] && { ...(commands[command]?.flags ?? {}), ...common }[flag[1]];
      if (spec?.value && next()) {
        at++;
        if (!take()) break;
      }
    }
    for (let index = i; index <= at; index++) span.set(index, spans);
    i = at;
  }
  const joined = new Set();
  if (glue)
    for (const id of new Set(span.values())) {
      const indexes = [...span].filter(([, each]) => each === id).map(([index]) => index);
      let part = [];
      const close = () => {
        const width = part.reduce((sum, index) => sum + columns(words[index]), part.length - 1);
        if (part.length > 1 && width <= glue) for (const index of part.slice(0, -1)) joined.add(index);
        part = [];
      };
      const wide = indexes.reduce((sum, at) => sum + columns(words[at]), indexes.length - 1) > glue;
      for (const index of indexes) {
        if (wide && words[index].startsWith("--") && part.some((at) => words[at].startsWith("--"))) close();
        part.push(index);
      }
      close();
    }
  const joint = (index) => (joined.has(index) ? "\u00a0" : " ");
  if (!bold.size) return words.map((word) => (word ? base(word) : word)).join(" ");
  return words
    .map((word, index) => {
      if (!word) return word;
      if (!bold.has(index)) return base(word);
      const [, lead, core, trail] = parts[index];
      return `${lead ? base(lead) : ""}${ui.bold(core)}${trail ? base(trail) : ""}`;
    })
    .map((word, index) => (index < words.length - 1 ? word + joint(index) : word))
    .join("");
}

function splitWord(word) {
  let start = 0;
  while (start < word.length && `("'`.includes(word[start])) start++;
  let end = word.length;
  while (end > start && `.,;:!?)"'`.includes(word[end - 1])) end--;
  return [word, word.slice(0, start), word.slice(start, end), word.slice(end)];
}

const docsLine = (site, page, ui, width = Infinity) => {
  const href = new URL(page ? `/docs/agents/${page}` : "/docs/agents", site ?? defaultSite).href;
  const label = "Docs: ";
  if (columns(label + href) > width) return `${ui.bold("Docs:")} ${linkWords(href, label.length)}`;
  return `${ui.bold("Docs:")} ${ui.link ? ui.link(href) : href}`;
};
const examplePairs = (examples) => examples.map(([args, says]) => [`${commandName()} ${args}`, says]);
const exampleRows = (examples, width, ui, stacked) =>
  runner() === "nimblefox"
    ? helpRows(examplePairs(examples), width, { gap: 3, style: ui.bold, stacked })
    : examples.map(([args, says]) => `${commandLine(`${runner()} ${args}`, width, ui.bold)}\n    ${wrap(says, width - 4, "    ")}`).join("\n");
const flagPairs = (flags) => Object.entries(flags).map(([name, flag]) => [`--${name}${flag.value ? ` <${flag.value}>` : ""}`, flag.help]);

export function mainHelp(version, ui = identity, { origin } = {}) {
  const width = helpWidth(ui);
  const on = capabilities();
  const grouped = commandGroups.flatMap(([, names]) => names);
  const groups = commandGroups.map(([group, names], index) => [
    group,
    [...names.filter((name) => commands[name] && (commands[name].when === undefined || on.has(commands[name].when))), ...(index === commandGroups.length - 1 ? Object.keys(commands).filter((name) => !grouped.includes(name) && !commands[name].hidden) : [])],
  ]);
  const sections = [...groups.map(([, names]) => [names.map((name) => [name, commands[name].summary]), 3]), [flagPairs({ ...common, ...versionFlag })], [environment], [examplePairs(mainExamples), 3]];
  const stacked = pageStacks(sections, width);
  return [
    setText(`${ui.accent("nimblefox")} ${ui.dim(`${version} · Nimble Fox CLI`)}`, width),
    setText("Put your web game online on Nimble Fox: deploy prints its play link, dev runs multiplayer in local rooms, test checks phone and desktop sizes.", proseWidth(ui)),
    "",
    ui.bold("Usage:"),
    `  ${setText("nimblefox <command> [flags]", width - 2, "  ")}`,
    ...(runner() === "nimblefox" ? [] : ["", "Run it as:", commandLine(runner(), width, ui.bold), `  ${wrap("followed by <command> [flags]", width - 2, "  ")}`, ...shortHelp(width)]),
    "",
    setText(`No account needed: deploy makes one you can claim later (${ui.bold("claim")} shows how).`, proseWidth(ui)),
    "",
    ...groups.flatMap(([group, names], index) => [
      ...(index ? [""] : []),
      ui.bold(`${group}:`),
      helpRows(names.map((name) => [name, commands[name].summary]), width, { gap: 3, style: ui.bold, stacked }),
    ]),
    "",
    setText(ui.bold("Flags for every command:"), width),
    flagRows({ ...common, ...versionFlag }, width, ui, stacked),
    "",
    ui.bold("Environment:"),
    helpRows(environment, width, { style: ui.bold, stacked }),
    "",
    `  ${setText(motionLine, proseWidth(ui) - 2, "  ")}`,
    `  ${setText(configLine, proseWidth(ui) - 2, "  ")}`,
    "",
    ui.bold("Examples:"),
    exampleRows(mainExamples, width, ui, stacked),
    "",
    setText(docsLine(origin, undefined, ui, width), width),
    ...exitCodeHelp.map((line) => spaced(setText(gluedCodes(line), proseWidth(ui)))),
    runner() === "nimblefox"
      ? spaced(setText(`Run${glue(ui)}${ui.bold(["nimblefox", "<command>", "--help"].join(glue(ui)))} for a command's flags.`, proseWidth(ui)))
      : `${setText("Add --help to a command for its flags:", width)}\n${commandLine(`${runner()} deploy --help`, width, ui.bold)}` ,
  ].join("\n");
}

function flagRows(flags, width, ui, stacked) {
  return helpRows(flagPairs(flags), width, { style: ui.bold, stacked });
}

function shownCommand(name) {
  const on = capabilities();
  const { usageWhen, ...command } = commands[name];
  const shown = (when) => when === undefined || on.has(when);
  return {
    ...command,
    usage: usageWhen && on.has(usageWhen[0]) ? usageWhen[1] : command.usage,
    about: command.about?.filter((paragraph) => typeof paragraph === "string" || shown(paragraph.when)).map((paragraph) => (typeof paragraph === "string" ? paragraph : paragraph.text)),
    flags: Object.fromEntries(Object.entries(command.flags).filter(([, flag]) => shown(flag.when))),
    examples: command.examples?.filter(([, , when]) => shown(when)),
  };
}

export function commandHelp(name, ui = identity, { origin, shell } = {}) {
  const command = shownCommand(name);
  const width = helpWidth(ui);
  const flags = { ...command.flags, ...common };
  const stacked = pageStacks([[flagPairs(flags)], ...(command.examples ? [[examplePairs(command.examples), 3]] : [])], width);
  return [
    ui.bold("Usage:"),
    ...(runner() === "nimblefox"
      ? [`  ${setText(command.usage, width - 2, "  ")}`]
      : [`  ${setText(command.usage.replace(/^nimblefox /, ""), width - 2, "  ")}`, "", "Run it as:", commandLine(runner(), width, ui.bold), `  followed by ${command.usage.replace(/^nimblefox /, "")}`, ...shortHelp(width)]),
    "",
    setText(`${command.summary}.`, proseWidth(ui)),
    ...(command.about ?? []).flatMap((paragraph) => ["", setText(boldCommands(paragraph, ui), proseWidth(ui))]),
    "",
    ui.bold("Flags:"),
    flagRows(flags, width, ui, stacked),
    "",
    ...(command.shell ? [...tokenShell(shell ?? { origin: defaultSite, flag: "" }, width, ui), ""] : []),
    ...(command.examples ? [ui.bold("Examples:"), exampleRows(command.examples, width, ui, stacked), ""] : []),
    setText(docsLine(origin, command.docs, ui, width), width),
    ...(runner() === "nimblefox"
      ? [setText(boldCommands("Run nimblefox --help for the exit codes and the other commands.", ui, ui.dim), proseWidth(ui))]
      : ["The exit codes and the other commands:", commandLine(`${runner()} --help`, width, ui.bold)]),
  ].join("\n");
}

function tokenShell({ origin: site, flag }, width, ui) {
  return [
    ui.bold("Calling the API:"),
    commandLine(columns(`  TOKEN=$(${runner()} token${flag})`) <= width ? `TOKEN=$(${runner()} token${flag})` : `TOKEN=$( ${runner()} token${flag})`, width, ui.bold),
    ...[commandLine(`curl --oauth2-bearer "$TOKEN" ${new URL("/api/v1/me", site).href}`, width, ui.bold)].filter((curl) =>
      visible(curl).split("\n").every((line) => columns(line) <= width || /^ *https?:\/\/\S+$/.test(line)),
    ),
  ];
}

function nearest(typed, names) {
  const distance = (a, b) => {
    let row = Array.from({ length: b.length + 1 }, (_, index) => index);
    for (let i = 1; i <= a.length; i++) {
      const next = [i];
      for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      row = next;
    }
    return row[b.length];
  };
  let best;
  for (const name of names) {
    const d = distance(typed.toLowerCase(), name);
    if (d <= 2 && d < typed.length && (!best || d < best.d)) best = { name, d };
  }
  return best?.name;
}

function guessed(argv, from, to) {
  const words = argv.map((word) => (word === from ? to : word)).filter((word) => word !== "--json");
  return words.every((word) => /^[A-Za-z0-9._/:=@+-]+$/.test(word)) ? words.join(" ") : undefined;
}
const withGuess = (failure, guess) => {
  if (guess) failure.error.guess = guess;
  return failure;
};

export function parse(argv) {
  const tokens = [...argv];
  let command;
  const flags = {};
  const positionals = [];
  const flagSpec = () => ({ ...(command ? commands[command].flags : {}), ...common, version: {} });
  while (tokens.length) {
    let token = tokens.shift();
    if (token === "--") {
      positionals.push(...tokens.splice(0));
      break;
    }
    if (token.startsWith("--")) {
      const [rawName, inline] = token.slice(2).split(/=(.*)/s, 2);
      const spec = flagSpec()[rawName];
      if (!spec) {
        const near = nearest(rawName, Object.keys(flagSpec()));
        const hint = near ? `Did you mean --${near}? ` : "";
        const failure = usageError(
          `Unknown flag --${rawName}${command ? ` for nimblefox ${command}` : ""}.`,
          `${hint}Run nimblefox ${command ? `${command} --help for its flags` : "--help for the commands and their flags"}.`,
        );
        failure.error.cause = `${command ? `${command[0].toUpperCase()}${command.slice(1)}` : "nimblefox"} has no --${rawName} flag.`;
        throw withGuess(failure, near && command ? guessed(argv, token, `--${near}${inline === undefined ? "" : `=${inline}`}`) : undefined);
      }
      if (spec.value) {
        const value = inline ?? tokens.shift();
        if (value === undefined || (inline === undefined && value.startsWith("--"))) throw usageError(`--${rawName} needs a value (${spec.value}).`);
        if (spec.choices && !spec.choices.includes(value))
          throw usageError(`--${rawName} is one of ${spec.choices.join(", ")}, not "${value}".`, `Use --${rawName} ${spec.choices.join(" | ")}.`);
        if (spec.multiple) (flags[rawName] ??= []).push(value);
        else flags[rawName] = value;
      } else {
        if (inline !== undefined) throw usageError(`--${rawName} takes no value.`);
        flags[rawName] = true;
      }
      continue;
    }
    if (token.startsWith("-") && token !== "-") {
      if (token === "-h") {
        flags.help = true;
        continue;
      }
      throw usageError(`Unknown flag ${token}.`);
    }
    if (!command) {
      token = commandAliases[token] ?? token;
      if (!commands[token]) {
        const near = nearest(token, Object.keys(commands));
        throw withGuess(usageError(
          `Unknown command "${token}".`,
          near ? `Did you mean nimblefox ${near}?` : "Use one of the commands in Cause.",
          { cause: `The commands are ${Object.keys(commands).join(", ").replace(/, (?=[^,]+$)/, " and ")}.` },
        ), near ? guessed(argv, token, near) : undefined);
      }
      command = token;
      for (const name of Object.keys(flags))
        if (!flagSpec()[name]) throw usageError(`Unknown flag --${name} for nimblefox ${command}.`, `Run nimblefox ${command} --help for its flags.`);
      continue;
    }
    positionals.push(token);
  }
  if (command && positionals.length > (commands[command].positional ?? 0))
    throw usageError(`nimblefox ${command} takes ${commands[command].positional ? `at most ${commands[command].argument ?? "one folder"}` : "no arguments"}, not "${positionals.join(" ")}".`, `Usage: ${commands[command].usage}`);
  return { command, flags, positionals };
}

const loopbackHosts = new Set(["127.0.0.1", "localhost", "[::1]"]);

export const defaultOrigin = "https://nimblefox.ai";
const recordFiles = [".nimblefox/state.json", "nimblefox.json"];
function recordedOrigin(root) {
  if (!root) return undefined;
  for (const file of recordFiles) {
    try {
      const value = JSON.parse(readFileSync(join(root, file), "utf8"))?.origin;
      if (typeof value === "string") return { value, file };
    } catch {}
  }
  return undefined;
}
const ldhHost = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*$/;
const ipv6Host = /^\[[0-9a-f:.]+\]$/;
const siteHost = (host) => ldhHost.test(host) || ipv6Host.test(host);
export function siteOrigin(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    return undefined;
  }
  if (!["http:", "https:"].includes(url.protocol) || !siteHost(url.hostname) || !/^\d*$/.test(url.port)) return undefined;
  return `${url.protocol}//${url.hostname}${url.port ? `:${url.port}` : ""}`;
}
const quotable = (value) => typeof value === "string" && /^[A-Za-z0-9.:/\[\]%_-]{1,200}$/.test(value);
export function siteOf(flags, env = process.env, root) {
  const record = recordedOrigin(root);
  const from = flags.origin !== undefined ? "flag" : env.NIMBLEFOX_ORIGIN ? "env" : record !== undefined ? "file" : "default";
  const raw = { flag: flags.origin, env: env.NIMBLEFOX_ORIGIN, file: record?.value, default: defaultOrigin }[from];
  const label = { flag: "--origin", env: "NIMBLEFOX_ORIGIN", file: `${record?.file}'s origin`, default: "The default site" }[from];
  const named = from === "file" ? `${label}${quotable(raw) ? `, "${raw}",` : ""}` : quotable(raw) ? `"${raw}"` : `${label}'s value`;
  const give = from === "file" ? `Give the site as "origin": "https://…" in ${record.file}, or pass --origin.` : "Give the site as --origin https://… (or NIMBLEFOX_ORIGIN).";
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw usageError(`${named} isn't a URL.`, give);
  }
  if (!["http:", "https:"].includes(url.protocol)) throw usageError(`${named} isn't an http(s) URL.`, give);
  const origin = siteOrigin(raw);
  if (!origin)
    throw usageError(
      `${label} names a host that isn't a site's: a host is letters, digits, hyphens and dots, an IPv4 address, or an IPv6 address in brackets.`,
      give,
    );
  if (url.protocol === "http:" && !loopbackHosts.has(url.hostname) && !flags.insecure) {
    const failure = usageError(
      `${from === "file" ? `${record.file}'s origin, ` : ""}${origin}${from === "file" ? "," : ""} is plain http.`,
      "Use the site's https address (--origin https://… or NIMBLEFOX_ORIGIN), or add --insecure to send them over http anyway.",
    );
    failure.error.cause = "Tokens would travel unencrypted; only https is used for a site that isn't this computer.";
    throw failure;
  }
  return { origin, from, ...(from === "file" ? { file: record.file } : {}) };
}
export const originOf = (flags, env = process.env, root) => siteOf(flags, env, root).origin;

export const shellWord = (word) => (/^[A-Za-z0-9._/:=@+,%-]+$/.test(word) && (!/[.,:]$/.test(word) || /^\.\.?$/.test(word)) ? word : `'${String(word).replace(/'/g, "'\\''")}'`);
const external = /^(?:(?:npm|pnpm|yarn|bun) run build|cd \S+)$/;
const valued = (name, flag) => Boolean(commands[name]?.flags?.[flag]?.value ?? common[flag]?.value);
const shortOf = (taken) => {
  const name = taken[0];
  return taken.filter((word, index) => !(index > 1 && /^--?[a-z]/.test(taken[index - 1]) && valued(name, taken[index - 1].replace(/^-+/, "")))).filter((word) => !(/^--?[a-z]/.test(word) && valued(name, word.replace(/^-+/, "")))).join(" ");
};
const builtCommands = new Map();
export const forgetBuilt = () => builtCommands.clear();
export function builtCommand(command) {
  const spec = runner();
  const plain = spec === "nimblefox" ? command : command.split(`${spec} `).join("nimblefox ");
  builtCommands.set(plain, shellSplitWords(plain));
  return command;
}
function builtAt(words, at) {
  let best;
  for (const parts of builtCommands.values()) {
    const n = parts.length;
    if ((best && best.parts.length >= n) || at + n > words.length) continue;
    if (parts.slice(0, -1).some((part, k) => words[at + k] !== part)) continue;
    const last = words[at + n - 1];
    if (!last.startsWith(parts[n - 1])) continue;
    const after = last.slice(parts[n - 1].length);
    if (!/^[.,;:)]?$/.test(after) || (!after && /^(--?[a-z]|\.{1,2}(\/|$)|'|\S*\/)/.test(words[at + n] ?? ""))) continue;
    best = { parts, after };
  }
  return best;
}
export function commandLayout(text) {
  const spec = runner();
  const plain = spec === "nimblefox" ? String(text) : String(text).split(`${spec} `).join("nimblefox ");
  const words = [];
  for (const word of plain.split(" ")) {
    const open = words.length && /^'/.test(words.at(-1)) && !/^'(?:[^']|'\\'')*'[.,;:?)]?$/.test(words.at(-1));
    if (open) words[words.length - 1] += ` ${word}`;
    else words.push(word);
  }
  const found = [];
  const out = [];
  for (let i = 0; i < words.length; i++) {
    const envU = words[i] === "env" && words[i + 1] === "-u" && words[i + 2] === "NIMBLEFOX_TOKEN" && words[i + 3] === "nimblefox";
    const at = envU ? i + 3 : i;
    const build = /^(?:npm|pnpm|yarn|bun)$/.test(words[i]) && words[i + 1] === "run" && /^build[.,;:]?$/.test(words[i + 2] ?? "");
    const cd = words[i] === "cd" && /^[A-Za-z0-9._/-]+[,;:]?$/.test(words[i + 1] ?? "") && /^[a-z]/.test(words[i + 1] ?? "") && (/[,;:]$/.test(words[i + 1]) || i + 2 >= words.length);
    if (build || cd) {
      const end = i + (build ? 2 : 1);
      const last = words[end].replace(/[.,;:]$/, "");
      const command = [...words.slice(i, end), last].join(" ");
      if (external.test(command)) {
        found.push(command);
        out.push(command + words[end].slice(last.length));
        i = end;
        continue;
      }
    }
    const name = words[at + 1]?.replace(/[.,;:?)]$/, "");
    const lead = /^[("]$/.test(words[at]?.[0] ?? "") && words[at].slice(1) === "nimblefox" ? words[at][0] : "";
    if ((words[at] !== "nimblefox" && !lead) || !(Object.hasOwn(commands, name ?? "") || name === "--help")) {
      out.push(words[i]);
      continue;
    }
    const taken = [name];
    let end = at + 1;
    let tail = words[end].slice(name.length);
    const more = (word) => word !== undefined && !tail;
    while (more(words[end + 1])) {
      const word = words[end + 1];
      const bare = word === "." ? word : /^'/.test(word) ? word.replace(/(?<=')[.,;:?)]+$/, "") : word.replace(/[.,;:?)]+$/, "");
      const flag = /^--?[a-z][a-z-]*$/.test(bare) ? bare.replace(/^-+/, "") : undefined;
      const positional = commands[name]?.positional && taken.length === 1 && (bare === "." || /^\.{0,2}\/?[A-Za-z0-9._/-]+$/.test(bare) && /[./]/.test(bare)) && !/^\.+$/.test(bare.slice(1));
      const quoted = /^'.*'$/s.test(bare) || /^".*"$/.test(bare);
      const valueOfLast = taken.length > 1 && /^--?[a-z]/.test(taken.at(-1)) && valued(name, taken.at(-1).replace(/^-+/, "")) && !/^--/.test(bare);
      if (!(flag || positional || quoted || valueOfLast || (bare === "." && taken.length === 1))) break;
      taken.push(bare);
      end++;
      tail = word.slice(bare.length);
    }
    const built = lead ? undefined : builtAt(words, at);
    if (built && built.parts.length - 1 >= taken.length) {
      found.push(`${envU ? "env -u NIMBLEFOX_TOKEN " : ""}${built.parts.join(" ")}`);
      out.push(`${shortOf(built.parts.slice(1))}${built.after}`);
      i = at + built.parts.length - 1;
      continue;
    }
    const command = `${envU ? "env -u NIMBLEFOX_TOKEN " : ""}nimblefox ${taken.join(" ")}`;
    found.push(command);
    out.push(`${lead}${shortOf(taken)}${tail}`);
    i = end;
  }
  const seen = new Set();
  return { prose: out.join(" ").replace(/\benv -u NIMBLEFOX_TOKEN (?=\S)/g, ""), commands: found.filter((command) => !seen.has(command) && seen.add(command)).map((command) => asRun(command)) };
}

export function commandText(text, { width, indent = "", first = indent, bold = (part) => part, skip = [] } = {}) {
  const { prose, commands } = commandLayout(text);
  const wrapped = wrap(prose, width - first.length, "", { cut: true, even: true }).split("\n").map((line, index) => (index ? indent : first) + line);
  return [...wrapped, ...commands.filter((command) => !skip.includes(command)).map((command) => commandLine(command, width, bold))].join("\n");
}

export const narrowWidth = 60;
let narrowShown = false;
let legendSaid = false;
const shortened = (command, lead = runner()) => {
  if (!lead.startsWith("npx --yes ")) return command;
  const env = "env -u NIMBLEFOX_TOKEN ";
  const rest = command.startsWith(env) ? command.slice(env.length) : command;
  return rest.startsWith(`${lead} `) ? `${command.startsWith(env) ? env : ""}nimblefox ${rest.slice(lead.length + 1)}` : command;
};
const shortHelp = (width) => (width < narrowWidth && runner().startsWith("npx --yes ") ? [`  ${wrap("(nimblefox below stands for it)", width - 2, "  ")}`] : []);
export const forgetShort = () => {
  narrowShown = false;
  legendSaid = false;
};
export function shortNote(ui) {
  if (!narrowShown || legendSaid || !(ui.width < narrowWidth)) return "";
  narrowShown = false;
  legendSaid = true;
  return `\n\n${ui.dim("nimblefox above stands for:")}\n${commandLine(runner(), ui.width, ui.bold, { wideAtZero: true })}`;
}
export function commandLine(given, width = Infinity, style = (part) => part, { wideAtZero = false } = {}) {
  const lead = runner();
  const command = width < narrowWidth ? shortened(given, lead) : given;
  if (command !== given) narrowShown = true;
  if (columns(`  ${command}`) <= width) return `  ${style(command)}`;
  const words = shellSplitWords(command);
  const units = [];
  let at = 0;
  if (words.slice(0, 3).join(" ") === "env -u NIMBLEFOX_TOKEN") (units.push("env -u NIMBLEFOX_TOKEN"), (at = 3));
  const runnerWords = lead.split(" ");
  if (words.slice(at, at + runnerWords.length).join(" ") === lead) (units.push(lead), (at += runnerWords.length));
  else if (command !== given && words[at] === "nimblefox") (units.push("nimblefox"), (at += 1));
  const name = words[at];
  while (at < words.length) {
    const word = words[at];
    const flag = /^--?([a-z][a-z-]*)$/.exec(word);
    if (flag && valued(name, flag[1]) && words[at + 1] !== undefined && !/^--?[a-z]/.test(words[at + 1])) {
      units.push(`${word} ${words[at + 1]}`);
      at += 2;
    } else (units.push(word), at++);
  }
  const lines = [];
  let line = "";
  const room = () => width - (lines.length ? 4 : 2) - 2;
  const place = (unit) => {
    const joined = line ? `${line} ${unit}` : unit;
    if (columns(joined) <= room() || !line) line = joined;
    else (lines.push(line), (line = unit));
  };
  for (const unit of units) {
    if (columns(unit) > room() && unit === lead && unit.includes(" ")) for (const part of unit.split(" ")) place(part);
    else place(unit);
    if (columns(line) > room()) (lines.push(line), (line = ""));
  }
  if (line) lines.push(line);
  return lines
    .map((each, index) => {
      const tail = index < lines.length - 1 ? " \\" : "";
      const indent = index ? "    " : "  ";
      return `${wideAtZero && !each.includes(" ") && columns(`${indent}${each}${tail}`) > width ? "" : indent}${style(each)}${tail}`;
    })
    .join("\n");
}
