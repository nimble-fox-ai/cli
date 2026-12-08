import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join, relative, sep } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { bundleIssues, issueError } from "./bundle.mjs";
import { findChrome, launchChrome, startTimeoutMs } from "./cdp.mjs";
import { CliError, cliError, exitCodes, usageError } from "./errors.mjs";
import { buildContents, buildFolder, refuseConfigInBuild, externalFix, externalHosts, externalWords, leftWords, noGameIn, openListed, rootPaths, stateFolder, warningLine } from "./project.mjs";
import { heed, nextBlock, nextCommand } from "./claim.mjs";
import { manifestFile, multiplayerIssues, multiplayerOf, soloWords, strayManifest } from "./multiplayer.mjs";
import { manifestRefusal, startDev, startRooms, webBase } from "./dev.mjs";
import { runner } from "./capabilities.mjs";
import { modeWords, passLine, playerRows, playersCheck, playersWaitMs } from "./players.mjs";
import { usesLocalStorage } from "./storage-shim.mjs";
import { printable, rows, size, wrap } from "./style.mjs";

export const viewports = [
  { name: "390x844", width: 390, height: 844, touch: true },
  { name: "1280x800", width: 1280, height: 800, touch: false },
];
const loadTimeoutMs = 30_000;
const saveWaitMs = 3000;
const settleMs = 500;

const fixes = {
  BUNDLE_ROOT_PATH: "Make the path relative to the page (assets/x.png, not /assets/x.png), then run nimblefox test again.",
  CONSOLE_ERROR: "Fix what the console.error call reports (its where gives the script and line), then run nimblefox test again.",
  UNCAUGHT_EXCEPTION: "Fix the exception at the script and line in where (or catch it), then run nimblefox test again.",
  REQUEST_FAILED: "Add the missing file to the build folder or correct the path that requests it (paths are relative to index.html).",
  EXTERNAL_REQUEST: "Put the file in the build folder and load it by a relative path: the player blocks every host but the game's own.",
  WEBRTC: "Remove the RTCPeerConnection to that host, or point it at nothing outside this computer, then run nimblefox test again: test's browser keeps WebRTC on its offline proxy, so the connection can't be checked here.",
};
const storageFix = "Nimble Fox's frame has no IndexedDB or other browser storage of its own; localStorage and sessionStorage work, and localStorage is kept for the player. Keep progress in localStorage or with Nimble Fox's saves (https://nimblefox.ai/docs/agents/saves), then run nimblefox test again.";

const webrtcBinding = "__nimblefoxWebRTC";
const webrtcProbe = `(() => {
  const Original = globalThis.RTCPeerConnection;
  if (typeof Original !== "function") return;
  const report = globalThis[${JSON.stringify(webrtcBinding)}];
  try { delete globalThis[${JSON.stringify(webrtcBinding)}]; } catch {}
  const tell = (kind, value) => { try { report?.(JSON.stringify({ kind, value: String(value) })); } catch {} };
  const servers = (config) => { try { for (const server of config?.iceServers ?? []) for (const url of [].concat(server?.urls ?? server?.url ?? [])) tell("server", url); } catch {} };
  const candidates = (text) => { try { for (const line of String(text ?? "").split(/\\r?\\n/)) { const f = line.replace(/^a=/, "").split(" "); if (/^candidate:/.test(f[0]) && f.length > 5) tell("candidate", f[4] + " " + f[5]); } } catch {} };
  const proto = Original.prototype;
  const before = (name, look) => {
    const native = proto[name];
    if (typeof native !== "function") return;
    const wrapped = { [name](...args) { look(args[0]); return native.apply(this, args); } }[name];
    Object.defineProperty(wrapped, "length", { value: native.length });
    Object.defineProperty(proto, name, { ...Object.getOwnPropertyDescriptor(proto, name), value: wrapped });
  };
  before("setConfiguration", servers);
  before("addIceCandidate", (candidate) => candidates(typeof candidate === "string" ? candidate : candidate?.candidate));
  before("setRemoteDescription", (description) => candidates(description?.sdp));
  const RTCPeerConnection = function RTCPeerConnection(...args) {
    if (!new.target) return Original(...args);
    servers(args[0]);
    return Reflect.construct(Original, args, new.target);
  };
  for (const key of Reflect.ownKeys(Original)) if (!["prototype", "name", "length"].includes(key)) try { Object.defineProperty(RTCPeerConnection, key, Object.getOwnPropertyDescriptor(Original, key)); } catch {}
  Object.defineProperty(RTCPeerConnection, "length", { value: Original.length });
  Object.setPrototypeOf(RTCPeerConnection, Object.getPrototypeOf(Original));
  RTCPeerConnection.prototype = proto;
  Object.defineProperty(proto, "constructor", { ...Object.getOwnPropertyDescriptor(proto, "constructor"), value: RTCPeerConnection });
  globalThis.RTCPeerConnection = RTCPeerConnection;
  if (globalThis.webkitRTCPeerConnection) globalThis.webkitRTCPeerConnection = RTCPeerConnection;
})();`;
const savesBinding = "__nimblefoxSaves";
const savesProbe = `(() => {
  const report = globalThis[${JSON.stringify(savesBinding)}];
  try { delete globalThis[${JSON.stringify(savesBinding)}]; } catch {}
  if (typeof report !== "function" || parent === window) return;
  addEventListener("message", (event) => {
    const message = event.data;
    if (event.source === parent && message && message.type === "nf:save:data" && typeof message.session === "string" && message.session.startsWith("nf-storage-"))
      setTimeout(() => { try { report(location.href); } catch {} }, 0);
  });
})();`;
const inGameFrame = (folder, body) => `(() => {
  try {
    if (!location.href.startsWith(${JSON.stringify(folder)})) return null;
    ${body}
  } catch { return null; }
})()`;
const readStorage = (folder) =>
  inGameFrame(folder, "const items = {}; for (let i = 0; i < localStorage.length; i++) { const key = localStorage.key(i); items[key] = localStorage.getItem(key); } return JSON.stringify(items);");
const scriptsRan = (folder) => inGameFrame(folder, 'return document.readyState === "complete" && !("__nimbleStorageRan" in window) ? "ran" : "running";');
const keyWords = (keys) => {
  const shown = keys.slice(0, 3).map((key) => `"${printable(key.length > 60 ? `${key.slice(0, 59)}…` : key)}"`);
  return `${shown.join(", ")}${keys.length > 3 ? ` and ${keys.length - 3} more` : ""}`;
};
const savesFix = (missing) =>
  `${keyWords(missing)} ${missing.length === 1 ? "was" : "were"} in localStorage before the reload and gone after it, so a player would lose ${missing.length === 1 ? "it" : "them"} between visits: read the save before the game starts, write to localStorage when the game's state changes, and don't remove or clear its keys at start. If your game clears ${keyWords(missing)} on purpose at start, ignore this. See https://nimblefox.ai/docs/agents/saves, then run nimblefox test again.`;
const loopbackHost = (host) => /^(localhost|127(\.\d{1,3}){3}|\[?::1\]?)$/i.test(host);
const iceHost = (url) => /^(?:stuns?|turns?):(\[[^\]]*\]|[^:?/]*)/i.exec(url)?.[1];

async function runViewport(browser, viewport, { url, origins, seconds, folder, have, phase = () => {}, kept }) {
  const errors = [];
  const notInBuild = (address) => {
    if (!have || typeof address !== "string" || !address.startsWith(folder)) return undefined;
    let path = address.slice(folder.length).split(/[?#]/)[0];
    try {
      path = decodeURIComponent(path);
    } catch {}
    return path && !have.has(path) ? path : undefined;
  };
  const seen = new Set();
  const chromeCalls = new Set(["Fetch", "XHR", "WebSocket", "EventSource"]);
  const add = (code, message, where, fix) => {
    const key = code === "EXTERNAL_REQUEST" ? `${code} ${where.url ?? where.address}` : `${code} ${where.url ?? ""} ${message}`;
    if (seen.has(key)) return;
    seen.add(key);
    errors.push({ code, message, fix: (fix ?? fixes[code]).replace(/\bnimblefox test\b/g, `${runner()} test`), retryable: false, where: { viewport: viewport.name, ...where } });
  };
  const outsideFolder = (address) => {
    try {
      const parsed = new URL(address);
      return Boolean(folder) && parsed.origin === new URL(folder).origin && !parsed.href.startsWith(folder);
    } catch {
      return false;
    }
  };
  const outsideWords = (address) => `The game loads ${address}, outside its own folder (a path from the site's root), which the player's Content Security Policy blocks.`;
  const external = (address) => {
    try {
      const parsed = new URL(address);
      return ["http:", "https:", "ws:", "wss:"].includes(parsed.protocol) && !origins.includes(parsed.origin);
    } catch {
      return false;
    }
  };
  const { send } = browser;
  const { browserContextId } = await send("Target.createBrowserContext", { disposeOnDetach: true });
  const { targetId } = await send("Target.createTarget", { url: "about:blank", browserContextId });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  const sessions = new Set([sessionId]);
  const urls = new Map();
  const contexts = new Map();
  let saveLoaded = () => {};
  let loaded;
  const load = new Promise((resolve) => (loaded = resolve));
  const prepare = async (session) => {
    const quiet = (method, params) => send(method, params, session).catch(() => {});
    await quiet("Runtime.addBinding", { name: webrtcBinding });
    if (kept) await quiet("Runtime.addBinding", { name: savesBinding });
    await Promise.all([
      quiet("Runtime.enable"), quiet("Network.enable"), quiet("Page.enable"), quiet("Audits.enable"), quiet("Log.enable"),
      quiet("Page.addScriptToEvaluateOnNewDocument", { source: webrtcProbe }),
      ...(kept ? [quiet("Page.addScriptToEvaluateOnNewDocument", { source: savesProbe })] : []),
    ]);
    if (viewport.touch) {
      await quiet("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
      await quiet("Emulation.setEmitTouchEventsForMouse", { enabled: true, configuration: "mobile" });
    }
    await quiet("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: true, flatten: true });
  };
  const location = (frame) => (frame?.url ? { url: frame.url, line: frame.lineNumber + 1, column: frame.columnNumber + 1 } : {});
  const off = browser.on((message) => {
    if (!sessions.has(message.sessionId)) return;
    const params = message.params ?? {};
    switch (message.method) {
      case "Target.attachedToTarget": {
        const child = params.sessionId;
        sessions.add(child);
        prepare(child).then(() => send("Runtime.runIfWaitingForDebugger", {}, child).catch(() => {}));
        break;
      }
      case "Target.detachedFromTarget":
        sessions.delete(params.sessionId);
        break;
      case "Runtime.executionContextCreated":
        if (params.context?.auxData?.isDefault) contexts.set(`${message.sessionId} ${params.context.id}`, { session: message.sessionId, id: params.context.id });
        break;
      case "Runtime.executionContextDestroyed":
        contexts.delete(`${message.sessionId} ${params.executionContextId}`);
        break;
      case "Runtime.executionContextsCleared":
        for (const [key, context] of contexts) if (context.session === message.sessionId) contexts.delete(key);
        break;
      case "Runtime.consoleAPICalled":
        if (params.type === "error") {
          const text = (params.args ?? []).map((arg) => (arg.value !== undefined ? (typeof arg.value === "string" ? arg.value : JSON.stringify(arg.value)) : arg.description ?? "")).join(" ");
          add("CONSOLE_ERROR", `console.error: ${text}`.slice(0, 2000), location(params.stackTrace?.callFrames?.[0]));
        }
        break;
      case "Runtime.exceptionThrown": {
        const details = params.exceptionDetails ?? {};
        const text = details.exception?.description ?? details.exception?.value ?? details.text ?? "Uncaught exception";
        const storage = /SecurityError/.test(text) && /storage|indexed ?db|IDBFactory/i.test(text);
        add("UNCAUGHT_EXCEPTION", String(text).split("\n").slice(0, 6).join("\n"), details.url ? { url: details.url, line: details.lineNumber + 1, column: details.columnNumber + 1 } : location(details.stackTrace?.callFrames?.[0]), storage ? storageFix : undefined);
        break;
      }
      case "Runtime.bindingCalled": {
        if (params.name === savesBinding && String(params.payload).startsWith(folder)) saveLoaded();
        if (params.name !== webrtcBinding) break;
        let seen;
        try {
          seen = JSON.parse(params.payload);
        } catch {
          break;
        }
        if (seen?.kind === "server") {
          const host = iceHost(seen.value);
          if (host !== undefined && !loopbackHost(host))
            add("EXTERNAL_REQUEST", "The game's WebRTC (RTCPeerConnection) names an ICE server on another host.", { url: seen.value }, fixes.WEBRTC);
        } else if (seen?.kind === "candidate") {
          const [host, port] = String(seen.value).split(" ");
          if (host && !loopbackHost(host))
            add("EXTERNAL_REQUEST", "The game's WebRTC (RTCPeerConnection) was given a remote candidate on another host.", { address: `${host}:${port}` }, fixes.WEBRTC);
        }
        break;
      }
      case "Network.requestWillBeSent":
        urls.set(params.requestId, params.request?.url);
        if (external(params.request?.url)) add("EXTERNAL_REQUEST", externalWords.one, { url: params.request.url }, externalFix([{ url: params.request.url, what: chromeCalls.has(params.type) ? "call" : "file" }]));
        break;
      case "Audits.issueAdded": {
        const blocked = params.issue?.details?.contentSecurityPolicyIssueDetails?.blockedURL;
        if (external(blocked)) add("EXTERNAL_REQUEST", externalWords.one, { url: blocked }, externalFix([{ url: blocked, what: params.issue.details.contentSecurityPolicyIssueDetails.violatedDirective === "connect-src" ? "call" : "file" }]));
        else if (outsideFolder(blocked)) add("BUNDLE_ROOT_PATH", outsideWords(blocked), { url: blocked });
        break;
      }
      case "Log.entryAdded": {
        const entry = params.entry ?? {};
        const blocked = /Content Security Policy/.test(entry.text ?? "") ? /'((?:https?|wss?):\/\/[^']+)'/.exec(entry.text)?.[1] : undefined;
        if (external(blocked)) add("EXTERNAL_REQUEST", externalWords.one, { url: blocked }, externalFix([{ url: blocked, what: /^Connecting to /.test(entry.text) ? "call" : "file" }]));
        else if (outsideFolder(blocked)) add("BUNDLE_ROOT_PATH", outsideWords(blocked), { url: blocked });
        break;
      }
      case "Network.responseReceived":
        if (params.response?.status >= 400 && !external(params.response.url))
          notInBuild(params.response.url)
            ? add("REQUEST_FAILED", `${printable(notInBuild(params.response.url))} isn't in the build (the page loads it).`, { url: params.response.url, status: params.response.status })
            : add("REQUEST_FAILED", `${params.response.url} answered ${params.response.status}.`, { url: params.response.url, status: params.response.status });
        break;
      case "Network.loadingFailed": {
        const address = urls.get(params.requestId);
        if (!params.canceled && !params.blockedReason && !external(address))
          notInBuild(address)
            ? add("REQUEST_FAILED", `${printable(notInBuild(address))} isn't in the build (the page loads it).`, { url: address })
            : add("REQUEST_FAILED", `${address ?? "A request"} failed to load: ${params.errorText}.`, address ? { url: address } : {});
        break;
      }
      case "Page.loadEventFired":
        if (message.sessionId === sessionId) loaded();
        break;
    }
  });
  try {
    await prepare(sessionId);
    await send("Emulation.setDeviceMetricsOverride", { width: viewport.width, height: viewport.height, deviceScaleFactor: 1, mobile: viewport.touch }, sessionId);
    phase("the page to load");
    await send("Page.navigate", { url }, sessionId);
    await Promise.race([load, delay(loadTimeoutMs)]);
    phase(`the game to run its ${seconds} s`);
    await delay(seconds * 1000);
    phase("the screenshot");
    const { data } = await send("Page.captureScreenshot", { format: "png" }, sessionId);
    const screenshot = Buffer.from(data, "base64");
    if (!kept) return { errors, screenshot };
    const inFrame = async (expression) => {
      for (const { session, id } of [...contexts.values()].reverse()) {
        const value = await send("Runtime.evaluate", { expression, contextId: id, returnByValue: true }, session).then((answer) => answer?.result?.value, () => undefined);
        if (typeof value === "string") return value;
      }
      return undefined;
    };
    const frameItems = async () => {
      const text = await inFrame(readStorage(folder));
      return text === undefined ? undefined : JSON.parse(text);
    };
    const at = viewport.name.replace("x", "×");
    const before = Object.keys((await frameItems()) ?? {});
    if (!before.length)
      return { errors, screenshot, save: { checked: false, reason: "NOTHING_SAVED", message: `The game wrote nothing to localStorage in its first ${seconds} s at ${at}, so the reload check didn't run; save as the game's state changes, or give it longer with --seconds.` } };
    phase("the save to be kept");
    for (const end = Date.now() + saveWaitMs; Date.now() < end && !before.every((key) => Object.hasOwn(kept(), key)); ) await delay(100);
    phase("the reload, to check the save is kept");
    const back = new Promise((resolve) => (saveLoaded = resolve));
    await send("Page.reload", {}, sessionId);
    const until = Date.now() + loadTimeoutMs;
    await Promise.race([back, delay(loadTimeoutMs)]);
    while (Date.now() < until && (await inFrame(scriptsRan(folder))) !== "ran") await delay(100);
    await delay(settleMs);
    const after = (await frameItems()) ?? {};
    const missing = before.filter((key) => !Object.hasOwn(after, key));
    if (missing.length) {
      add("SAVE_NOT_KEPT", `${missing.length === 1 ? "A key of the game's save in localStorage was" : "Keys of the game's save in localStorage were"} gone after a reload: ${keyWords(missing)}.`, {}, savesFix(missing));
      return { errors, screenshot, save: { checked: true, keysKept: false, size: viewport.name, missing: missing.slice(0, 20), message: `${missing.length === 1 ? "A key" : "Keys"} of the game's localStorage save ${missing.length === 1 ? "was" : "were"} gone after a reload at ${at}.` } };
    }
    return { errors, screenshot, save: { checked: true, keysKept: true, size: viewport.name, keys: before.slice(0, 20), message: `The game's localStorage keys were all there again after a reload at ${at}; their values aren't compared.` } };
  } finally {
    off();
    await send("Target.closeTarget", { targetId }).catch(() => {});
    await send("Target.disposeBrowserContext", { browserContextId }).catch(() => {});
  }
}

const unlessAborted = (promise, signal) =>
  Promise.race([promise, new Promise((resolve, reject) => {
    if (signal.aborted) reject(signal.reason);
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
  })]);

const frameMaxBytes = 1024 * 1024;
async function locate(where, { root, build, files, gameOrigin }) {
  let url;
  try {
    url = new URL(where?.url);
  } catch {
    return undefined;
  }
  if (url.origin !== gameOrigin) return undefined;
  if (!url.pathname.startsWith(webBase)) return undefined;
  const rest = url.pathname.slice(webBase.length);
  let path;
  try {
    path = rest === "" ? "index.html" : rest.split("/").map(decodeURIComponent).join("/");
  } catch {
    return undefined;
  }
  const shown = relative(root, join(build, path)).split(sep).join("/");
  const line = Number.isSafeInteger(where.line) && where.line > 0 ? where.line : undefined;
  const column = line && Number.isSafeInteger(where.column) && where.column > 0 ? where.column : undefined;
  const located = { path: shown, line, column };
  const file = files.find((entry) => entry.path === path);
  if (!file || !line) return located;
  let handle;
  try {
    handle = await openListed(file);
    if ((await handle.stat()).size > frameMaxBytes) return located;
    const lines = (await handle.readFile("utf8")).split(/\r\n|[\n\r\u2028\u2029]/);
    if (lines.length > 1 && lines.at(-1) === "") lines.pop();
    if (line > lines.length) return located;
    const frame = [];
    for (let number = Math.max(1, line - 1); number <= Math.min(lines.length, line + 1); number++) frame.push({ number, text: lines[number - 1] });
    return { ...located, frame };
  } catch {
    return located;
  } finally {
    await handle?.close();
  }
}

const browserName = (product) => {
  const match = /^(?:Headless)?([A-Za-z]+)\/(\d+)/.exec(String(product ?? ""));
  return match ? `${match[1]} ${match[2]}` : String(product ?? "Chrome");
};

export const noBrowserChecks = ["layout", "root-paths", "external-hosts", "bundle"];
const skippedWords = "Chrome wasn't found, so the game didn't run in a browser.";
const sizesSkipped = (asked) => (asked ? "With --no-chrome the game didn't run in Chrome at phone and desktop sizes." : "Chrome wasn't found, so the game didn't run in a browser at phone and desktop sizes.");
const checkedWords = "index.html at the build's root, paths relative to the page, no files from other hosts";
const waysOn = "To run it in a browser, install Google Chrome or Chromium or set NIMBLEFOX_CHROME (or CHROME_BIN) to one, then run test again; or deploy it and open the play link.";
async function withoutChrome({ out, errors, warnings, bundle, writeReport, multiplayer, played, asked }) {
  const skip = { browser: "skipped", reason: asked ? "NO_CHROME_FLAG" : "CHROME_NOT_FOUND", checks: multiplayer ? [...noBrowserChecks, "multiplayer", ...(played ? ["players"] : [])] : noBrowserChecks };
  const playedOut = played ? { players: played.players } : {};
  if (errors.length) {
    await writeReport({ ok: false, ...skip, errors, warnings, bundle, viewports: [], ...playedOut, ...(played ? inRooms(played.players) : {}) });
    if (!played) out.note(`${asked ? "With --no-chrome the game didn't run in a browser." : skippedWords} The checks without it found ${errors.length === 1 ? "a problem" : "problems"}.`);
    const failure = new CliError(errors[0], exitCodes.validation);
    failure.extra = { ...skip, errors, warnings, report: ".nimblefox/report.json", ...playedOut, ...(played ? inRooms(played.players) : {}) };
    throw failure;
  }
  const said = played ? inRooms(played.players) : solo(multiplayer);
  await writeReport({ ok: true, ...skip, errors: [], warnings, bundle, viewports: [], ...playedOut, ...said });
  const ui = out.ui;
  const steps = [
    asked ? ["test", "run it again without --no-chrome to check it in Chrome"] : [out.rerun?.() ?? "test", "run it again once NIMBLEFOX_CHROME (or CHROME_BIN) names a Chrome or Chromium"],
    ["deploy", "deploy it, then open the play link in a browser"],
  ];
  const files = `${bundle.files} ${bundle.files === 1 ? "file" : "files"}, ${size(bundle.bytes)}, all pass the server's checks`;
  const skipped = played ? sizesSkipped(asked) : asked ? "With --no-chrome the game didn't run in a browser." : skippedWords;
  return {
    json: {
      report: ".nimblefox/report.json",
      ...skip,
      message: `${skipped} Checked without it: ${checkedWords}, and ${files}. ${waysOn}`,
      errors: [],
      warnings,
      bundle,
      viewports: [],
      ...playedOut,
      ...said,
      next: steps.map(([command, why]) => ({ command: nextCommand(command, ui), why })),
    },
    human: [
      ...(played ? [...playersText(played.players, ui), ""] : []),
      wrap(`${heed(ui)} ${skipped}`, ui.width, "  ", { cut: true, even: true }),
      rows(
        [
          ["Checked", checkedWords],
          ["Files", files],
          ["Report", ".nimblefox/report.json"],
        ],
        { width: ui.width, style: ui.dim, cut: true, even: true },
      ),
      "",
      ...(multiplayer && !played ? [wrap(soloWords, ui.width, "", { cut: true, even: true }), ""] : []),
      wrap(waysOn, ui.width, "", { cut: true, even: true }),
      ...nextBlock(steps, ui),
    ].join("\n"),
  };
}

const progressEveryMs = 15_000;
const screenshotMs = 5000;
const closeMs = 10_000;
export const longestWaitMs = (seconds, play) =>
  startTimeoutMs + viewports.length * (loadTimeoutMs + seconds * 1000 + screenshotMs) + saveWaitMs + loadTimeoutMs + settleMs + closeMs + (play ? playersWaitMs(play.count, seconds) : 0);
export const defaultTimeout = (seconds, play) => Math.ceil((1.5 * longestWaitMs(seconds, play)) / 10_000) * 10;
function testProgress(out, limit) {
  const started = Date.now();
  let waiting = "the local server to start";
  let size;
  const elapsed = () => Math.round((Date.now() - started) / 1000);
  const plain = !(out.logUi.live && out.logUi.spinner !== false);
  const event = () => out.event({ event: "test_progress", elapsed: elapsed(), limit, waiting, ...(size ? { size } : {}) });
  if (out.json) event();
  else if (plain) out.log(`This takes at most ${limit} s (--timeout); a line every 15 s says what it waits for.`);
  const timer = setInterval(() => (out.json ? event() : plain && out.log(`Still testing · ${elapsed()} s of at most ${limit} s · waiting for ${waiting}`)), progressEveryMs);
  timer.unref?.();
  return {
    wait(what, viewport, index) {
      size = viewport?.name;
      waiting = viewport ? `${what} at ${viewport.name.replace("x", "×")} (size ${index + 1} of ${viewports.length})` : what;
    },
    waiting: () => waiting,
    live: (step) => () => `${step} · ${elapsed()} s of at most ${limit} s`,
    stop: () => clearInterval(timer),
  };
}

export const longestTimeout = 3600;
export function timeoutError({ limit, waiting, done }) {
  const longer = Math.min(longestTimeout, Math.max(600, limit * 2));
  const message = `test didn't finish within ${limit} s; it was waiting for ${waiting}, and ${done}.`;
  return longer > limit
    ? cliError("TEST_TIMEOUT", message, `This computer may be busy: run test again with a longer --timeout (${longer} s, say), in the background if your shell stops long commands, or deploy and open the play link.`, exitCodes.server, { retryable: true, suggestedTimeout: longer })
    : cliError("TEST_TIMEOUT", message, `This computer may be busy, and ${longestTimeout} s is the longest --timeout: deploy and open the play link, or run test again once the computer is less busy.`, exitCodes.server, { retryable: true });
}

const solo = (multiplayer) => (multiplayer ? { multiplayer: { played: "solo", message: soloWords } } : {});
const inRooms = (players) => ({ multiplayer: { played: "rooms", message: `${players.count} copies of the game played together in rooms on this computer, ${players.mode === "dom" ? "in the stand-in browser" : "in Chrome"}.` } });

function playersText(players, ui) {
  return [
    `${ui.ok} ${passLine(players)}`,
    rows(playerRows(players), { width: ui.width, style: ui.dim, cut: true, even: true }),
    ...players.notes.map((note) => wrap(note, ui.width, "  ", { cut: true, even: true })),
  ];
}

function playersPlan(flags, multiplayer) {
  const given = flags.players;
  if (!multiplayer) {
    if (given === undefined) return undefined;
    throw usageError(`--players plays a multiplayer game together, and this build has no ${manifestFile} at its root.`, `Leave out --players, or put ${manifestFile} beside index.html in the build (the multiplayer page of the site's docs shows it).`);
  }
  const first = Array.isArray(multiplayer.manifest?.modes) ? multiplayer.manifest.modes[0] : undefined;
  const cap = Number.isSafeInteger(first?.maxPlayers) && first.maxPlayers >= 1 ? first.maxPlayers : 16;
  if (given !== undefined && !(/^\d+$/.test(given) && Number(given) >= 1 && Number(given) <= cap))
    throw usageError(`--players is a whole number from 1 to ${cap}${typeof first?.id === "string" ? ` (mode ${first.id}'s maxPlayers in ${manifestFile})` : ""}, not "${given}".`);
  const count = given === undefined ? Math.min(cap, Math.max(2, Number.isSafeInteger(first?.minPlayers) ? first.minPlayers : 1)) : Number(given);
  return count >= 2 ? { count } : undefined;
}

async function playIn(backend, { root, build, multiplayer, plan, seconds, signal }) {
  const refusal = await manifestRefusal(multiplayer, "test");
  if (refusal) throw refusal;
  const state = multiplayer.manifest.servers ? await mkdtemp(join(tmpdir(), "nimblefox-test-rooms-")) : undefined;
  let rooms;
  const openRooms = async (data) => (rooms = await startRooms({ root, build, port: 0, state: data, log: () => {} }));
  try {
    return await playersCheck({ backend, openRooms, manifest: multiplayer.manifest, count: plan.count, seconds, signal, state });
  } catch (failure) {
    throw failure?.constructor?.name === "StandInError" ? standInFailed(failure) : failure;
  } finally {
    await rooms?.close();
    if (state) await rm(state, { recursive: true, force: true, maxRetries: 3 });
  }
}
const standInFailed = (failure) =>
  cliError("INTERNAL", `The stand-in browser failed: ${failure.message}.`, "Run nimblefox test again; if it fails the same way, report it with this message, or run test where Chrome is found.", exitCodes.server);
async function standIn(chromeFound) {
  const { domBackend } = await import("./players-dom.mjs");
  try {
    return await domBackend({ chromeFound });
  } catch (failure) {
    throw standInFailed(failure);
  }
}

export async function test({ flags, out }) {
  const started = Date.now();
  const root = process.cwd();
  const seconds = flags.seconds === undefined ? 5 : Number(flags.seconds);
  if (!(seconds > 0 && seconds <= 300)) throw usageError(`--seconds is a number more than 0 and at most 300, not "${flags.seconds}".`);
  const given = flags.timeout === undefined ? undefined : /^\d+$/.test(flags.timeout) ? Number(flags.timeout) : NaN;
  if (given !== undefined && !(given >= 10 && given <= longestTimeout)) throw usageError(`--timeout is a whole number of seconds from 10 to ${longestTimeout}, not "${flags.timeout}".`);
  const build = buildFolder(root, flags);
  refuseConfigInBuild(build, out.env);
  const { files, warnings, left } = await buildContents(root, build);
  const noGame = noGameIn(root, build, files, "test");
  if (noGame) throw noGame;
  for (const warning of warnings) out.note(`${out.logUi.color ? out.logUi.bold(out.logUi.warn("!")) : "!"} ${printable(warningLine(warning))}`);
  if (left.length) out.note(leftWords(left.map(printable)));
  const rooted = await rootPaths(root, files);
  if (rooted) throw rooted;
  const outside = await externalHosts(root, files);
  const bundle = { files: files.length, bytes: files.reduce((sum, file) => sum + file.size, 0) };
  const reportDir = join(root, ".nimblefox");
  const writeReport = async (report) => {
    await stateFolder(root);
    await writeFile(join(reportDir, "report.json"), JSON.stringify(report, null, 2) + "\n");
  };
  if (outside) {
    await writeReport({ ok: false, errors: [outside.error], warnings, bundle, viewports: [] });
    outside.extra = { ...outside.extra, errors: [outside.error], warnings, report: ".nimblefox/report.json" };
    throw outside;
  }
  const errors = bundleIssues(files.map(({ path, size }) => ({ path, size }))).map(issueError);
  const multiplayer = await multiplayerOf(files);
  const stray = strayManifest(root, build, files);
  if (stray) out.note(`${heed(out.logUi)} ${stray}`);
  errors.push(...multiplayerIssues(multiplayer).map(issueError));
  const plan = playersPlan(flags, multiplayer);
  const play = plan && !errors.length ? plan : undefined;
  const asked = flags["no-chrome"] === true;
  const found = findChrome(out.env);
  const chrome = asked ? undefined : found;
  const limit = given ?? defaultTimeout(seconds, play);
  const interrupt = new AbortController();
  const checked = [];
  let reloading;
  const stopWords = () => {
    const words = checked.length ? `checked at ${checked.join(" and ")} only` : "nothing was checked";
    if (!reloading || checked.includes(reloading)) return words;
    return `${checked.length ? `${words}, and ` : ""}${reloading} ran, but its reload check didn't finish`;
  };
  const onSignal = (signal) => interrupt.abort(cliError("INTERRUPTED", `test was stopped (${signal}); ${stopWords()}.`, "Run nimblefox test again.", exitCodes.interrupted, { retryable: true }));
  const stopNote = () => (out.stopNote = `Stopped; ${stopWords()}. Run ${out.rerun?.() ?? "nimblefox test"} again.`);
  const settled = [];
  const listen = () => {
    stopNote();
    for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, onSignal);
    settled.push(() => {
      for (const signal of ["SIGINT", "SIGTERM"]) process.off(signal, onSignal);
    });
  };
  let playing, players;
  const playWith = async (backend, progress) => {
    progress?.wait(`the ${play.count} players to play`);
    if (progress) out.status(progress.live(`Playing with ${play.count} players`), { clock: false });
    else out.status(`Playing with ${play.count} players`);
    playing = playIn(backend, { root, build, multiplayer, plan: play, seconds, signal: interrupt.signal });
    const played = await unlessAborted(playing, interrupt.signal);
    out.step(`${play.count} players ${modeWords(backend.mode)}`, { failed: played.errors.length > 0 });
    checked.push("the players check");
    stopNote();
    return played;
  };
  const limited = () => {
    const progress = testProgress(out, limit);
    const limiter = setTimeout(() => {
      out.stopNote = undefined;
      progress.stop();
      interrupt.abort(timeoutError({ limit, waiting: progress.waiting(), done: stopWords() }));
    }, limit * 1000);
    settled.push(() => {
      progress.stop();
      clearTimeout(limiter);
    });
    return progress;
  };
  if (!chrome) {
    let played;
    if (play) {
      listen();
      const progress = limited();
      let starting;
      try {
        progress.wait("the stand-in browser to start");
        out.status(progress.live("Starting the stand-in browser"), { clock: false });
        starting = standIn(Boolean(found));
        players = await unlessAborted(starting, interrupt.signal);
        played = await playWith(players, progress);
        out.stopNote = undefined;
        out.space();
      } catch (failure) {
        throw interrupt.signal.aborted ? interrupt.signal.reason : failure;
      } finally {
        players ??= await starting?.catch(() => undefined);
        await players?.close();
        await playing?.catch(() => {});
        for (const off of settled) off();
      }
    }
    return withoutChrome({ out, errors: [...errors, ...(played?.errors ?? [])], warnings, bundle, writeReport, multiplayer, played, asked });
  }
  listen();
  const progress = limited();
  let dev, launching, browser, gameOrigin, played, save;
  const shown = [];
  try {
    dev = await unlessAborted(startDev({ root, build, port: 0 }), interrupt.signal);
    gameOrigin = new URL(dev.gameUrl).origin;
    const origins = [new URL(dev.url).origin, gameOrigin];
    progress.wait("Chrome to start");
    out.status(progress.live("Starting Chrome"), { clock: false });
    launching = launchChrome(chrome);
    try {
      browser = await unlessAborted(launching, interrupt.signal);
    } catch (failure) {
      if (interrupt.signal.aborted) throw failure;
      const fix = failure.sandbox
        ? "This Chrome can't start its sandbox here: on Ubuntu 23.10 and later, AppArmor stops a downloaded Chromium from using it. Set NIMBLEFOX_CHROME to an installed Google Chrome. Or run with NIMBLEFOX_CHROME_NO_SANDBOX=1 to start this one without its sandbox, where a flaw in Chrome lets the page's code act as you: only for a build you trust, for this run."
        : "Check that it runs (try it with --version), install Google Chrome or Chromium, or set NIMBLEFOX_CHROME to another binary.";
      throw cliError("CHROME_FAILED", `${chrome} couldn't be started: ${failure.message}.`, fix, exitCodes.validation);
    }
    out.lap();
    out.head(`Testing ${out.logUi.bold(printable(basename(build) || build))} in ${browserName(browser.version)}`, `· ${seconds} s at each size`);
    await stateFolder(root);
    const reloads = await usesLocalStorage(files.map((file) => [file.path, file]));
    for (const viewport of viewports) {
      const name = viewport.name.replace("x", "×");
      out.status(progress.live(`Running at ${name}`), { clock: false });
      const phase = (what) => {
        progress.wait(what, viewport, viewports.indexOf(viewport));
        if (what === "the save to be kept") reloading = name;
      };
      const result = await unlessAborted(runViewport(browser, viewport, { url: dev.url, origins, seconds, folder: dev.gameUrl, have: new Set(files.map((file) => file.path)), phase, kept: reloads && viewport === viewports[0] ? dev.kept : undefined }), interrupt.signal);
      save ??= result.save;
      const screenshot = `.nimblefox/screenshot-${viewport.name}.png`;
      await writeFile(join(root, screenshot), result.screenshot);
      errors.push(...result.errors);
      shown.push({ ...viewport, screenshot });
      out.step(name, { failed: result.errors.length > 0 });
      checked.push(name);
      stopNote();
    }
    if (play) {
      const { chromeBackend } = await import("./players-chrome.mjs");
      played = await playWith((players = chromeBackend(browser, browserName(browser.version))), progress);
      errors.push(...played.errors);
    }
    out.stopNote = undefined;
    out.space();
  } catch (failure) {
    throw interrupt.signal.aborted ? interrupt.signal.reason : failure;
  } finally {
    await players?.close().catch(() => {});
    await playing?.catch(() => {});
    progress.stop();
    browser ??= await launching?.catch(() => undefined);
    await browser?.close();
    await dev?.close();
    for (const off of settled) off();
  }
  const saved = save ? { save } : {};
  const said = played ? { players: played.players, ...inRooms(played.players) } : solo(multiplayer);
  const report = { ok: errors.length === 0, errors, warnings, bundle, viewports: shown, seconds, chrome: browser?.version, ...saved, ...said };
  await writeReport(report);
  if (errors.length) {
    const failure = new CliError(errors[0], exitCodes.validation);
    failure.extra = { errors, warnings, report: ".nimblefox/report.json", ...saved, ...said };
    if (!out.json && errors[0].where?.player === undefined) failure.shown = { located: await locate(errors[0].where, { root, build, files, gameOrigin }) };
    throw failure;
  }
  return {
    json: { report: ".nimblefox/report.json", errors: [], warnings, bundle, viewports: shown, ...saved, ...said },
    human: [
      out.ui.live && out.logUi.live
        ? `${out.ui.ok} Passed in ${out.total(Date.now() - started)} · no console errors`
        : `${out.ui.ok} Passed: no errors at ${viewports.map((v) => v.name.replace("x", "×")).join(" and ")}, ${seconds} s each`,
      rows(
        [
          ["Files", `${bundle.files} ${bundle.files === 1 ? "file" : "files"}, ${size(bundle.bytes)}, all pass the server's checks`],
          ["Report", ".nimblefox/report.json"],
          ...(save ? [["Saves", save.checked ? `keys kept across a reload at ${save.size.replace("x", "×")}` : `not checked: nothing was written to localStorage in ${seconds} s`]] : []),
          ...shown.map((v, index) => [index ? "" : "Shots", v.screenshot]),
        ],
        { width: out.ui.width, style: out.ui.dim, stack: Math.max(0, ...shown.map((v) => v.screenshot.length)) },
      ),
      ...(played ? ["", ...playersText(played.players, out.ui)] : multiplayer ? ["", wrap(soloWords, out.ui.width, "", { cut: true, even: true })] : []),
    ].join("\n"),
  };
}
