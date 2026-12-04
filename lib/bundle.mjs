import { ownWords } from "./errors.mjs";

const MiB = 1024 * 1024;
const serverFolder = "Build/Web/";

export const bundleRules = {
  extensions: ["js", "mjs", "css", "json", "png", "jpg", "jpeg", "webp", "mp3", "ogg", "wav", "woff", "woff2", "ttf", "otf", "txt", "glb", "gltf", "bin", "wasm", "svg"],
  maxFileBytes: 32 * MiB,
  maxEntryBytes: 4 * MiB,
  maxTotalBytes: 128 * MiB,
  maxFiles: 2048,
  entry: "index.html",
};
const refusedNames = ["sw.js", "service-worker.js", "content"];
const pathPattern = /^[a-zA-Z0-9_./-]{1,240}$/;
const maxPathLength = 240 - serverFolder.length;
const safePath = (path) =>
  pathPattern.test(serverFolder + path) && !path.startsWith("/") && path.split("/").every((part) => part !== "" && part !== "." && part !== "..");

const mib = (bytes) => `${bytes / MiB} MiB`;
const allowed = () => {
  const types = bundleRules.extensions.map((ext) => `.${ext}`);
  return `${types.slice(0, -1).join(", ")}, or ${types.at(-1)}`;
};
const html = (leaf) => /\.html?$/.test(leaf);
const imageTypes = new Set(["svgz", "gif", "ico", "bmp", "avif", "apng", "tif", "tiff", "heic", "heif", "jfif", "cur"]);
const isImage = (path) => imageTypes.has(path.split("/").pop().toLowerCase().split(".").slice(1).pop() ?? "");
const imageWays = "Images must be PNG, JPEG, WebP or SVG: convert it to PNG or WebP, or remove it and the line that loads it";
export const typeFix = (path) => (/\.svgz$/i.test(path) ? "Decompress it to .svg (gunzip, then rename it), or remove it and the line that loads it." : isImage(path) ? `${imageWays}.` : `Remove ${path} from the build folder, or convert it to an accepted type: ${allowed()}.`);
export function sourcedType(issue, { source, copied, loaders }) {
  const what = copied ? `${source} is copied into the build as it is` : `${issue.file} is built from ${source}`;
  const ways = isImage(issue.file)
    ? `${imageWays}${loaders.length ? ` (${loaders.join(", ")})` : ""}, then build again.`
    : `Remove it and the line that loads it${loaders.length ? ` (${loaders.join(", ")})` : ""}, or convert it to an accepted type (${allowed()}), then build again.`;
  return { ...issue, message: `${source} isn't a file type the server accepts.`, fix: `${what}. ${ways}`, source };
}
export const personTypeFix = (path) =>
  isImage(path)
    ? `${imageWays}.`
    : `Remove ${path} from the build folder: a build takes web game files only (scripts, styles, JSON, PNG, JPEG, WebP and SVG images, audio, fonts, text, 3D\u00a0models and WebAssembly).`;

export function bundleIssues(files) {
  if (!files.length)
    return [{ code: "BAD_REQUEST", message: "The build folder has no files to upload.", fix: "Put the game's files, index.html first, in the build folder (--dir, nimblefox.json's build, dist/ or the project)." }];
  if (files.length > bundleRules.maxFiles)
    return [{
      code: "BUNDLE_TOO_MANY_FILES",
      message: `The build has ${files.length.toLocaleString("en-US")} files; a build can have at most ${bundleRules.maxFiles.toLocaleString("en-US")}.`,
      fix: "Combine small files (sprite sheets, one bundled script) or leave unused ones out of the build folder.",
      limit: bundleRules.maxFiles,
    }];
  const issues = [];
  const seen = new Set();
  let total = 0;
  for (const file of files) {
    const leaf = file.path.split("/").pop().toLowerCase();
    const duplicate = seen.has(file.path.toLowerCase());
    const badPath = !safePath(file.path);
    if (badPath || duplicate)
      issues.push({
        code: "BUNDLE_PATH",
        message: duplicate
          ? `${file.path} appears twice when case is ignored.`
          : `${file.path} has a name the server can't store: names use only English letters, digits, "_", "-", "." and "/", with no empty, "." or ".." part, in at most ${maxPathLength} characters.`,
        fix: duplicate ? `Rename one of the files named ${file.path} (ignoring case) and update what loads it.` : `Rename ${file.path} (for example spaces to "-") and update what loads it.`,
        file: file.path,
      });
    else if ((file.path !== bundleRules.entry && !bundleRules.extensions.includes(leaf.split(".").slice(1).pop() ?? "")) || refusedNames.includes(leaf))
      issues.push({
        code: "BUNDLE_FILE_TYPE",
        message: refusedNames.includes(leaf)
          ? `${file.path} is a name the player refuses (${refusedNames.join(", ")}): games run without service workers.`
          : `${file.path} isn't a file type the server accepts.`,
        fix: refusedNames.includes(leaf)
          ? `Remove ${file.path} from the build folder, or rename it if it isn't a service worker.`
          : html(leaf)
            ? `Remove ${file.path} from the build folder: the one HTML file a build takes is index.html at its root.`
            : typeFix(file.path),
        file: file.path,
      });
    seen.add(file.path.toLowerCase());
    const limit = file.path === bundleRules.entry ? bundleRules.maxEntryBytes : bundleRules.maxFileBytes;
    const valid = Number.isSafeInteger(file.size) && file.size >= 0;
    if (!valid || file.size > limit)
      issues.push(valid
        ? {
            code: "BUNDLE_TOO_LARGE",
            message: `${file.path} is ${file.size.toLocaleString("en-US")} bytes; a ${file.path === bundleRules.entry ? "root index.html" : "file"} can be at most ${mib(limit)}.`,
            fix: `Make ${file.path} smaller (compress it, or split it into files under ${mib(limit)}).`,
            file: file.path,
            limit,
          }
        : { code: "BAD_REQUEST", message: `${file.path} has no valid size.`, fix: "Check the file, then run the command again.", file: file.path });
    total += file.size;
  }
  if (!files.some((file) => file.path === bundleRules.entry))
    issues.push({
      code: "BUNDLE_LAYOUT",
      message: "The build folder has no index.html at its root.",
      fix: "Put the game's entry page at index.html in the build folder, or point --dir (or nimblefox.json's build) at the folder that has it.",
    });
  if (total > bundleRules.maxTotalBytes)
    issues.push({
      code: "BUNDLE_TOO_LARGE",
      message: `The build is ${(total / MiB).toFixed(1)} MiB; a build can be at most ${mib(bundleRules.maxTotalBytes)}.`,
      fix: "Compress large assets (images, audio) or leave unused ones out of the build folder.",
      limit: bundleRules.maxTotalBytes,
    });
  return issues;
}

export const issueError = ({ code, message, fix, file, limit, source }) =>
  ownWords({
    code,
    message,
    fix,
    retryable: false,
    where: file ? { file, ...(source ? { source } : {}) } : {},
    ...(limit !== undefined ? { limit } : {}),
  });
