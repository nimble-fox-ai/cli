
const tapBinding = "__nimblefoxPlayers";
const tap = `(() => {
  const report = globalThis[${JSON.stringify(tapBinding)}];
  try { delete globalThis[${JSON.stringify(tapBinding)}]; } catch {}
  if (window !== top || typeof report !== "function" || typeof MessageChannel !== "function") return;
  const Native = MessageChannel;
  const now = () => performance.timeOrigin + performance.now();
  const tell = (dir, data) => {
    try {
      const shown = data instanceof ArrayBuffer || ArrayBuffer.isView(data) ? { type: "binary", bytes: data.byteLength } : data;
      report(JSON.stringify({ dir, at: now(), data: shown }));
    } catch {}
  };
  const Tapped = function MessageChannel() {
    const channel = new Native();
    const post = channel.port1.postMessage;
    channel.port1.postMessage = function (data, transfer) { tell("down", data); return post.call(this, data, transfer); };
    channel.port1.addEventListener("message", (event) => tell("up", event.data));
    return channel;
  };
  Tapped.prototype = Native.prototype;
  globalThis.MessageChannel = Tapped;
})();`;

const seedIdentity = (identity) => `(() => {
  if (window !== top) return;
  try { sessionStorage.setItem("nf-dev-rooms:player", ${JSON.stringify(identity)}); } catch {}
})();`;

const buttonsScript = `(() => {
  const shown = (element) => {
    for (let each = element; each && each.nodeType === 1; each = each.parentElement) {
      if (each.hidden || each.getAttribute("aria-hidden") === "true") return false;
      const style = getComputedStyle(each);
      if (style.display === "none" || style.visibility === "hidden") return false;
    }
    const box = element.getBoundingClientRect();
    return !element.disabled && box.width > 0 && box.height > 0;
  };
  return [...document.querySelectorAll("button, [role=button], input[type=button], input[type=submit]")].filter(shown).map((element) => {
    element.scrollIntoView({ block: "nearest", inline: "nearest" });
    const box = element.getBoundingClientRect();
    return { text: (element.textContent || element.value || element.getAttribute("aria-label") || "").replace(/\\s+/g, " ").trim(), x: box.left + box.width / 2, y: box.top + box.height / 2 };
  });
})()`;

const keys = [
  ["ArrowLeft", "ArrowLeft", 37], ["ArrowRight", "ArrowRight", 39], ["ArrowUp", "ArrowUp", 38], ["ArrowDown", "ArrowDown", 40],
  ["a", "KeyA", 65], ["d", "KeyD", 68], ["w", "KeyW", 87], ["s", "KeyS", 83], [" ", "Space", 32],
];
const size = { width: 1280, height: 800 };

export function chromeBackend(browser, name) {
  const { send } = browser;
  const players = new Set();
  const quiet = (method, params, session) => send(method, params, session).catch(() => undefined);
  return {
    mode: "chrome",
    browser: name,
    stray: [],
    async open(number, url, base, identity) {
      const player = { number, url, log: [], errors: [], external: [], sessions: new Set(), gameSessions: new Set(), contexts: new Map(), urls: new Map() };
      players.add(player);
      ({ browserContextId: player.context } = await send("Target.createBrowserContext", { disposeOnDetach: true }));
      ({ targetId: player.target } = await send("Target.createTarget", { url: "about:blank", browserContextId: player.context }));
      ({ sessionId: player.session } = await send("Target.attachToTarget", { targetId: player.target, flatten: true }));
      player.sessions.add(player.session);
      const game = (session, frameId) => player.gameSessions.has(session) || (frameId !== undefined && player.mainFrame !== undefined && frameId !== player.mainFrame);
      const gameContext = (session, id) => player.gameSessions.has(session) || player.contexts.get(`${session} ${id}`)?.game === true;
      const findings = new Set();
      const add = (code, message, where) => {
        const key = `${code} ${message} ${where?.url ?? ""}`;
        if (findings.has(key)) return;
        findings.add(key);
        player.errors.push({ code, message, where, at: Date.now() });
      };
      const outside = (address) => {
        if (typeof address !== "string" || /^(data|blob|about|chrome-error):/.test(address) || address.startsWith(base)) return;
        if (player.external.some((each) => each.url === address)) return;
        player.external.push({ url: address, at: Date.now() });
      };
      const place = (frame) => (frame?.url ? { url: frame.url, line: frame.lineNumber + 1, column: frame.columnNumber + 1 } : {});
      const prepare = async (session, isGame) => {
        if (!isGame) await quiet("Runtime.addBinding", { name: tapBinding }, session);
        await Promise.all([quiet("Runtime.enable", {}, session), quiet("Network.enable", {}, session), quiet("Page.enable", {}, session), quiet("Audits.enable", {}, session)]);
        if (!isGame) await quiet("Page.addScriptToEvaluateOnNewDocument", { source: tap }, session);
        await quiet("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: true, flatten: true }, session);
      };
      player.off = browser.on((message) => {
        const session = message.sessionId;
        if (!player.sessions.has(session)) return;
        const params = message.params ?? {};
        switch (message.method) {
          case "Target.attachedToTarget": {
            const child = params.sessionId;
            player.sessions.add(child);
            const isGame = params.targetInfo?.type === "iframe";
            if (isGame) player.gameSessions.add(child);
            prepare(child, isGame).then(() => quiet("Runtime.runIfWaitingForDebugger", {}, child));
            break;
          }
          case "Target.detachedFromTarget":
            player.sessions.delete(params.sessionId);
            player.gameSessions.delete(params.sessionId);
            break;
          case "Page.frameNavigated":
            if (session === player.session && !params.frame?.parentId) player.mainFrame = params.frame.id;
            break;
          case "Runtime.executionContextCreated": {
            const context = params.context ?? {};
            const frameId = context.auxData?.frameId;
            const isGame = game(session, frameId) && context.auxData?.isDefault !== false;
            player.contexts.set(`${session} ${context.id}`, { game: isGame, frameId });
            if (isGame) player.gameContext = { session, id: player.gameSessions.has(session) ? undefined : context.id };
            break;
          }
          case "Runtime.bindingCalled": {
            if (params.name !== tapBinding || session !== player.session) break;
            try {
              const told = JSON.parse(params.payload);
              player.log.push({ at: told.at, dir: told.dir, data: told.data });
            } catch {}
            break;
          }
          case "Runtime.consoleAPICalled":
            if (params.type === "error" && gameContext(session, params.executionContextId)) {
              const text = (params.args ?? []).map((arg) => (arg.value !== undefined ? (typeof arg.value === "string" ? arg.value : JSON.stringify(arg.value)) : arg.description ?? "")).join(" ");
              add("CONSOLE_ERROR", `console.error: ${text}`.slice(0, 2000), place(params.stackTrace?.callFrames?.[0]));
            }
            break;
          case "Runtime.exceptionThrown": {
            const details = params.exceptionDetails ?? {};
            if (!gameContext(session, details.executionContextId)) break;
            const text = details.exception?.description ?? details.exception?.value ?? details.text ?? "Uncaught exception";
            add("UNCAUGHT_EXCEPTION", String(text).split("\n").slice(0, 6).join("\n"), details.url ? { url: details.url, line: details.lineNumber + 1, column: details.columnNumber + 1 } : place(details.stackTrace?.callFrames?.[0]));
            break;
          }
          case "Network.requestWillBeSent":
            if (!game(session, params.frameId)) break;
            player.urls.set(params.requestId, params.request?.url);
            outside(params.request?.url);
            break;
          case "Audits.issueAdded": {
            const blocked = params.issue?.details?.contentSecurityPolicyIssueDetails?.blockedURL;
            if (blocked && game(session, params.issue.details.contentSecurityPolicyIssueDetails.frameAncestor?.frameId ?? (player.gameSessions.has(session) ? "" : player.mainFrame))) outside(blocked);
            break;
          }
          case "Network.responseReceived": {
            const address = player.urls.get(params.requestId);
            if (address?.startsWith(base) && params.response?.status >= 400) add("REQUEST_FAILED", `${address} answered ${params.response.status}.`, { url: address, status: params.response.status });
            break;
          }
          case "Network.loadingFailed": {
            const address = player.urls.get(params.requestId);
            if (address?.startsWith(base) && !params.canceled && !params.blockedReason) add("REQUEST_FAILED", `${address} failed to load: ${params.errorText}.`, { url: address });
            break;
          }
        }
      });
      await prepare(player.session, false);
      if (identity) await quiet("Page.addScriptToEvaluateOnNewDocument", { source: seedIdentity(identity) }, player.session);
      await quiet("Emulation.setDeviceMetricsOverride", { ...size, deviceScaleFactor: 1, mobile: false }, player.session);
      const tree = await quiet("Page.getFrameTree", {}, player.session);
      player.mainFrame = tree?.frameTree?.frame?.id;
      player.openedAt = Date.now();
      await send("Page.navigate", { url }, player.session);
      return player;
    },
    async buttons(player) {
      return (await shownButtons(player)).map((each) => each.text);
    },
    async press(player, text) {
      const button = (await shownButtons(player)).find((each) => each.text === text);
      if (!button) return false;
      const offset = await frameOffset(player);
      const at = { x: button.x + offset.x, y: button.y + offset.y };
      await quiet("Input.dispatchMouseEvent", { type: "mouseMoved", ...at }, player.session);
      await quiet("Input.dispatchMouseEvent", { type: "mousePressed", ...at, button: "left", buttons: 1, clickCount: 1 }, player.session);
      await quiet("Input.dispatchMouseEvent", { type: "mouseReleased", ...at, button: "left", buttons: 0, clickCount: 1 }, player.session);
      return true;
    },
    async input(player) {
      if (!player.focused) {
        player.focused = true;
        await quiet("Runtime.evaluate", { expression: `document.getElementById("game")?.focus()` }, player.session);
      }
      const [key, code, keyCode] = keys[Math.floor(Math.random() * keys.length)];
      const event = { key, code, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode, ...(key.length === 1 ? { text: key } : {}) };
      await quiet("Input.dispatchKeyEvent", { type: key.length === 1 ? "keyDown" : "rawKeyDown", ...event }, player.session);
      setTimeout(() => quiet("Input.dispatchKeyEvent", { type: "keyUp", key, code, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode }, player.session), 120);
      await quiet("Input.dispatchMouseEvent", { type: "mouseMoved", x: 100 + Math.random() * (size.width - 200), y: 100 + Math.random() * (size.height - 200) }, player.session);
      return true;
    },
    async closePlayer(player) {
      if (!players.delete(player)) return;
      player.off?.();
      await quiet("Target.closeTarget", { targetId: player.target });
      await quiet("Target.disposeBrowserContext", { browserContextId: player.context });
    },
    async close() {
      for (const player of [...players]) await this.closePlayer(player);
    },
  };

  async function inGame(player, expression) {
    const context = player.gameContext;
    if (!context) return undefined;
    const answer = await quiet("Runtime.evaluate", { expression, returnByValue: true, ...(context.id !== undefined ? { contextId: context.id } : {}) }, context.session);
    return answer?.result?.value;
  }
  async function shownButtons(player) {
    return (await inGame(player, buttonsScript)) ?? [];
  }
  async function frameOffset(player) {
    const answer = await quiet("Runtime.evaluate", { expression: `(() => { const box = document.getElementById("game")?.getBoundingClientRect(); return box ? { x: box.left, y: box.top } : { x: 0, y: 0 }; })()`, returnByValue: true }, player.session);
    return answer?.result?.value ?? { x: 0, y: 0 };
  }
}
