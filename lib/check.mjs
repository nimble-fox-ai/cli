import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { basename, join, relative, sep } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { bundleIssues, issueError } from "./bundle.mjs";
import { findChrome, launchChrome } from "./cdp.mjs";
import { CliError, cliError, exitCodes, usageError } from "./errors.mjs";
import { buildContents, buildFolder, externalFix, externalHosts, externalWords, leftWords, noGameIn, rootPaths, stateFolder } from "./project.mjs";
import { heed, nextBlock, nextCommand } from "./claim.mjs";
import { multiplayerIssues, multiplayerOf, soloWords, strayManifest } from "./multiplayer.mjs";
import { startDev, webBase } from "./dev.mjs";
import { runner } from "./capabilities.mjs";
import { printable, rows, size, wrap } from "./style.mjs";

export const viewports = [
  { name: "390x844", width: 390, height: 844, touch: true },
  { name: "1280x800", width: 1280, height: 800, touch: false },
];
const loadTimeoutMs = 30_000;

const fixes = {
  BUNDLE_ROOT_PATH: "Make the path relative to the page (assets/x.png, not /assets/x.png), then run nimblefox test again.",
  CONSOLE_ERROR: "Fix what the console.error call reports (its where gives the script and line), then run nimblefox test again.",
  UNCAUGHT_EXCEPTION: "Fix the exception at the script and line in where (or catch it), then run nimblefox test again.",
  REQUEST_FAILED: "Add the missing file to the build folder or correct the path that requests it (paths are relative to index.html).",
  EXTERNAL_REQUEST: "Put the file in the build folder and load it by a relative path: the player blocks every host but the game's own.",
  WEBRTC: "Remove the RTCPeerConnection to that host, or point it at nothing outside this computer, then run nimblefox test again: test's browser keeps WebRTC on its offline proxy, so the connection can't be checked here.",
};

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
const loopbackHost = (host) => /^(localhost|127(\.\d{1,3}){3}|\[?::1\]?)$/i.test(host);
const iceHost = (url) => /^(?:stuns?|turns?):(\[[^\]]*\]|[^:?/]*)/i.exec(url)?.[1];

async function runViewport(browser, viewport, { url, origins, seconds, folder, have }) {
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
  let loaded;
  const load = new Promise((resolve) => (loaded = resolve));
  const prepare = async (session) => {
    const quiet = (method, params) => send(method, params, session).catch(() => {});
    await quiet("Runtime.addBinding", { name: webrtcBinding });
    await Promise.all([
      quiet("Runtime.enable"), quiet("Network.enable"), quiet("Page.enable"), quiet("Audits.enable"), quiet("Log.enable"),
      quiet("Page.addScriptToEvaluateOnNewDocument", { source: webrtcProbe }),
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
      case "Runtime.consoleAPICalled":
        if (params.type === "error") {
          const text = (params.args ?? []).map((arg) => (arg.value !== undefined ? (typeof arg.value === "string" ? arg.value : JSON.stringify(arg.value)) : arg.description ?? "")).join(" ");
          add("CONSOLE_ERROR", `console.error: ${text}`.slice(0, 2000), location(params.stackTrace?.callFrames?.[0]));
        }
        break;
      case "Runtime.exceptionThrown": {
        const details = params.exceptionDetails ?? {};
        const text = details.exception?.description ?? details.exception?.value ?? details.text ?? "Uncaught exception";
        add("UNCAUGHT_EXCEPTION", String(text).split("\n").slice(0, 6).join("\n"), details.url ? { url: details.url, line: details.lineNumber + 1, column: details.columnNumber + 1 } : location(details.stackTrace?.callFrames?.[0]));
        break;
      }
      case "Runtime.bindingCalled": {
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
    await send("Page.navigate", { url }, sessionId);
    await Promise.race([load, delay(loadTimeoutMs)]);
    await delay(seconds * 1000);
    const { data } = await send("Page.captureScreenshot", { format: "png" }, sessionId);
    return { errors, screenshot: Buffer.from(data, "base64") };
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
  try {
    if ((await stat(file.abs)).size > frameMaxBytes) return located;
    const lines = (await readFile(file.abs, "utf8")).split(/\r\n|[\n\r\u2028\u2029]/);
    if (lines.length > 1 && lines.at(-1) === "") lines.pop();
    if (line > lines.length) return located;
    const frame = [];
    for (let number = Math.max(1, line - 1); number <= Math.min(lines.length, line + 1); number++) frame.push({ number, text: lines[number - 1] });
    return { ...located, frame };
  } catch {
    return located;
  }
}

const browserName = (product) => {
  const match = /^(?:Headless)?([A-Za-z]+)\/(\d+)/.exec(String(product ?? ""));
  return match ? `${match[1]} ${match[2]}` : String(product ?? "Chrome");
};

export const noBrowserChecks = ["layout", "root-paths", "external-hosts", "bundle"];
const skippedWords = "Chrome wasn't found, so the game didn't run in a browser.";
const checkedWords = "index.html at the build's root, paths relative to the page, no files from other hosts";
const waysOn = "To run it in a browser, install Google Chrome or Chromium or set NIMBLEFOX_CHROME (or CHROME_BIN) to one, then run test again; or deploy it and open the play link.";
async function withoutChrome({ out, errors, warnings, bundle, writeReport, multiplayer }) {
  const skip = { browser: "skipped", reason: "CHROME_NOT_FOUND", checks: multiplayer ? [...noBrowserChecks, "multiplayer"] : noBrowserChecks };
  if (errors.length) {
    await writeReport({ ok: false, ...skip, errors, warnings, bundle, viewports: [] });
    out.note(`${skippedWords} The checks without it found ${errors.length === 1 ? "a problem" : "problems"}.`);
    const failure = new CliError(errors[0], exitCodes.validation);
    failure.extra = { ...skip, errors, warnings, report: ".nimblefox/report.json" };
    throw failure;
  }
  await writeReport({ ok: true, ...skip, errors: [], warnings, bundle, viewports: [], ...solo(multiplayer) });
  const ui = out.ui;
  const steps = [
    [out.rerun?.() ?? "test", "run it again once NIMBLEFOX_CHROME (or CHROME_BIN) names a Chrome or Chromium"],
    ["deploy", "deploy it, then open the play link in a browser"],
  ];
  const files = `${bundle.files} ${bundle.files === 1 ? "file" : "files"}, ${size(bundle.bytes)}, all pass the server's checks`;
  return {
    json: {
      report: ".nimblefox/report.json",
      ...skip,
      message: `${skippedWords} Checked without it: ${checkedWords}, and ${files}. ${waysOn}`,
      errors: [],
      warnings,
      bundle,
      viewports: [],
      ...solo(multiplayer),
      next: steps.map(([command, why]) => ({ command: nextCommand(command, ui), why })),
    },
    human: [
      wrap(`${heed(ui)} ${skippedWords}`, ui.width, "  ", { cut: true, even: true }),
      rows(
        [
          ["Checked", checkedWords],
          ["Files", files],
          ["Report", ".nimblefox/report.json"],
        ],
        { width: ui.width, style: ui.dim, cut: true, even: true },
      ),
      "",
      ...(multiplayer ? [wrap(soloWords, ui.width, "", { cut: true, even: true }), ""] : []),
      wrap(waysOn, ui.width, "", { cut: true, even: true }),
      ...nextBlock(steps, ui),
    ].join("\n"),
  };
}

const solo = (multiplayer) => (multiplayer ? { multiplayer: { played: "solo", message: soloWords } } : {});

export async function test({ flags, out }) {
  const started = Date.now();
  const root = process.cwd();
  const seconds = flags.seconds === undefined ? 5 : Number(flags.seconds);
  if (!(seconds > 0 && seconds <= 300)) throw usageError(`--seconds is a number more than 0 and at most 300, not "${flags.seconds}".`);
  const build = buildFolder(root, flags);
  const { files, warnings, left } = await buildContents(root, build);
  const noGame = noGameIn(root, build, files, "test");
  if (noGame) throw noGame;
  for (const warning of warnings) out.note(`${out.logUi.color ? out.logUi.bold(out.logUi.warn("!")) : "!"} Skipped: ${printable(warning.message)}`);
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
  const chrome = findChrome(out.env);
  if (!chrome) return withoutChrome({ out, errors, warnings, bundle, writeReport, multiplayer });
  const interrupt = new AbortController();
  const checked = [];
  const stopWords = () => (checked.length ? `checked at ${checked.join(" and ")} only` : "nothing was checked");
  const onSignal = (signal) => interrupt.abort(cliError("INTERRUPTED", `test was stopped (${signal}); ${stopWords()}.`, "Run nimblefox test again.", exitCodes.interrupted, { retryable: true }));
  out.stopNote = `Stopped; ${stopWords()}. Run ${out.rerun?.() ?? "nimblefox test"} again.`;
  for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, onSignal);
  let dev, launching, browser, gameOrigin;
  const shown = [];
  try {
    dev = await unlessAborted(startDev({ root, build, port: 0 }), interrupt.signal);
    gameOrigin = new URL(dev.gameUrl).origin;
    const origins = [new URL(dev.url).origin, gameOrigin];
    out.status("Starting Chrome");
    launching = launchChrome(chrome);
    try {
      browser = await unlessAborted(launching, interrupt.signal);
    } catch (failure) {
      if (interrupt.signal.aborted) throw failure;
      throw cliError("CHROME_FAILED", `${chrome} couldn't be started: ${failure.message}.`, "Check that it runs (try it with --version), install Google Chrome or Chromium, or set NIMBLEFOX_CHROME to another binary.", exitCodes.validation);
    }
    out.lap();
    out.head(`Testing ${out.logUi.bold(printable(basename(build) || build))} in ${browserName(browser.version)}`, `· ${seconds} s at each size`);
    await stateFolder(root);
    for (const viewport of viewports) {
      const name = viewport.name.replace("x", "×");
      out.status(`Running at ${name}`);
      const result = await unlessAborted(runViewport(browser, viewport, { url: dev.url, origins, seconds, folder: dev.gameUrl, have: new Set(files.map((file) => file.path)) }), interrupt.signal);
      const screenshot = `.nimblefox/screenshot-${viewport.name}.png`;
      await writeFile(join(root, screenshot), result.screenshot);
      errors.push(...result.errors);
      shown.push({ ...viewport, screenshot });
      out.step(name, { failed: result.errors.length > 0 });
      checked.push(name);
      out.stopNote = `Stopped; ${stopWords()}. Run ${out.rerun?.() ?? "nimblefox test"} again.`;
    }
    out.stopNote = undefined;
    out.space();
  } catch (failure) {
    throw interrupt.signal.aborted ? interrupt.signal.reason : failure;
  } finally {
    browser ??= await launching?.catch(() => undefined);
    await browser?.close();
    await dev?.close();
    for (const signal of ["SIGINT", "SIGTERM"]) process.off(signal, onSignal);
  }
  const report = { ok: errors.length === 0, errors, warnings, bundle, viewports: shown, seconds, chrome: browser?.version, ...solo(multiplayer) };
  await writeReport(report);
  if (errors.length) {
    const failure = new CliError(errors[0], exitCodes.validation);
    failure.extra = { errors, warnings, report: ".nimblefox/report.json" };
    if (!out.json) failure.shown = { located: await locate(errors[0].where, { root, build, files, gameOrigin }) };
    throw failure;
  }
  return {
    json: { report: ".nimblefox/report.json", errors: [], warnings, bundle, viewports: shown, ...solo(multiplayer) },
    human: [
      out.ui.live && out.logUi.live
        ? `${out.ui.ok} Passed in ${out.total(Date.now() - started)} · no console errors`
        : `${out.ui.ok} Passed: no errors at ${viewports.map((v) => v.name.replace("x", "×")).join(" and ")}, ${seconds} s each`,
      rows(
        [
          ["Files", `${bundle.files} ${bundle.files === 1 ? "file" : "files"}, ${size(bundle.bytes)}, all pass the server's checks`],
          ["Report", ".nimblefox/report.json"],
          ...shown.map((v, index) => [index ? "" : "Shots", v.screenshot]),
        ],
        { width: out.ui.width, style: out.ui.dim, stack: Math.max(0, ...shown.map((v) => v.screenshot.length)) },
      ),
      ...(multiplayer ? ["", wrap(soloWords, out.ui.width, "", { cut: true, even: true })] : []),
    ].join("\n"),
  };
}
