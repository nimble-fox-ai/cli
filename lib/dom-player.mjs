import * as buffer from "node:buffer";
import * as childProcess from "node:child_process";
import * as crypto from "node:crypto";
import dgram from "node:dgram";
import dns from "node:dns";
import * as events from "node:events";
import * as fs from "node:fs";
import { readFileSync } from "node:fs";
import * as http from "node:http";
import * as https from "node:https";
import net from "node:net";
import * as path from "node:path";
import * as perfHooks from "node:perf_hooks";
import { performance } from "node:perf_hooks";
import * as querystring from "node:querystring";
import * as stream from "node:stream";
import * as streamWeb from "node:stream/web";
import * as tls from "node:tls";
import * as url from "node:url";
import * as util from "node:util";
import * as vm from "node:vm";
import * as zlib from "node:zlib";

const now = () => performance.timeOrigin + performance.now();
const tell = (message) => {
  try {
    process.send?.(message);
  } catch {}
};


const rooms = new Set();
const loopback = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);
const external = new Set();
const refuse = (address) => {
  if (external.has(`- ${address}`)) return;
  external.add(`- ${address}`);
  tell({ event: "external", address, at: now() });
};
const connect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...args) {
  const first = Array.isArray(args[0]) ? args[0][0] : args[0];
  const options = first !== null && typeof first === "object" ? first : /^\d+$/.test(String(first)) ? { port: first, host: typeof args[1] === "string" ? args[1] : undefined } : { path: first };
  const host = String(options.host ?? "localhost");
  const port = String(options.port ?? "");
  const path = options.path ?? undefined;
  if (path === undefined && loopback.has(host) && rooms.has(port)) {
    const denied = (error) => error?.code === "ERR_ACCESS_DENIED" && tell({ event: "denied", message: `Node's permission model refused the stand-in's connection to the local rooms (${host}:${port}): ${error.message}` });
    this.once("error", denied);
    try {
      return connect.apply(this, args);
    } catch (error) {
      denied(error);
      throw error;
    }
  }
  const address = path !== undefined ? String(path) : `${host}:${port}`;
  refuse(address);
  process.nextTick(() => this.destroy(Object.assign(new Error(`connect ECONNREFUSED ${address}: the stand-in reaches only the local rooms`), { code: "ECONNREFUSED" })));
  return this;
};
const notFound = (hostname) => Object.assign(new Error(`getaddrinfo ENOTFOUND ${hostname}: the stand-in resolves only localhost`), { code: "ENOTFOUND", hostname });
const lookup = dns.lookup;
dns.lookup = function (hostname, options, callback) {
  if (hostname === "localhost") return lookup.call(this, hostname, options, callback);
  const done = typeof options === "function" ? options : callback;
  process.nextTick(() => done?.(notFound(hostname)));
  return {};
};
const lookupPromise = dns.promises.lookup;
dns.promises.lookup = function (hostname, options) {
  return hostname === "localhost" ? lookupPromise.call(this, hostname, options) : Promise.reject(notFound(hostname));
};
for (const api of [dns, dns.promises])
  for (const name of Object.keys(api))
    if (/^(resolve|reverse)/.test(name) && typeof api[name] === "function")
      api[name] = function (hostname, ...rest) {
        refuse(`dns ${hostname}`);
        const done = rest.find((each) => typeof each === "function");
        if (api === dns.promises) return Promise.reject(notFound(hostname));
        process.nextTick(() => done?.(notFound(hostname)));
        return {};
      };
for (const api of [dns, dns.promises])
  api.Resolver = class Resolver {
    constructor() {
      refuse("dns resolver");
      throw Object.assign(new Error("the stand-in makes no DNS resolver of its own"), { code: "ECONNREFUSED" });
    }
  };
for (const name of ["bind", "connect", "send"]) {
  dgram.Socket.prototype[name] = function (...args) {
    const rest = name === "send" ? args.slice(1) : args;
    const options = rest[0] !== null && typeof rest[0] === "object" ? rest[0] : {};
    const at = rest.findIndex((each) => typeof each === "string");
    const host = options.address ?? (at >= 0 ? rest[at] : undefined);
    const port = options.port ?? (at >= 0 ? rest.slice(0, at) : rest).filter((each) => typeof each === "number").at(-1);
    refuse(`udp ${host ?? "localhost"}:${port ?? ""}`);
    throw Object.assign(new Error("the stand-in sends and takes no UDP"), { code: "ECONNREFUSED" });
  };
}


const inerts = new WeakSet();
const inert = () => {
  const value = new Proxy(function () {}, {
    get: (_, key) => (key === Symbol.toPrimitive ? () => 0 : key === "then" || key === "canvas" ? undefined : inert()),
    apply: () => inert(),
    construct: () => inert(),
    set: () => true,
  });
  inerts.add(value);
  return value;
};

function inRealm(to, data) {
  if (data === undefined || data === null) return data;
  if (Object.prototype.toString.call(data) === "[object ArrayBuffer]") {
    const copy = new to.ArrayBuffer(data.byteLength);
    new to.Uint8Array(copy).set(new Uint8Array(data));
    return copy;
  }
  if (ArrayBuffer.isView(data)) {
    const copy = new to.Uint8Array(data.byteLength);
    copy.set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
    return copy;
  }
  return to.JSON.parse(JSON.stringify(data));
}
const shown = (data) =>
  Object.prototype.toString.call(data) === "[object ArrayBuffer]" || ArrayBuffer.isView(data) ? { type: "binary", bytes: data.byteLength } : JSON.parse(JSON.stringify(data ?? null));

const players = new Map();
function whose(window) {
  for (const [player, each] of players) {
    const top = each.page.mainFrame;
    if (top.window === window) return { player, frame: "page" };
    for (const frames = [...top.childFrames]; frames.length; ) {
      const frame = frames.pop();
      if (frame.window === window) return { player, frame: "game", nested: frame.parentFrame !== top };
      frames.push(...frame.childFrames);
    }
  }
  return undefined;
}

const portState = new WeakMap();
class Port {
  onmessage = null;
  constructor(tag, window) {
    portState.set(this, { tag, other: null, realm: window, made: window, room: false, listeners: new Set(), closed: false });
  }
  postMessage(data) {
    const own = portState.get(this);
    const to = own?.other;
    const their = to && portState.get(to);
    if (!own || own.closed || !their || their.closed) return;
    const owner = own.room ? whose(own.made) : undefined;
    if (owner?.frame === "page") tell({ event: "port", player: owner.player, at: now(), dir: own.tag === "page" ? "down" : "up", data: shown(data) });
    setTimeout(() => {
      if (their.closed) return;
      const event = { data: inRealm(their.realm, data), ports: [], target: to, currentTarget: to };
      to.onmessage?.(event);
      for (const listener of their.listeners) listener(event);
    }, 0);
  }
  addEventListener(type, listener) {
    if (type === "message" && typeof listener === "function") portState.get(this)?.listeners.add(listener);
  }
  removeEventListener(type, listener) {
    portState.get(this)?.listeners.delete(listener);
  }
  start() {}
  close() {
    const own = portState.get(this);
    if (own) own.closed = true;
  }
}
Object.freeze(Port.prototype);
Object.freeze(Port);
function channelFor(window) {
  const MessageChannel = class MessageChannel {
    port1 = new Port("page", window);
    port2 = new Port("game", window);
    constructor() {
      portState.get(this.port1).other = this.port2;
      portState.get(this.port2).other = this.port1;
    }
  };
  Object.freeze(MessageChannel.prototype);
  return Object.freeze(MessageChannel);
}
function deliver(to, message, { origin, source, transfer, room = false }) {
  const handed = (Array.isArray(transfer) ? transfer : transfer?.transfer ?? []).filter((port) => portState.has(port));
  for (const port of handed) {
    const state = portState.get(port);
    state.realm = to;
    if (room && whose(state.made)?.frame === "page") state.room = portState.get(state.other).room = true;
  }
  const data = inRealm(to, message);
  setTimeout(() => {
    if (to.closed) return;
    const event = new to.MessageEvent("message", { data, origin, source, ports: handed });
    Object.defineProperty(event, "isTrusted", { value: true });
    to.dispatchEvent(event);
  }, 0);
}

let hd, browser, version;

function allowed(window, url) {
  const owner = whose(window);
  if (!owner) return false;
  const { base, origin } = players.get(owner.player);
  if (/^(data|blob|about):/.test(url)) return true;
  return owner.frame === "game" ? url.startsWith(base) : url.startsWith(`${origin}/`);
}
function refused(window, url) {
  if (allowed(window, url)) return false;
  const owner = whose(window);
  const key = `${owner?.player ?? "-"} ${url}`;
  if (!external.has(key)) {
    external.add(key);
    if (owner) tell({ event: "external", player: owner.player, url, at: now() });
    else tell({ event: "stray", message: `Refused ${url}, asked by a window that is no player's page or game.` });
  }
  return true;
}

const placeOf = (stack, base) => {
  for (const line of String(stack ?? "").split("\n")) {
    const match = /(https?:\/\/[^\s()]+):(\d+):(\d+)/.exec(line);
    if (match && match[1].startsWith(base)) return { url: match[1], line: Number(match[2]), column: Number(match[3]) };
  }
  return undefined;
};
const text = (value) => {
  if (value && typeof value === "object" && typeof value.message === "string") return `${value.name ?? "Error"}: ${value.message}`;
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
};
function consoleFor(player) {
  const quiet = () => {};
  const error = (...args) => {
    const { base } = players.get(player) ?? {};
    if (!base) return;
    const called = placeOf(new Error().stack, base);
    if (called) return tell({ event: "error", player, code: "CONSOLE_ERROR", message: `console.error: ${args.map(text).join(" ")}`.slice(0, 2000), where: called, at: now() });
    const thrown = args.find((arg) => arg && typeof arg === "object" && typeof arg.stack === "string" && placeOf(arg.stack, base));
    if (thrown) tell({ event: "error", player, code: "UNCAUGHT_EXCEPTION", message: String(thrown.stack).split("\n").slice(0, 6).join("\n"), where: placeOf(thrown.stack, base), at: now() });
  };
  return new Proxy({ error }, { get: (target, key) => target[key] ?? quiet });
}

async function start() {
  hd = await import("./headless-dom.mjs");
  version = /^\/\*! happy-dom (\d+\.\d+\.\d+) /.exec(readFileSync(new URL("./headless-dom.mjs", import.meta.url), "latin1").slice(0, 200))?.[1];
  if (!version || typeof hd.Browser !== "function") throw new Error("headless-dom.mjs isn't happy-dom's bundle");
  const { BrowserWindow, CrossOriginBrowserWindow, HTMLCanvasElement } = hd;
  HTMLCanvasElement.prototype.getContext = function (kind) {
    return kind === "2d" || /webgl/.test(String(kind)) || kind === "bitmaprenderer" ? inert() : null;
  };
  BrowserWindow.prototype.requestAnimationFrame = function (callback) {
    return this.setTimeout(() => callback(this.performance.now()), 16);
  };
  BrowserWindow.prototype.cancelAnimationFrame = function (id) {
    this.clearTimeout(id);
  };
  const channels = new WeakMap();
  Object.defineProperty(BrowserWindow.prototype, "MessageChannel", {
    configurable: true,
    get() {
      if (!channels.has(this)) channels.set(this, channelFor(this));
      return channels.get(this);
    },
  });
  for (const name of ["AudioContext", "webkitAudioContext", "OfflineAudioContext"])
    if (!(name in BrowserWindow.prototype)) Object.defineProperty(BrowserWindow.prototype, name, { configurable: true, get: () => inert() });
  const sockets = new WeakMap();
  Object.defineProperty(BrowserWindow.prototype, "WebSocket", {
    configurable: true,
    get() {
      return sockets.get(this);
    },
    set(Native) {
      const window = this;
      const Guarded = class WebSocket extends Native {
        constructor(url, protocols) {
          const address = new URL(String(url), window.location.href);
          const http = address.href.replace(/^ws/, "http");
          if (refused(window, http)) throw new window.DOMException(`The game may connect only to its own files, not ${address.href}.`, "SecurityError");
          super(url, protocols);
        }
      };
      sockets.set(this, Guarded);
    },
  });
  const views = new WeakMap();
  const viewOf = (pageWindow) => {
    if (!views.has(pageWindow)) views.set(pageWindow, new CrossOriginBrowserWindow(pageWindow));
    return views.get(pageWindow);
  };
  let slots;
  const fence = (window) => {
    const owner = whose(window);
    if (owner?.frame === "page") {
      const { identity } = players.get(owner.player);
      if (identity) window.sessionStorage.setItem("nf-dev-rooms:player", identity);
      return;
    }
    if (owner?.frame !== "game") return;
    slots ??= Object.fromEntries(["top", "parent"].map((name) => [name, Object.getOwnPropertySymbols(window).find((symbol) => symbol.description === name)]));
    if (!slots.top || !slots.parent) throw new Error("happy-dom's window has no top and parent slots to fence");
    const pageWindow = players.get(owner.player).page.mainFrame.window;
    window[slots.top] = viewOf(pageWindow);
    if (!owner.nested || window[slots.parent] === pageWindow) window[slots.parent] = viewOf(pageWindow);
  };
  Object.defineProperty(BrowserWindow.prototype, "frameElement", { configurable: true, get: () => null });
  BrowserWindow.prototype.open = function (url) {
    let address = "about:blank";
    try {
      if (url !== undefined && String(url) !== "") address = new URL(String(url), this.location.href).href;
    } catch {}
    refused(this, address);
    if (!/^about:/.test(address) && allowed(this, address)) tell({ event: "stray", message: `The game's window.open(${address}) was refused: its frame opens no popup.` });
    return null;
  };
  BrowserWindow.prototype.postMessage = function (message, targetOrigin, transfer) {
    const owner = whose(this);
    if (!owner) return;
    const { page } = players.get(owner.player);
    const pageWindow = page.mainFrame.window;
    const gameWindow = page.mainFrame.childFrames[0]?.window;
    if (owner.frame === "page") deliver(this, message, { origin: "null", source: gameWindow ?? null, transfer });
    else deliver(this, message, { origin: pageWindow.location.origin, source: viewOf(pageWindow), transfer, room: !owner.nested });
  };
  for (const name of ["MessageChannel", "WebSocket", "frameElement", "postMessage", "open"]) {
    const own = Object.getOwnPropertyDescriptor(BrowserWindow.prototype, name);
    if (own) Object.defineProperty(BrowserWindow.prototype, name, { ...own, configurable: false, ...("value" in own ? { writable: false } : {}) });
  }
  const response = (window, url) => new window.Response(`Refused: the game may load only its own files, not ${url}.`, { status: 403, statusText: "Refused" });
  await freezeShared();
  browser = new hd.Browser({
    settings: {
      enableJavaScriptEvaluation: true,
      enableIframePageLoading: true,
      suppressInsecureJavaScriptEnvironmentWarning: true,
      suppressCodeGenerationFromStringsWarning: true,
      errorCapture: "processLevel",
      navigation: { disableMainFrameNavigation: false, beforeContentCallback: fence },
      fetch: {
        interceptor: {
          beforeAsyncRequest: async ({ request, window }) => (refused(window, request.url) ? response(window, request.url) : undefined),
          beforeSyncRequest: ({ request, window }) =>
            refused(window, request.url) ? { status: 403, statusText: "Refused", ok: false, url: request.url, redirected: false, headers: new window.Headers(), body: Buffer.from("Refused") } : undefined,
          afterAsyncResponse: async ({ request, response: answer, window }) => {
            const owner = whose(window);
            if (owner?.frame === "game" && answer.status >= 400 && answer.status !== 403 && request.url.startsWith(players.get(owner.player).base))
              tell({ event: "error", player: owner.player, code: "REQUEST_FAILED", message: `${request.url} answered ${answer.status}.`, where: { url: request.url, status: answer.status }, at: now() });
            return undefined;
          },
        },
      },
    },
  });
  return { version };
}

function fix(object) {
  for (const key of Reflect.ownKeys(object)) {
    const own = Object.getOwnPropertyDescriptor(object, key);
    if (!own.configurable) continue;
    if (!("value" in own) || !own.writable) {
      Object.defineProperty(object, key, { ...own, configurable: false });
      continue;
    }
    const { value } = own;
    Object.defineProperty(object, key, {
      enumerable: own.enumerable,
      configurable: false,
      get() {
        return value;
      },
      set(next) {
        if (this === object) throw new TypeError(`Cannot assign to read only property '${String(key)}': the stand-in's shared DOM classes are fixed`);
        Object.defineProperty(this, key, { value: next, writable: true, enumerable: true, configurable: true });
      },
    });
  }
  Object.preventExtensions(object);
}
async function freezeShared() {
  const node = new Set();
  const keep = (value) => {
    for (let each = value; each && (typeof each === "object" || typeof each === "function") && !node.has(each); each = Object.getPrototypeOf(each)) {
      node.add(each);
      if (typeof each === "function" && each.prototype) keep(each.prototype);
    }
  };
  for (const name of Object.getOwnPropertyNames(globalThis)) {
    try {
      keep(globalThis[name]);
    } catch {}
  }
  for (const loaded of [buffer, childProcess, crypto, dgram, dns, events, fs, http, https, net, path, perfHooks, querystring, stream, streamWeb, tls, url, util, vm, zlib])
    for (const value of Object.values(loaded.default ?? {}).concat(Object.values(loaded))) keep(value);
  for (const each of [function* () {}, async function () {}, async function* () {}, [][Symbol.iterator](), new Map().entries(), new Set().values(), ""[Symbol.iterator](), /x/[Symbol.matchAll](""), performance.nodeTiming]) keep(each);
  const ours = (value) => {
    let each = value;
    while (Object.getPrototypeOf(each)) each = Object.getPrototypeOf(each);
    return each === Object.prototype;
  };
  const shared = new Set();
  const share = (value) => {
    for (let each = value; each && !node.has(each) && !shared.has(each) && !inerts.has(each) && ours(each); each = Object.getPrototypeOf(each)) {
      shared.add(each);
      if (typeof each === "function" && each.prototype) share(each.prototype);
      const made = Object.getOwnPropertyDescriptor(each, "constructor")?.value;
      if (typeof made === "function") share(made);
    }
  };
  for (const value of Object.values(hd)) if (typeof value === "function") share(value);
  const windowProto = hd.BrowserWindow.prototype;
  const bindMethods = Object.getOwnPropertySymbols(windowProto).find((symbol) => symbol.description === "bindMethods");
  if (!bindMethods) throw new Error("happy-dom's window has no bindMethods to fix");
  const copied = [windowProto, Object.getPrototypeOf(windowProto)].map((each) => Object.entries(Object.getOwnPropertyDescriptors(each)));
  Object.defineProperty(windowProto, bindMethods, {
    value() {
      for (const descriptors of copied)
        for (const [key, own] of descriptors) {
          if (own.get || own.set) Object.defineProperty(this, key, { ...own, get: own.get?.bind(this), set: own.set?.bind(this) });
          else if (key !== "constructor" && typeof own.value === "function" && !String(own.value).startsWith("class "))
            Object.defineProperty(this, key, { ...own, value: own.value.bind(this) });
        }
    },
  });
  const walker = new hd.Browser({ settings: { enableJavaScriptEvaluation: false, enableIframePageLoading: true, suppressInsecureJavaScriptEnvironmentWarning: true } });
  try {
    const page = walker.newPage();
    await page.goto("about:blank").catch(() => {});
    const tags = ["div", "span", "p", "a", "button", "input", "select", "textarea", "form", "label", "img", "canvas", "video", "audio", "iframe", "script", "style", "link", "template", "slot", "table", "ul", "li", "dialog", "meta", "svg"];
    page.mainFrame.document.write(`<!doctype html><html><head><title>x</title></head><body>${tags.map((tag) => `<${tag}></${tag}>`).join("")}</body></html>`);
    await page.waitUntilComplete().catch(() => {});
    const roots = [];
    for (const frame of [page.mainFrame, ...page.mainFrame.childFrames]) {
      const { window } = frame;
      const { document } = window;
      roots.push(window, document, document.documentElement, document.body, document.head, ...document.querySelectorAll("*"), document.createElementNS("http://www.w3.org/2000/svg", "rect"));
      const made = [
        () => new window.Event("x"), () => new window.CustomEvent("x"), () => new window.KeyboardEvent("keydown"), () => new window.PointerEvent("pointermove"), () => new window.MouseEvent("click"), () => new window.MessageEvent("message"),
        () => document.createTextNode("x"), () => document.createComment("x"), () => document.createDocumentFragment(), () => document.createRange(), () => document.createTreeWalker(document), () => window.getSelection(),
        () => new window.XMLHttpRequest(), () => new window.Request("http://localhost/"), () => new window.Response(""), () => new window.Headers(), () => new window.FormData(), () => new window.Blob([]), () => new window.File([], "x"),
        () => new window.URL("http://localhost/"), () => new window.URLSearchParams(), () => new window.AbortController(), () => new window.MutationObserver(() => {}), () => new window.ResizeObserver(() => {}), () => new window.IntersectionObserver(() => {}),
        () => new window.DOMParser(), () => new window.Image(), () => new window.Audio(), () => new window.FileReader(), () => new window.TextEncoder(), () => window.getComputedStyle(document.body), () => window.matchMedia("(min-width: 1px)"),
        () => new window.CSSStyleSheet(), () => document.styleSheets, () => document.body.style, () => document.body.classList, () => document.body.dataset, () => document.body.attributes, () => document.body.getBoundingClientRect(),
        () => window.location, () => window.history, () => window.navigator, () => window.localStorage, () => window.sessionStorage, () => window.performance, () => window.screen, () => window.customElements, () => window.crypto, () => window.document.fonts,
      ];
      for (const make of made) {
        try {
          roots.push(make());
        } catch {}
      }
    }
    const seen = new Set();
    for (let queue = roots, at = 0; at < queue.length && seen.size < 100_000; at++) {
      const value = queue[at];
      if (value === null || (typeof value !== "object" && typeof value !== "function") || seen.has(value) || inerts.has(value)) continue;
      seen.add(value);
      share(Object.getPrototypeOf(value));
      if (typeof value === "function") share(value);
      for (let each = value; each; each = Object.getPrototypeOf(each)) {
        let keys = [];
        try {
          keys = Reflect.ownKeys(each);
        } catch {}
        for (const key of keys) {
          let found;
          try {
            const own = Object.getOwnPropertyDescriptor(each, key);
            found = own && ("value" in own ? own.value : own.get?.call(value));
          } catch {
            continue;
          }
          if (found !== null && (typeof found === "object" || typeof found === "function") && !seen.has(found)) queue.push(found);
        }
      }
    }
  } finally {
    await walker.close().catch(() => {});
  }
  for (const each of shared) fix(each);
  return shared.size;
}


const pageOf = (player) => {
  const each = players.get(player);
  if (!each) throw new Error(`no player ${player}`);
  return each.page;
};
const gameWindow = (player) => pageOf(player).mainFrame.childFrames[0]?.window;
const buttonSelector = "button, [role=button], input[type=button], input[type=submit]";
function visible(element) {
  for (let each = element; each && each.nodeType === 1; each = each.parentElement) {
    if (each.hidden || each.getAttribute?.("aria-hidden") === "true") return false;
    const style = each.ownerDocument.defaultView.getComputedStyle(each);
    if (style.display === "none" || style.visibility === "hidden") return false;
  }
  return !element.disabled;
}
const label = (element) => (element.textContent || element.value || element.getAttribute("aria-label") || "").replace(/\s+/g, " ").trim();
const shownButtons = (player) => {
  const document = gameWindow(player)?.document;
  return document ? [...document.querySelectorAll(buttonSelector)].filter(visible) : [];
};

const keys = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "a", "d", "w", "s", " "];
const codeOf = (key) => (key === " " ? "Space" : key.length === 1 ? `Key${key.toUpperCase()}` : key);

const ops = {
  start,
  async open({ player, url, base, identity }) {
    rooms.add(new URL(url).port);
    const page = browser.newIncognitoContext().newPage();
    players.set(player, { page, base, origin: new URL(url).origin, identity });
    page.console = consoleFor(player);
    const opened = now();
    page.goto(url).catch(() => {});
    return { opened };
  },
  buttons: ({ player }) => shownButtons(player).map(label),
  press({ player, button }) {
    const element = shownButtons(player).find((each) => label(each) === button);
    if (!element) return false;
    const window = element.ownerDocument.defaultView;
    for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup"])
      element.dispatchEvent(new (type.startsWith("pointer") ? window.PointerEvent : window.MouseEvent)(type, { bubbles: true, cancelable: true, button: 0 }));
    element.click();
    return true;
  },
  input({ player }) {
    const window = gameWindow(player);
    if (!window) return false;
    const document = window.document;
    const key = keys[Math.floor(Math.random() * keys.length)];
    const target = document.activeElement ?? document.body ?? document;
    const init = { key, code: codeOf(key), bubbles: true, cancelable: true };
    target.dispatchEvent(new window.KeyboardEvent("keydown", init));
    setTimeout(() => target.dispatchEvent(new window.KeyboardEvent("keyup", init)), 120);
    const canvas = document.querySelector("canvas") ?? document.body;
    const at = { clientX: Math.round(Math.random() * 300), clientY: Math.round(Math.random() * 300), bubbles: true };
    canvas?.dispatchEvent(new window.PointerEvent("pointermove", at));
    canvas?.dispatchEvent(new window.MouseEvent("mousemove", at));
    return true;
  },
  async close({ player }) {
    const page = players.get(player)?.page;
    players.delete(player);
    await page?.close().catch(() => {});
    return true;
  },
  async stop() {
    for (const player of [...players.keys()]) await ops.close({ player });
    await browser?.close().catch(() => {});
    return true;
  },
};

process.on("message", async (message) => {
  if (!message || typeof message !== "object" || !Object.hasOwn(ops, message.op)) return;
  try {
    tell({ id: message.id, value: (await ops[message.op](message.args ?? {})) ?? null });
  } catch (error) {
    tell({ id: message.id, error: { message: String(error?.message ?? error), stack: String(error?.stack ?? "") } });
  }
});
process.on("SIGINT", () => {});
process.on("disconnect", () => process.exit(0));
process.on("uncaughtException", (error) => tell({ event: "stray", message: String(error?.stack ?? error).slice(0, 2000) }));
process.on("unhandledRejection", (error) => tell({ event: "stray", message: String(error?.stack ?? error).slice(0, 2000) }));
