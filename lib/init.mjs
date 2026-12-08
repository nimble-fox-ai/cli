import { existsSync } from "node:fs";
import { mkdir, readdir, writeFile } from "node:fs/promises";
import { basename, dirname, join, relative, resolve } from "node:path";
import { capabilities, commandName, runner } from "./capabilities.mjs";
import { agentsSection, exampleIndex, exampleJson, exampleMain, manifestFile, packagedSdk, sdkName } from "./multiplayer.mjs";
import { usageError } from "./errors.mjs";
import { commandLine, defaultOrigin, shellWord } from "./args.mjs";
import { headWrap, printable, siteName, wrap } from "./style.mjs";

const deployLine = (cli, origin) =>
  origin
    ? `- \`${cli} deploy\`: uploads the build to ${origin}, the site \`nimblefox.json\`'s \`origin\` names (\`--origin\` or \`NIMBLEFOX_ORIGIN\` picks another), waits for it, releases it and prints the play URL.`
    : `- \`${cli} deploy\`: uploads the build, waits for it, releases it and prints the play URL.`;
const agentsFor = (cli, published, origin) => `# Nimble Fox project

This folder is a web game that runs on Nimble Fox, which hosts HTML5 games for phones and the web.

## Commands
${published ? "" : cli.startsWith("npx ") ? `- \`${cli}\` runs the Nimble Fox CLI from the site that serves it (it is also on npm as \`nimblefox\`); each command below starts with it.\n` : "- `nimblefox` is the Nimble Fox CLI; `npx nimblefox` runs it from npm. Where it isn't on PATH, run it the way `nimblefox init` was run: `node`, then the path to the CLI's `bin/nimblefox.mjs`.\n"}- \`${cli} dev\`: runs the game locally inside a stand-in for the Nimble Fox player.
- \`${cli} test\`: loads the game in headless Chrome at phone and desktop sizes and checks the files. Run it before every deploy.
${deployLine(cli, origin)}
- Add \`--json\` to any command for one JSON object on stdout.
- \`${cli} dev\` runs until it is stopped. Stop it, or any command, with SIGTERM to the process you started, or run it under \`timeout\`; in a terminal, Ctrl+C. A SIGINT sent only to that process may be ignored where \`sh\` is dash.
- Set \`NIMBLEFOX_AGENT\` to your own name (for example \`Codex\`) when you run \`${cli} deploy\`, so a new account's claim page shows the person that name, as self-reported by the agent.
- A new game's title is \`nimblefox.json\`'s \`title\`, else \`index.html\`'s \`<title>\`, else the build folder's name; \`${cli} deploy --title <text> --description <text>\` sets them on any deploy.

## Rules the server enforces
- The build is the folder with \`index.html\` at its root (\`dist/\` when it has one, else this folder).
- At most 2,048 files and 128 MiB in all; 32 MiB a file. Until a person claims the account a first deploy makes, it takes 50 MB a version and 150 MB in all, old versions included.
- Games load nothing from other hosts: the player's Content Security Policy blocks outside hosts, so every script, font and asset ships in the build.
- Paths are relative to the page (\`assets/x.js\`), never from the site's root: the player serves the game from its own folder and refuses anything outside it. With Vite, set \`base: './'\`.
- Images are PNG, JPEG, WebP or SVG (an SVG plays as a picture, never as a page): a GIF or ICO is refused, so convert one to PNG or WebP, or remove it and the line that loads it.
- Files git ignores, dot files and \`node_modules/\` are never uploaded.

## When something fails
Every error has a \`code\`, a \`message\` and a \`fix\`, and the exit code tells the kind (see \`${cli} --help\`).
`;

const escaped = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const indexFor = (title) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${escaped(title)}</title>
<style>
  html, body { margin: 0; height: 100%; overflow: hidden; background: #10131a; }
  canvas { display: block; width: 100%; height: 100%; touch-action: none; }
</style>
</head>
<body>
<canvas id="screen"></canvas>
<script type="module" src="src/main.js"></script>
</body>
</html>
`;

const mainJs = `// The game's code. index.html loads this file as a module; add more files
// beside it and import them with relative paths ("./other.js").
const canvas = document.getElementById("screen");
const context = canvas.getContext("2d");
const pointer = { x: 0, y: 0, down: false };
const dots = [];

function resize() {
  const scale = window.devicePixelRatio || 1;
  canvas.width = Math.round(canvas.clientWidth * scale);
  canvas.height = Math.round(canvas.clientHeight * scale);
  context.setTransform(scale, 0, 0, scale, 0, 0);
  if (!pointer.x && !pointer.y) {
    pointer.x = canvas.clientWidth / 2;
    pointer.y = canvas.clientHeight / 2;
  }
}

function move(event) {
  pointer.x = event.clientX;
  pointer.y = event.clientY;
}
canvas.addEventListener("pointermove", move);
canvas.addEventListener("pointerdown", (event) => {
  move(event);
  pointer.down = true;
  dots.push({ x: pointer.x, y: pointer.y, age: 0 });
});
window.addEventListener("pointerup", () => (pointer.down = false));
window.addEventListener("resize", resize);

let last = performance.now();
function frame(now) {
  const seconds = Math.min((now - last) / 1000, 0.1);
  last = now;
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  context.fillStyle = "#10131a";
  context.fillRect(0, 0, width, height);

  for (const dot of dots) dot.age += seconds;
  while (dots.length && dots[0].age > 1.5) dots.shift();
  for (const dot of dots) {
    context.strokeStyle = \`rgba(255, 159, 67, \${1 - dot.age / 1.5})\`;
    context.lineWidth = 3;
    context.beginPath();
    context.arc(dot.x, dot.y, 12 + dot.age * 80, 0, Math.PI * 2);
    context.stroke();
  }

  context.fillStyle = pointer.down ? "#ffd29d" : "#ff9f43";
  context.beginPath();
  context.arc(pointer.x, pointer.y, 18, 0, Math.PI * 2);
  context.fill();

  context.fillStyle = "#c9d1e0";
  context.font = "16px system-ui, sans-serif";
  context.textAlign = "center";
  context.fillText("Edit src/main.js to make your game", width / 2, height - 32);
  requestAnimationFrame(frame);
}

resize();
requestAnimationFrame(frame);
`;

const fromNpm = (cli) => /^npx (?:--yes )?nimblefox(?:@[\w.^~-]+)?$/.test(cli);
export const agentsMarkdown = (on = capabilities(), origin, cli = commandName(on)) => agentsFor(cli, on.has("cli-published") || fromNpm(cli), origin);

const manifestFor = (origin) => JSON.stringify({ format: 1, runtime: "html5", orientation: "both", ...(origin ? { origin } : {}) }, null, 2) + "\n";

const titleOf = (name) => name.split(/[-_. ]+/).filter(Boolean).map((word) => word[0].toUpperCase() + word.slice(1)).join(" ").slice(0, 80) || "New game";
const indexHtml = indexFor("New game");

export const starterFiles = {
  "index.html": indexHtml,
  "src/main.js": mainJs,
  "nimblefox.json": manifestFor(),
  "AGENTS.md": agentsMarkdown(),
  "CLAUDE.md": "@AGENTS.md\n",
  ".gitignore": "node_modules/\n.nimblefox/*\n!.nimblefox/state.json\n",
};

export async function init({ flags, positionals, origin, out }) {
  const recorded = origin && origin !== defaultOrigin ? origin : undefined;
  const cli = runner();
  const dir = resolve(positionals[0] ?? ".");
  const multiplayer = flags.multiplayer === true;
  const sdk = multiplayer ? packagedSdk() : undefined;
  if (multiplayer && !sdk)
    throw Object.assign(
      usageError("This site's CLI has no multiplayer SDK yet.", `Leave out --multiplayer for the single-player starter. A multiplayer game needs ${sdkName}, which the multiplayer page of a site's docs links where the site serves it.`, { cause: `The package this CLI came from carries no ${sdkName}, and init uses no network.` }),
      { shown: { noSdk: true } },
    );
  const title = titleOf(basename(dir));
  const files = {
    ...starterFiles,
    "index.html": multiplayer ? exampleIndex(escaped(title)) : indexFor(title),
    ...(multiplayer ? { "src/main.js": exampleMain, [manifestFile]: exampleJson, [sdkName]: sdk.bytes, ...sdk.extras } : {}),
    "AGENTS.md": agentsMarkdown(capabilities(), recorded, cli) + (multiplayer ? agentsSection(cli, sdk.version, Object.keys(sdk.extras).length > 0) : ""),
    ...(recorded ? { "nimblefox.json": manifestFor(recorded) } : {}),
  };
  let entries = [];
  try {
    entries = await readdir(dir);
  } catch (error) {
    if (error.code === "ENOTDIR") throw usageError(`${dir} is a file, not a folder.`, "Give a folder for the new project.");
    if (error.code !== "ENOENT") throw error;
  }
  const typed = positionals[0] === undefined ? undefined : String(positionals[0]).replace(/(.)\/+$/, "$1");
  const given = typed === undefined || resolve(typed) === resolve(".") ? relative(process.cwd(), dir) || "." : typed;
  let free = "my-game";
  for (let n = 2; existsSync(free); n++) free = `my-game-${n}`;
  const present = multiplayer ? Object.keys(files).filter((path) => existsSync(join(dir, path))) : [];
  if (present.length)
    throw Object.assign(
      usageError(
        `${given === "." ? "This folder" : printable(given)} already has ${present.length === 1 ? present[0] : `${present.slice(0, -1).join(", ")} and ${present.at(-1)}`}, so init wrote nothing.`,
        "Write the multiplayer starter into a new folder, or add multiplayer to this game by hand as the multiplayer page of the site's docs shows.",
        { cause: "Init never writes over a game's files, and a game with only some of the multiplayer starter's files wouldn't play together." },
      ),
      { shown: { starterFolder: free } },
    );
  if (entries.length && !flags.force) {
    const flag = multiplayer ? " --multiplayer" : "";
    const force = given === "." ? `nimblefox init${flag} --force` : out?.unprintable ? "the same command with --force" : `nimblefox init ${shellWord(given)}${flag} --force`;
    throw Object.assign(usageError(given === "." ? "This folder isn't empty." : `${given} isn't empty.`, `Run ${force} to write only the missing files, or nimblefox init ${given === "." ? "./" : ""}${free}${flag} for a new folder.`, { cause: "Init writes a starter's files, and never over files already here." }), { shown: { busyFolder: free } });
  }
  const written = [];
  for (const [path, content] of Object.entries(files)) {
    const target = join(dir, path);
    if (existsSync(target)) continue;
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, content, { flag: "wx" });
    written.push(path);
  }
  const shown = given;
  const ui = out.ui;
  const steps = [
    ["dev", "run it locally"],
    ["test", "check it in headless Chrome"],
    ["deploy", `${recorded ? `upload and release it on ${siteName(recorded)}` : "upload and release it"}${multiplayer ? ", with online play on" : ""}`],
  ];
  const inFolder = shown === "." ? "" : `in ${shellWord(shown)} (cd there first): `;
  return {
    json: { dir, files: written, ...(out?.unprintable ? {} : { next: steps.map(([command, why]) => ({ command: `${cli} ${command}`, why: `${inFolder}${why}` })) }) },
    human: [
      ...(written.length
        ? [headWrap(`${ui.ok} Wrote ${written.length} starter ${written.length === 1 ? "file" : "files"} in ${ui.bold(printable(shown))}`, ui.width) , ui.dim(`  ${wrap(written.join(", "), ui.width - 2, "  ")}`)]
        : [`Nothing to write: ${ui.bold(printable(shown))} has every starter file.`]),
      "",
      ui.bold("Next:"),
      ...(shown !== "." && out?.unprintable ? [wrap("Rename the new folder, cd into it, then run dev, test and deploy.", ui.width - 2, "", { even: true }).split("\n").map((line) => `  ${line}`).join("\n")] : []),
      ...(shown === "." || out?.unprintable ? [] : [commandLine(`cd ${shellWord(shown)}`, ui.width, ui.bold)]),
      ...(shown !== "." && out?.unprintable ? [] : steps).flatMap(([command, why]) => [commandLine(`${cli} ${command}`, ui.width, ui.bold), ...wrap(why, ui.width - 4, "", { even: true }).split("\n").map((line) => `    ${line}`)]),
    ].join("\n"),
  };
}
