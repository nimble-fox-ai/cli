import { constants, existsSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { lstat, mkdir, open, readdir, readFile, realpath, writeFile } from "node:fs/promises";
import { basename, dirname, isAbsolute as absolutePath, join, relative, resolve, sep } from "node:path";
import { homedir } from "node:os";
import { cliError, exitCodes, ownWords, usageError } from "./errors.mjs";
import { printable } from "./style.mjs";
import { configFolder } from "./credentials.mjs";

export const manifestName = "nimblefox.json";
const rootOnly = new Set(["AGENTS.md", "CLAUDE.md"]);
const repoFile = (name) =>
  /^(readme|licen[cs]e|copying|changelog|changes|history|contributing|code_of_conduct|security|notice|authors)([-_][^.]*)?$/i.test(name) ||
  /\.(md|rst|d\.ts)$/i.test(name) ||
  /^(package\.json|package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|pnpm-workspace\.yaml|bun\.lockb?|deno\.(json|jsonc|lock)|jsconfig\.json|tsconfig(\.[^/]*)?\.json|(vite|vitest|webpack|rollup|eslint|prettier|babel|postcss|tailwind)\.config\.(js|mjs|cjs|ts|mts|cts|json))$/i.test(name);
export const leftWords = (names) => `Left out ${names.join(", ")}: the repository's files, not the game's.`;

export function readManifest(root) {
  const path = join(root, manifestName);
  if (!existsSync(path)) return {};
  try {
    const value = JSON.parse(readFileSync(path, "utf8"));
    if (value && typeof value === "object" && !Array.isArray(value)) return value;
  } catch {}
  throw cliError("MANIFEST_INVALID", `${manifestName} isn't a JSON object.`, `Fix ${manifestName}; nimblefox init writes a valid one ({"format": 1, "runtime": "html5", "orientation": "both"}).`, exitCodes.validation, { where: { file: manifestName } });
}

const inside = (dir, path) => path === dir || path.startsWith(dir.endsWith(sep) ? dir : dir + sep);

const gitName = (part) => {
  const name = part.toLowerCase().replace(/[. ]+$/, "");
  return name === ".git" || /^git~\d+$/.test(name);
};

function inGit(rootReal, real) {
  if (relative(rootReal, real).split(sep).some(gitName)) return true;
  let git;
  try {
    git = statSync(join(rootReal, ".git"));
  } catch {
    return false;
  }
  for (let dir = real; dir !== rootReal && inside(rootReal, dir); dir = dirname(dir)) {
    let here;
    try {
      here = statSync(dir);
    } catch {
      continue;
    }
    if (here.dev === git.dev && here.ino === git.ino) return true;
  }
  return false;
}

export function builtInto(root) {
  if (existsSync(join(root, "dist", "index.html"))) return "dist";
  if (!buildScript(root)) return undefined;
  return ["build", "out"].find((folder) => existsSync(join(root, folder, "index.html")));
}
const buildScript = (root) => {
  try {
    return typeof JSON.parse(readFileSync(join(root, "package.json"), "utf8"))?.scripts?.build === "string";
  } catch {
    return false;
  }
};

function missingFolder(root, chosen) {
  const output = builtInto(root);
  const named = printable(String(chosen));
  const instead = (deploy, message, fix) => {
    const failure = usageError(message, fix);
    failure.error.deploy = deploy;
    throw failure;
  };
  if (/\.html?$/i.test(named) && existsSync(resolve(root, String(chosen))))
    throw usageError(`${named} is one HTML file, and deploy takes the folder that holds a game's index.html.`, `Put it in a folder of its own as index.html: mkdir -p game && cp '${named}' game/index.html, then deploy the folder game.`);
  if (output) instead(`./${output}`, `The build folder ${named} doesn't exist; ${output}/ holds the build.`, `Run nimblefox deploy ./${output}.`);
  const source = unbuilt(root);
  if (source) throw source;
  if (existsSync(join(root, "index.html"))) instead("", `The build folder ${named} doesn't exist. This folder holds index.html, so it is the build.`, "Run nimblefox deploy, with no folder.");
}

export function insideOnDisk(dir, path, platform = process.platform) {
  const mark = platform === "win32" ? "\\" : "/";
  const fold = (text) => {
    const marked = platform === "win32" ? text.replace(/\//g, "\\") : text;
    return platform === "darwin" || platform === "win32" ? marked.toLowerCase() : marked;
  };
  const [folder, inner] = [fold(dir), fold(path)];
  return inner === folder || inner.startsWith(folder.endsWith(mark) ? folder : folder + mark);
}

export function refuseConfigInBuild(build, env, { platform = process.platform } = {}) {
  let folder;
  try {
    folder = configFolder(env);
  } catch {
    return;
  }
  const below = [];
  let at = resolve(folder);
  let real;
  for (;;) {
    try {
      real = join(realpathSync.native(at), ...below);
      break;
    } catch {
      const up = dirname(at);
      if (up === at) return;
      below.unshift(basename(at));
      at = up;
    }
  }
  const buildReal = realpathSync.native(build);
  if ([buildReal, resolve(build)].some((path) => path === resolve("/") || path === resolve(homedir()))) return;
  if (!insideOnDisk(buildReal, real, platform)) return;
  const by = env.NIMBLEFOX_CONFIG_DIR ? "NIMBLEFOX_CONFIG_DIR" : absolutePath(env.XDG_CONFIG_HOME ?? "") ? "XDG_CONFIG_HOME" : "HOME";
  const where = `the CLI's config folder (${printable(folder)}) inside the build folder, so its sign-in would go out with the game's files`;
  throw cliError(
    "CONFIG_IN_BUILD",
    by === "NIMBLEFOX_CONFIG_DIR" ? `NIMBLEFOX_CONFIG_DIR puts ${where}.` : `${by} puts ${where}.`,
    by === "NIMBLEFOX_CONFIG_DIR"
      ? "Set NIMBLEFOX_CONFIG_DIR to an empty folder outside your project (/tmp/my-agent, say), or unset it, then run the command again."
      : "Set NIMBLEFOX_CONFIG_DIR to an empty folder outside your project (/tmp/my-agent, say), then run the command again.",
    exitCodes.usage,
  );
}

export function buildFolder(root, flags = {}) {
  const manifest = readManifest(root);
  let chosen;
  if (flags.dir !== undefined) chosen = flags.dir;
  else if (typeof manifest.build === "string" && manifest.build) chosen = manifest.build;
  let dir = root;
  if (chosen !== undefined) {
    dir = resolve(root, chosen);
    let ok = false;
    try {
      ok = statSync(dir).isDirectory();
    } catch {}
    if (!ok && flags.dir !== undefined) missingFolder(root, chosen);
    if (!ok) throw usageError(`The build folder ${chosen} doesn't exist.`, `Build the game into ${chosen} first, or give another folder with --dir.`);
  } else {
    const output = builtInto(root);
    if (output) dir = join(root, output);
  }
  const rootReal = realpathSync(root);
  const real = realpathSync(dir);
  if (!inside(rootReal, real))
    throw usageError(
      `The build folder ${chosen ?? relative(root, dir)} is outside the project (${real}).`,
      "Build the game into a folder inside the project (dist/, say) and name it with --dir or nimblefox.json's build, or run nimblefox from the project that holds it.",
    );
  if (inGit(rootReal, real))
    throw usageError(
      `The build folder ${chosen ?? relative(root, dir)} is git's own folder (${real}): it holds the repository, its config and often a token in the remote's URL.`,
      "Build the game into another folder (dist/, say) and name it with --dir or nimblefox.json's build.",
    );
  return real;
}


function rule(line) {
  let text = line.replace(/\r$/, "");
  if (!text || text.startsWith("#")) return undefined;
  text = text.replace(/(?<!\\)\s+$/, "");
  if (!text) return undefined;
  let negate = false;
  if (text.startsWith("!")) {
    negate = true;
    text = text.slice(1);
  } else if (text.startsWith("\\!") || text.startsWith("\\#")) text = text.slice(1);
  const dirOnly = text.endsWith("/");
  if (dirOnly) text = text.slice(0, -1);
  const anchored = text.includes("/");
  if (text.startsWith("/")) text = text.slice(1);
  if (!text) return undefined;
  let source = "";
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "*" && text[i + 1] === "*") {
      const before = i === 0 || text[i - 1] === "/";
      const after = text[i + 2] === undefined || text[i + 2] === "/";
      if (before && after) {
        if (text[i + 2] === "/") {
          source += "(?:.*/)?";
          i += 2;
        } else {
          source += ".*";
          i += 1;
        }
        continue;
      }
      source += "[^/]*";
      i += 1;
    } else if (c === "*") source += "[^/]*";
    else if (c === "?") source += "[^/]";
    else if (c === "[") {
      const end = text.indexOf("]", i + 2);
      if (end < 0) source += "\\[";
      else {
        let body = text.slice(i + 1, end);
        if (body.startsWith("!")) body = "^" + body.slice(1);
        source += `[${body.replace(/\\/g, "\\\\")}]`;
        i = end;
      }
    } else if (c === "\\" && i + 1 < text.length) source += text[++i].replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
    else source += c.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
  }
  const regex = new RegExp(anchored ? `^${source}$` : `^(?:.*/)?${source}$`);
  return { negate, dirOnly, regex };
}
const rulesOf = (text) => text.split("\n").map(rule).filter(Boolean);

function gitRoot(start) {
  for (let dir = start; ; dir = dirname(dir)) {
    if (existsSync(join(dir, ".git"))) return dir;
    if (dirname(dir) === dir) return undefined;
  }
}
function excludeFile(repo) {
  const dotGit = join(repo, ".git");
  try {
    if (statSync(dotGit).isDirectory()) return join(dotGit, "info", "exclude");
    const gitdir = /^gitdir:\s*(.+)$/m.exec(readFileSync(dotGit, "utf8"))?.[1]?.trim();
    if (!gitdir) return undefined;
    const dir = resolve(repo, gitdir);
    const common = existsSync(join(dir, "commondir")) ? resolve(dir, readFileSync(join(dir, "commondir"), "utf8").trim()) : dir;
    return join(common, "info", "exclude");
  } catch {
    return undefined;
  }
}

export async function ignoreMatcher(root, build) {
  const repo = gitRoot(root);
  const base = repo ?? root;
  const layers = [];
  if (repo) {
    const exclude = excludeFile(repo);
    if (exclude && existsSync(exclude)) layers.push({ dir: repo, rules: rulesOf(await readFile(exclude, "utf8")) });
  }
  const cache = new Map();
  const gitignoreAt = (dir) => {
    if (!cache.has(dir)) {
      let rules = [];
      try {
        rules = rulesOf(readFileSync(join(dir, ".gitignore"), "utf8"));
      } catch {}
      cache.set(dir, rules);
    }
    return cache.get(dir);
  };
  const chain = (dir) => {
    const dirs = [];
    for (let at = dir; ; at = dirname(at)) {
      dirs.unshift(at);
      if (at === base || dirname(at) === at || !at.startsWith(base)) break;
    }
    return dirs;
  };
  const matches = (abs, isDir) => {
    let ignored = false;
    const check = (dir, rules) => {
      const path = relative(dir, abs).split(sep).join("/");
      if (!path || path.startsWith("..")) return;
      for (const r of rules) if ((!r.dirOnly || isDir) && r.regex.test(path)) ignored = !r.negate;
    };
    for (const layer of layers) check(layer.dir, layer.rules);
    for (const dir of chain(dirname(abs))) check(dir, gitignoreAt(dir));
    return ignored;
  };
  return (relativePath, isDir) => {
    const parts = relativePath.split("/");
    for (let i = 0; i < parts.length; i++) {
      const last = i === parts.length - 1;
      if (matches(join(build, ...parts.slice(0, i + 1)), last ? isDir : true)) return true;
    }
    return false;
  };
}

export function excludedByName(relativePath, isDir, { atRoot } = {}) {
  const parts = relativePath.split("/");
  if (parts.some((part) => part.startsWith(".") || part === "node_modules")) return true;
  if (!isDir && parts.length === 1 && atRoot && rootOnly.has(parts[0])) return true;
  return false;
}

const allowed = (path, isDir, ignored) => !excludedByName(path, isDir, { atRoot: true }) && !ignored(path, isDir);

async function linkTarget(abs, buildReal, ignored) {
  let target;
  try {
    target = await realpath(abs);
  } catch {
    return { reason: "it points at nothing" };
  }
  if (!inside(buildReal, target) || target === buildReal) return { reason: "it points outside the build folder" };
  const info = await lstat(target, { bigint: true });
  if (info.isDirectory()) return { reason: "it points at a folder (only links to files are followed)" };
  if (!info.isFile()) return { reason: "it doesn't point at a file" };
  const path = relative(buildReal, target).split(sep).join("/");
  if (!allowed(path, false, ignored)) return { reason: `it points at ${path}, which is never uploaded or served (a dot file, node_modules or ignored by git)` };
  return { target, info };
}

const linkWarning = (path, reason) => ({
  code: "SYMLINK_SKIPPED",
  message: `The link ${path} was skipped: ${reason}.`,
  fix: "Copy the file into the build folder if the game needs it, or remove the link.",
  where: { file: path },
});
const hardLinkWarning = (paths) => ({
  code: "HARDLINK_OUTSIDE",
  message: `${paths.length === 1 ? `${paths[0]} is a hard link` : `${paths.slice(0, 3).join(", ")}${paths.length > 3 ? ` and ${paths.length - 3} more` : ""} are hard links`} to a file outside the build folder, uploaded as ${paths.length === 1 ? "it is" : "they are"}.`,
  fix: "Remove any that isn't the game's; to upload a file of its own, copy it and move the copy over it.",
  where: { file: paths[0] },
  files: paths,
});
export const warningLine = (warning) => (warning.code === "SYMLINK_SKIPPED" ? `Skipped: ${warning.message}` : warning.message);

const noFollow = constants.O_NOFOLLOW;
const inodeOf = (info) => (noFollow === undefined ? undefined : `${info.dev}:${info.ino}`);
export function changedFile(file) {
  const failure = usageError(
    `${printable(file.path)} changed in the build folder after the CLI checked it (it was replaced, or it or a folder above it is now a link), so it wasn't read.`,
    "Run the command again once nothing else is changing the build folder.",
    { where: { file: file.path } },
  );
  failure.changedFile = true;
  return failure;
}
export const isChangedFile = (failure) => failure?.changedFile === true;
export async function openListed(file) {
  if (file.inode === undefined) return open(file.abs, "r");
  let handle;
  try {
    handle = await open(file.abs, constants.O_RDONLY | noFollow | constants.O_NONBLOCK);
  } catch (failure) {
    if (failure?.code === "ELOOP" || failure?.code === "EMLINK") throw changedFile(file);
    throw failure;
  }
  let info;
  try {
    info = await handle.stat({ bigint: true });
  } catch (failure) {
    await handle.close();
    throw failure;
  }
  if (info.isFile() && inodeOf(info) === file.inode) return handle;
  await handle.close();
  throw changedFile(file);
}
export async function readListed(file, encoding) {
  const handle = await openListed(file);
  try {
    return await handle.readFile(encoding);
  } finally {
    await handle.close();
  }
}

export async function buildContents(root, build) {
  const top = resolve(build);
  if (top === resolve("/") || top === resolve(homedir())) {
    const home = top !== resolve("/");
    const failure = ownWords(cliError("BUNDLE_LAYOUT", home ? "This is your home folder, not a game's folder." : "This is the root of the file system, not a game's folder.", "cd into the game's folder, or run nimblefox init my-game to write a starter game in a new folder.", exitCodes.validation, { cause: `${home ? "The home folder" : "/"} holds far more than a game, so the CLI reads none of it.` }));
    failure.shown = { newFolder: "my-game" };
    throw failure;
  }
  const ignored = await ignoreMatcher(root, build);
  const buildReal = await realpath(build);
  const files = [];
  const warnings = [];
  const left = [];
  const inodes = new Map();
  const listed = (path, abs, info, real) => {
    const inode = inodeOf(info);
    if (inode !== undefined) {
      if (!inodes.has(inode)) inodes.set(inode, { links: Number(info.nlink), at: new Set() });
      inodes.get(inode).at.add(real);
    }
    files.push({ path, abs, size: Number(info.size), inode });
  };
  const walk = async (dir, prefix) => {
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch (failure) {
      if (failure?.code !== "EACCES" && failure?.code !== "EPERM") throw failure;
      const named = prefix ? `${prefix}/` : "this folder";
      throw ownWords(cliError(
        "FOLDER_UNREADABLE",
        `Can't read ${printable(named)}${prefix ? " in this folder" : ""}.`,
        prefix
          ? `Make ${printable(named)} readable, move it out of the game's folder, or build the game into dist/ and deploy that.`
          : "Make the folder readable, or run the command in the game's folder.",
        exitCodes.validation,
        { cause: "Permission denied.", where: { file: prefix || "." } },
      ));
    }
    for (const entry of entries) {
      const path = prefix ? `${prefix}/${entry.name}` : entry.name;
      const abs = join(dir, entry.name);
      const isDir = entry.isDirectory();
      if (entry.isSymbolicLink()) {
        if (!allowed(path, false, ignored)) continue;
        const link = await linkTarget(abs, buildReal, ignored);
        if (link.reason) warnings.push(linkWarning(path, link.reason));
        else listed(path, link.target, link.info, link.target);
        continue;
      }
      if (!isDir && !entry.isFile()) continue;
      if (!allowed(path, isDir, ignored)) continue;
      if (!prefix && !isDir && repoFile(entry.name)) {
        left.push(path);
        continue;
      }
      if (isDir) await walk(abs, path);
      else listed(path, abs, await lstat(abs, { bigint: true }), join(buildReal, ...path.split("/")));
    }
  };
  await walk(build, "");
  const manifest = join(root, manifestName);
  if (resolve(build) !== resolve(root) && !files.some((file) => file.path === manifestName) && existsSync(manifest)) {
    const info = await lstat(manifest, { bigint: true });
    if (info.isFile()) listed(manifestName, manifest, info, join(await realpath(root), manifestName));
  }
  const shared = files.filter((file) => file.inode !== undefined && inodes.get(file.inode).links > inodes.get(file.inode).at.size).map((file) => file.path);
  if (shared.length) warnings.push(hardLinkWarning(shared.sort()));
  const byPath = (a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
  warnings.sort((a, b) => byPath({ path: a.where.file }, { path: b.where.file }));
  return { files: files.sort(byPath), warnings, left: left.sort() };
}

const plainPart = /^[A-Za-z0-9_][A-Za-z0-9._-]*$/;
export function noGameIn(root, build, files, command = "deploy") {
  if (files.some((file) => file.path === "index.html")) return undefined;
  const named = resolve(build) === resolve(root) ? `this folder (${basename(resolve(root))})` : relative(root, build).split(sep).join("/") || ".";
  let below = [];
  try {
    below = readdirSync(build, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && plainPart.test(entry.name) && entry.name !== "node_modules" && existsSync(join(build, entry.name, "index.html")))
      .map((entry) => entry.name)
      .sort();
  } catch {}
  const path = below.length === 1 ? relative(root, join(build, below[0])).split(sep).join("/") : undefined;
  const plain = path !== undefined && path.split("/").every((part) => plainPart.test(part));
  const whole = plain && ["package.json", manifestName].some((name) => existsSync(join(build, below[0], name)));
  const asFolder = plain && !whole && command === "deploy";
  const empty = !files.length && !below.length && resolve(build) === resolve(root);
  if (empty) {
    const failure = ownWords(cliError("BUNDLE_LAYOUT", "No game in this folder yet.", `Run nimblefox init to write a starter game here, or cd into the game's folder; then run nimblefox ${command} again.`, exitCodes.validation, { cause: `${named[0].toUpperCase()}${named.slice(1)} holds no files to upload.` }));
    failure.shown = { emptyFolder: true };
    return failure;
  }
  const fix = plain
    ? asFolder
      ? `${path}/ holds index.html: run nimblefox deploy ./${path}.`
      : `${path}/ holds index.html: cd ${path}, then run the command again.`
    : below.length
      ? `cd into the game's folder (${below.slice(0, 3).join(", ")}), then run the command again.`
      : command === "deploy"
        ? "cd into the game's folder, or point deploy at the folder that holds index.html."
        : "cd into the game's folder, the one that holds index.html, then run the command again.";
  const short = resolve(build) === resolve(root) ? "this folder" : named;
  return ownWords(cliError("BUNDLE_LAYOUT", `No index.html in ${short}.`, fix, exitCodes.validation, { cause: `${named[0].toUpperCase()}${named.slice(1)} holds no index.html at its root, so it isn't a game's build.`, ...(plain ? { folder: path, ...(asFolder ? { deploy: `./${path}` } : {}) } : {}) }));
}

export function unbuilt(root) {
  let scripts;
  try {
    scripts = JSON.parse(readFileSync(join(root, "package.json"), "utf8"))?.scripts;
  } catch {
    return undefined;
  }
  if (typeof scripts?.build !== "string") return undefined;
  const manager = existsSync(join(root, "pnpm-lock.yaml")) ? "pnpm" : existsSync(join(root, "yarn.lock")) ? "yarn" : existsSync(join(root, "bun.lock")) || existsSync(join(root, "bun.lockb")) ? "bun" : "npm";
  const command = `${manager} run build`;
  const failure = cliError(
    "BUILD_NEEDED",
    "This is the game's source, not its build.",
    `Run ${command} first, then nimblefox deploy, which takes dist/. For a folder that is the game as it is, run nimblefox deploy . instead.`,
    exitCodes.validation,
    { cause: "This folder's package.json has a build script, and there's no build folder yet (dist/)." },
  );
  failure.build = command;
  return ownWords(failure);
}

const loadingTag = /<(script|link|img|audio|video|source|track|input|embed|object|image)\b([^>]*)>/gi;
const loadingRel = /\brel\s*=\s*["']?[^"'>]*\b(stylesheet|icon|preload|modulepreload|prefetch|manifest|apple-touch-icon)\b/i;
const rootAttribute = /\s(?:src|href|poster|data|xlink:href)\s*=\s*(["']?)(\/(?!\/)[^"'\s>]*)\1/gi;
const rootUrl = /url\(\s*(["']?)(\/(?!\/)[^"')\s]*)\1\s*\)|@import\s+(["'])(\/(?!\/)[^"']*)\3/gi;
export async function rootPaths(root, files) {
  const found = [];
  for (const file of files) {
    const html = /\.html?$/i.test(file.path);
    if (!(html || /\.css$/i.test(file.path)) || file.size > 4 * 1024 * 1024) continue;
    let text;
    try {
      text = await readListed(file, "utf8");
    } catch (failure) {
      if (isChangedFile(failure)) throw failure;
      continue;
    }
    const paths = new Set();
    if (html)
      for (const [, tag, attributes] of text.matchAll(loadingTag))
        if (tag.toLowerCase() !== "link" || loadingRel.test(attributes)) for (const match of attributes.matchAll(rootAttribute)) paths.add(match[2]);
    for (const match of text.matchAll(rootUrl)) paths.add(match[2] ?? match[4]);
    if (paths.size) found.push({ file: file.path, paths: [...paths] });
  }
  if (!found.length) return undefined;
  const loading = found.map(({ file }) => file);
  const named = loading.length === 1 ? `${loading[0]} loads` : loading.length === 2 ? `${loading[0]} and ${loading[1]} load` : `${loading.length} files load`;
  const failure = ownWords(cliError(
    "BUNDLE_ROOT_PATH",
    `${named} files from the site's root.`,
    `Make each path relative to the page (assets/x.js, not /assets/x.js).${bundlerFix(root)}`,
    exitCodes.validation,
    {
      cause: "The player's Content Security Policy blocks them: a game loads its files from its own folder only.",
      where: { file: found[0].file, path: found[0].paths[0], paths: found[0].paths.slice(0, 5) },
    },
  ));
  const vite = viteProject(root);
  if (vite) {
    failure.vite = true;
    if (vite === "new") failure.shown = { ...failure.shown, snippet: viteLine, fixWords: "Make each path relative to the page (assets/x.js, not /assets/x.js). Vite: build with npx vite build --base=./, or write vite.config.js holding the line below, then build again." };
  }
  return failure;
}
const absolute = String.raw`(?:(?:https?|wss?):)?\/\/[^"'\s)>,]+`;
const isAbsolute = (text) => /^(?:(?:https?|wss?):)?\/\/\S/i.test(text.trim());
const externalAttribute = new RegExp(String.raw`\s(?:src|href|poster|data|xlink:href)\s*=\s*(["']?)(${absolute})\1`, "gi");
const srcsetAttribute = /\ssrcset\s*=\s*(["'])([^"']*)\1/gi;
const externalRel = /\brel\s*=\s*["']?[^"'>]*\b(stylesheet|preload|modulepreload)\b/i;
const externalUrl = new RegExp(String.raw`url\(\s*(["']?)(${absolute})\1\s*\)|@import\s+(["'])(${absolute})\3|image-set\([^;{}]*?(["'])(${absolute})\5`, "gi");
const externalCall = new RegExp(String.raw`(?:\bimport\s*\(\s*|\bimport\b[^"'\n;]*?\bfrom\s*|\bimport\s+|\bfetch\s*\(\s*|\bnew\s+(?:WebSocket|Worker|SharedWorker|EventSource|Audio|Image)\s*\(\s*|\bimportScripts\s*\(\s*|\.src\s*=\s*|\.open\s*\(\s*["'][A-Za-z]+["']\s*,\s*)(?:new\s+URL\s*\(\s*)?(["'\`])(${absolute})\1`, "g");
const scriptBlock = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
const withoutComments = (text, kind) =>
  kind === "html" ? text.replace(/<!--[\s\S]*?-->/g, "") : kind === "css" ? text.replace(/\/\*[\s\S]*?\*\//g, "") : text.replace(/^[ \t]*\/\/.*$/gm, "");
function importMapUrls(text) {
  let map;
  try {
    map = JSON.parse(text);
  } catch {
    return [];
  }
  const values = (object) => (object && typeof object === "object" ? Object.values(object).filter((value) => typeof value === "string") : []);
  const scopes = map?.scopes && typeof map.scopes === "object" ? Object.values(map.scopes) : [];
  return [...values(map?.imports), ...scopes.flatMap(values)].filter(isAbsolute);
}
export const externalWords = { one: "The game loads a file from another host.", many: "The game loads files from other hosts." };
export async function externalHosts(root, files) {
  const found = [];
  for (const file of files) {
    const kind = /\.html?$/i.test(file.path) ? "html" : /\.css$/i.test(file.path) ? "css" : /\.m?js$/i.test(file.path) ? "js" : undefined;
    if (!kind || file.size > 4 * 1024 * 1024) continue;
    let text;
    try {
      text = withoutComments(await readListed(file, "utf8"), kind);
    } catch (failure) {
      if (isChangedFile(failure)) throw failure;
      continue;
    }
    const urls = new Map();
    const loads = (url) => urls.has(url) || urls.set(url, "file");
    const called = (match) => urls.get(match[2]) === "file" || urls.set(match[2], serverCall.test(match[0]) || /^wss?:/i.test(match[2]) ? "call" : "file");
    if (kind === "html") {
      for (const [, tag, attributes] of text.matchAll(loadingTag)) {
        if (tag.toLowerCase() !== "link" || externalRel.test(attributes)) for (const match of attributes.matchAll(externalAttribute)) loads(match[2]);
        for (const [, , list] of attributes.matchAll(srcsetAttribute)) for (const candidate of list.split(",")) if (isAbsolute(candidate)) loads(candidate.trim().split(/\s+/)[0]);
      }
      for (const [, attributes, script] of text.matchAll(scriptBlock)) {
        if (/\btype\s*=\s*["']?importmap(-shim)?\b/i.test(attributes)) for (const url of importMapUrls(script)) loads(url);
        else for (const match of withoutComments(script, "js").matchAll(externalCall)) called(match);
      }
      for (const [, style] of text.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) for (const match of style.matchAll(externalUrl)) loads(match[2] ?? match[4] ?? match[6]);
    } else if (kind === "css") for (const match of text.matchAll(externalUrl)) loads(match[2] ?? match[4] ?? match[6]);
    else for (const match of text.matchAll(externalCall)) called(match);
    for (const [url, what] of urls) found.push({ file: file.path, url, what });
  }
  if (!found.length) return undefined;
  const shown = found.slice(0, 5).map(({ file, url }) => ({ file, url }));
  return ownWords(cliError(
    "EXTERNAL_REQUEST",
    found.length === 1 ? externalWords.one : externalWords.many,
    externalFix(found),
    exitCodes.validation,
    {
      cause: "The player's Content Security Policy lets a game load files from its own folder only.",
      where: { file: found[0].file, url: found[0].url, ...(found.length > 1 ? { urls: shown.map(({ url }) => url), found: shown, ...(found.length > 5 ? { more: found.length - 5 } : {}) } : {}) },
    },
  ));
}
const serverCall = /^(?:\bfetch\b|\bnew\s+(?:WebSocket|EventSource)\b|\.open\b)/;
export function externalFix(found) {
  const names = [...new Set(found.filter(({ what }) => what === "file").map(({ url }) => fileNameOf(url)).filter(Boolean))];
  const files = found.some(({ what }) => what === "file");
  const calls = found.some(({ what }) => what === "call");
  const copy = names.length
    ? `Copy ${names.length > 3 ? `${names.slice(0, 3).join(", ")} and the other files` : names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0]} into the build folder and load ${names.length > 1 ? "them" : "it"} by a relative path`
    : "Put the file in the build folder and load it by a relative path";
  const call = "A game can't call other servers from the player: keep the data it needs in the build, or leave the call out";
  return files && calls ? `${copy}. ${call}. The player blocks every host but the game's own.` : calls ? `${call}; the player blocks every host but the game's own.` : `${copy}: the player blocks every host but the game's own.`;
}
const fileNameOf = (url) => {
  try {
    const name = decodeURIComponent(new URL(url.startsWith("//") ? `https:${url}` : url).pathname.split("/").pop() ?? "");
    return /^[\w.@+-]{1,80}$/.test(name) && name.includes(".") ? name : undefined;
  } catch {
    return undefined;
  }
};
const viteLine = "export default { base: './' }";
function viteProject(root) {
  const config = ["js", "ts", "mjs", "mts", "cjs", "cts"].some((ext) => existsSync(join(root, `vite.config.${ext}`)));
  let pkg = {};
  try {
    pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) ?? {};
  } catch {}
  const uses = Boolean(pkg.dependencies?.vite ?? pkg.devDependencies?.vite) || /\bvite\b/.test(String(pkg.scripts?.build ?? ""));
  return config ? "config" : uses ? "new" : undefined;
}
function bundlerFix(root) {
  let pkg = {};
  try {
    pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) ?? {};
  } catch {}
  const uses = (name) => Boolean(pkg.dependencies?.[name] ?? pkg.devDependencies?.[name]) || new RegExp(`\\b${name}\\b`).test(String(pkg.scripts?.build ?? ""));
  if (uses("vite") || ["js", "ts", "mjs", "mts", "cjs", "cts"].some((ext) => existsSync(join(root, `vite.config.${ext}`))))
    return ["js", "ts", "mjs", "mts", "cjs", "cts"].some((ext) => existsSync(join(root, `vite.config.${ext}`)))
      ? " Vite: set base: './' in vite.config.js (or build with npx vite build --base=./), then build again."
      :
        " Vite: build with npx vite build --base=./, or write vite.config.js holding export default { base: './' }, then build again.";
  if (uses("react-scripts")) return ' create-react-app: set "homepage": "." in package.json, then build again.';
  if (uses("parcel")) return " Parcel: build with parcel build --public-url ./ instead.";
  if (uses("webpack")) return ' webpack: set output.publicPath to "auto" in its config, then build again.';
  return "";
}

export async function stateFolder(root) {
  const dir = join(root, ".nimblefox");
  await mkdir(dir, { recursive: true });
  try {
    await writeFile(join(dir, ".gitignore"), "*\n!.gitignore\n!state.json\n", { flag: "wx" });
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
  }
  return dir;
}

export const buildFiles = async (root, build) => (await buildContents(root, build)).files;

export async function missingFiles(files) {
  const entry = files.find((file) => file.path === "index.html");
  if (!entry || entry.size > 4 * 1024 * 1024) return [];
  let text;
  try {
    text = await readListed(entry, "utf8");
  } catch (failure) {
    if (isChangedFile(failure)) throw failure;
    return [];
  }
  const have = new Set(files.map((file) => file.path));
  const missing = [];
  const localAttribute = /\s(?:src|href|poster|data)\s*=\s*(["']?)([^"'\s>]*)\1/gi;
  for (const [, tag, attributes] of text.replace(/<!--[\s\S]*?-->/g, "").matchAll(loadingTag)) {
    if (tag.toLowerCase() === "link" && !loadingRel.test(attributes)) continue;
    for (const [, , raw] of attributes.matchAll(localAttribute)) {
      if (!raw || /^(?:[a-z][a-z0-9+.-]*:|\/|#|\$\{|\{\{)/i.test(raw)) continue;
      let path = raw.split(/[?#]/)[0];
      try {
        path = decodeURIComponent(path);
      } catch {}
      path = path.replace(/^(\.\/)+/, "");
      const parts = [];
      for (const part of path.split("/")) {
        if (part === "" || part === ".") continue;
        if (part === "..") parts.pop();
        else parts.push(part);
      }
      const resolved = parts.join("/");
      if (resolved && !have.has(resolved) && !missing.some((each) => each.path === resolved)) missing.push({ file: "index.html", path: resolved });
    }
  }
  return missing.slice(0, 5);
}

export function sourceOf(root, build, path) {
  if (resolve(build) === resolve(root)) return undefined;
  let source;
  let copied = false;
  if (existsSync(join(root, "public", path))) {
    source = `public/${path}`;
    copied = true;
  } else {
    const hashed = /^(?:.*\/)?([^/]+)-[A-Za-z0-9_-]{8}(\.[A-Za-z0-9]+)$/.exec(path);
    if (hashed) source = projectFiles(root).find((file) => file.split("/").pop() === `${hashed[1]}${hashed[2]}`);
  }
  if (!source) return undefined;
  const leaf = source.split("/").pop();
  const wanted = copied ? [`/${path}`, `./${path}`, `"${path}"`, `'${path}'`] : [leaf];
  const loaders = [];
  const loaderFiles = [];
  for (const file of ["index.html", ...projectFiles(root).filter((each) => /\.(?:m?[jt]sx?|css|html|vue|svelte)$/.test(each))]) {
    if (file === source || loaderFiles.includes(file)) continue;
    let text;
    try {
      text = readFileSync(join(root, file), "utf8");
    } catch {
      continue;
    }
    if (!wanted.some((word) => text.includes(word))) continue;
    loaderFiles.push(file);
    const icon = /\.html$/.test(file) && new RegExp(`<link\\b[^>]*rel\\s*=\\s*["']?[^"'>]*\\bicon\\b[^>]*${escapeRegExp(leaf)}`, "i").test(text);
    const imported = /\.(?:m?[jt]sx?|vue|svelte)$/.test(file) && new RegExp(`(?:import\\b[^;]*|import\\(\\s*)["'][^"']*${escapeRegExp(leaf)}["']`).test(text);
    loaders.push(icon ? `${file}'s icon link` : imported ? `${file}'s import` : file);
    if (loaders.length >= 3) break;
  }
  return { source, copied, loaders, loaderFiles };
}
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
function projectFiles(root) {
  const found = [];
  const walk = (dir, prefix, depth) => {
    if (found.length >= 400 || depth > 6) return;
    let entries = [];
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
      const path = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (!prefix && entry.name !== "src") continue;
        walk(join(dir, entry.name), path, depth + 1);
      } else if (entry.isFile() && prefix) {
        try {
          if (statSync(join(dir, entry.name)).size <= 1024 * 1024) found.push(path);
        } catch {}
      }
    }
  };
  walk(root, "", 0);
  return found;
}
