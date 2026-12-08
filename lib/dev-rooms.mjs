/*! ws 8.22.2 (https://github.com/websockets/ws) | MIT License
* Copyright (c) 2011 Einar Otto Stangvik <einaros@gmail.com>
* Copyright (c) 2013 Arnout Kazemier and contributors
* Copyright (c) 2016 Luigi Pinca and contributors
*
* Permission is hereby granted, free of charge, to any person obtaining a copy of
* this software and associated documentation files (the "Software"), to deal in
* the Software without restriction, including without limitation the rights to
* use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of
* the Software, and to permit persons to whom the Software is furnished to do so,
* subject to the following conditions:
*
* The above copyright notice and this permission notice shall be included in all
* copies or substantial portions of the Software.
*
* THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
* IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS
* FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
* COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER
* IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN
* CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
*/
import { createRequire } from "node:module";
import { createHmac, generateKeyPairSync, randomBytes, sign, timingSafeEqual, verify } from "node:crypto";
import { closeSync, existsSync, fsyncSync, mkdirSync, mkdtempSync, openSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, unlinkSync, writeFileSync, writeSync } from "node:fs";
import { createServer } from "node:http";
import { createConnection, createServer as createServer$1 } from "node:net";
import { basename, dirname, extname, join, resolve, sep } from "node:path";
import { tmpdir } from "node:os";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __esmMin = (fn, res, err) => () => {
	if (err) throw err[0];
	try {
		return fn && (res = fn(fn = 0)), res;
	} catch (e) {
		throw err = [e], e;
	}
};
var __commonJSMin = (cb, mod) => () => (mod || (cb((mod = { exports: {} }).exports, mod), cb = null), mod.exports);
var __exportAll = (all, no_symbols) => {
	let target = {};
	for (var name in all) __defProp(target, name, {
		get: all[name],
		enumerable: true
	});
	if (!no_symbols) __defProp(target, Symbol.toStringTag, { value: "Module" });
	return target;
};
var __copyProps = (to, from, except, desc) => {
	if (from && typeof from === "object" || typeof from === "function") for (var keys = __getOwnPropNames(from), i = 0, n = keys.length, key; i < n; i++) {
		key = keys[i];
		if (!__hasOwnProp.call(to, key) && key !== except) __defProp(to, key, {
			get: ((k) => from[k]).bind(null, key),
			enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable
		});
	}
	return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(isNodeMode || !mod || !mod.__esModule || !__hasOwnProp.call(mod, "default") ? __defProp(target, "default", {
	value: mod,
	enumerable: true
}) : target, mod));
var __require = (() => createRequire(import.meta.url))();
const MAX_ID = 128;
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;
function text(name, value, max = MAX_ID) {
	if (typeof value !== "string" || value.length === 0 || value.length > max || CONTROL.test(value) || !value.isWellFormed()) throw new TypeError(`${name} must be a string of 1–${max} characters without control characters`);
	return value;
}
const BASE32 = "abcdefghijklmnopqrstuvwxyz234567";
function base32$1(bytes) {
	let out = "";
	let bits = 0;
	let value = 0;
	for (const byte of bytes) {
		value = value << 8 | byte;
		bits += 8;
		while (bits >= 5) {
			out += BASE32[value >>> bits - 5 & 31];
			bits -= 5;
		}
		value &= (1 << bits) - 1;
	}
	if (bits > 0) out += BASE32[value << 5 - bits & 31];
	return out;
}
function gameLabel(key, gameId) {
	const bytes = typeof key === "string" ? Buffer.from(key, "utf8") : key;
	if (!(bytes instanceof Uint8Array) || bytes.length < 32) throw new TypeError(`MP_LABEL_KEY must be at least 32 bytes`);
	return base32$1(createHmac("sha256", bytes).update(text("gameId", gameId), "utf8").digest()).slice(0, 12);
}
const KEY_RE = /^[a-z][a-zA-Z0-9_]{0,23}$/;
function checkMeta(value) {
	if (typeof value !== "object" || value === null || Array.isArray(value)) return {
		ok: false,
		field: "meta"
	};
	const entries = Object.entries(value);
	if (entries.length > 8) return {
		ok: false,
		field: "meta"
	};
	for (const [key, v] of entries) {
		if (!KEY_RE.test(key)) return {
			ok: false,
			field: key
		};
		if (!(typeof v === "boolean" || typeof v === "number" && Number.isFinite(v) || typeof v === "string" && v.length <= 64)) return {
			ok: false,
			field: key
		};
	}
	if (Buffer.byteLength(JSON.stringify(value)) > 1024) return {
		ok: false,
		field: "meta"
	};
	return {
		ok: true,
		meta: Object.fromEntries(entries)
	};
}
function metaMatches(meta, where) {
	return Object.entries(where).every(([key, v]) => Object.hasOwn(meta, key) && meta[key] === v);
}
function listingOrder(a, b) {
	return (a.players >= a.capacity ? 1 : 0) - (b.players >= b.capacity ? 1 : 0) || b.players - a.players || a.createdAt - b.createdAt || (a.roomId < b.roomId ? -1 : a.roomId > b.roomId ? 1 : 0);
}
var SUPPORTED_PROTOCOLS, LIMITS, ERROR_CODES, ARCHITECTURES$1, ROOM_ARCHITECTURES;
var init_constants = __esmMin((() => {
	SUPPORTED_PROTOCOLS = [1];
	LIMITS = {
		roomFrameCapBytes: 65536,
		maxMessageBytes: 16384,
		socialChunkBytes: 16384,
		ghostMaxBytes: 65536,
		snapshotMaxBytes: 262144,
		maxMessagesPerSecond: 60,
		maxInputHz: 60,
		backpressureUnreliableBytes: 65536,
		backpressureReliableBytes: 262144,
		outboundQueueBytes: 262144,
		heartbeatIntervalMs: 2e4,
		pongDeadlineMs: 1e4,
		reconnectMinMs: 250,
		reconnectMaxMs: 1e4,
		seatHeldMs: 12e4,
		ticketLifetimeS: 60,
		clockSkewS: 5,
		reservationGraceS: 5,
		maxReservationsPerPrincipal: 3,
		paletteSize: 12,
		requestTimeoutMs: 1e4
	};
	ERROR_CODES = {
		UNSUPPORTED_PROTOCOL: { retryable: false },
		BAD_REQUEST: { retryable: false },
		NOT_IN_ROOM: { retryable: false },
		TOO_LARGE: { retryable: false },
		RATE_LIMITED: { retryable: true },
		BACKPRESSURE: { retryable: true },
		HOST_ONLY: { retryable: false },
		ROOM_NOT_FOUND: { retryable: false },
		ROOM_FULL: { retryable: false },
		ROOM_STARTED: { retryable: false },
		VERSION_MISMATCH: { retryable: false },
		MODE_UNKNOWN: { retryable: false },
		SIGN_IN_REQUIRED: { retryable: false },
		NOT_ALLOWED: { retryable: false },
		MULTIPLAYER_OFF: { retryable: false },
		GAME_BUDGET: { retryable: false },
		NO_REGION: { retryable: true },
		NETWORK: { retryable: true },
		SERVER_ERROR: { retryable: true },
		SCRIPT_ERROR: { retryable: false },
		KICKED: { retryable: false },
		TIMEOUT: { retryable: true },
		ACCOUNT_EGRESS: { retryable: true },
		BAD_META: { retryable: false },
		SERVER_ASLEEP_RETRY: { retryable: true },
		ALREADY_IN_ROOM: { retryable: false },
		UNSUPPORTED: { retryable: false },
		STATE_FULL: { retryable: false }
	};
	ARCHITECTURES$1 = [
		"none",
		"social",
		"turns-async",
		"turns-live",
		"sync",
		"script",
		"lockstep",
		"world",
		"unity-server"
	];
	ROOM_ARCHITECTURES = [
		"turns-async",
		"turns-live",
		"sync",
		"script",
		"lockstep",
		"world",
		"unity-server"
	];
}));
function isObject$1(v) {
	return typeof v === "object" && v !== null && !Array.isArray(v);
}
function isPlainObject$1(v) {
	if (!isObject$1(v)) return false;
	const proto = Object.getPrototypeOf(v);
	return proto === Object.prototype || proto === null;
}
function isId(v) {
	return typeof v === "string" && ID_RE$2.test(v);
}
function isPid(v) {
	return typeof v === "string" && PID_RE.test(v);
}
function isInt$1(v, min = -Infinity, max = Infinity) {
	return typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
}
function isFiniteNumber(v) {
	return typeof v === "number" && Number.isFinite(v);
}
function charLength(s) {
	let n = 0;
	for (const _ of s) n++;
	return n;
}
function utf8Length(s) {
	return encoder.encode(s).length;
}
function isArrayBuffer(v) {
	return v instanceof ArrayBuffer || Object.prototype.toString.call(v) === "[object ArrayBuffer]";
}
var ID_RE$2, PID_RE, PROTO_KEYS, encoder;
var init_util = __esmMin((() => {
	ID_RE$2 = /^[A-Za-z0-9_:-]{1,64}$/;
	PID_RE = /^[A-Z2-7]{1,22}$/;
	PROTO_KEYS = [
		"__proto__",
		"constructor",
		"prototype"
	];
	encoder = new TextEncoder();
}));
function bad(detail) {
	return {
		ok: false,
		code: "BAD_REQUEST",
		detail
	};
}
function tooLarge(detail) {
	return {
		ok: false,
		code: "TOO_LARGE",
		detail
	};
}
function view(bytes) {
	return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}
function decodeFrame(bytes, options) {
	const down = options.direction === "down";
	const headerBytes = down ? 10 : 8;
	if (bytes.length < headerBytes) return bad("shorter than the header");
	const dv = view(bytes);
	const kind = bytes[0];
	const flags = bytes[1];
	const channel = dv.getUint16(2, true);
	const seq = dv.getUint32(4, true);
	if (kind < 1 || kind > 5) return bad("unknown kind");
	if (flags & ~(7 | (down ? FLAG_JSON : 0))) return bad("unknown flag bit");
	const json = (flags & FLAG_JSON) !== 0;
	if (json && kind !== FRAME_KIND.message && kind !== FRAME_KIND.snapshot) return bad("only down kinds 2 and 4 carry JSON");
	const reliable = (flags & FLAG_RELIABLE) !== 0;
	const latestWins = (flags & FLAG_LATEST_WINS) !== 0;
	if (reliable && latestWins) return bad("reliable and latest-wins together");
	if (reliable && seq === 0) return bad("reliable frames start at seq 1");
	if (!reliable && seq !== 0) return bad("unreliable frames carry seq 0");
	if (!down && kind === FRAME_KIND.snapshot) return bad("snapshots only travel down");
	if (!down && kind !== FRAME_KIND.ack && channel === 0) return bad("channel 0 is reserved");
	if (kind === FRAME_KIND.ack && channel !== 0) return bad("acks travel on channel 0");
	if (bytes.length > LIMITS.roomFrameCapBytes) return tooLarge("over the 64 KiB frame cap");
	const payloadLength = bytes.length - headerBytes;
	if (!down && payloadLength > (options.maxMessageBytes ?? LIMITS.maxMessageBytes)) return tooLarge("over maxMessageBytes");
	const frame = {
		kind,
		reliable,
		latestWins,
		compressed: (flags & FLAG_COMPRESSED) !== 0,
		json,
		channel,
		seq,
		payload: bytes.subarray(headerBytes)
	};
	if (down) frame.from = dv.getUint16(8, true);
	return {
		ok: true,
		frame
	};
}
function encodeFrame(frame, options) {
	const down = options.direction === "down";
	const headerBytes = down ? 10 : 8;
	const { kind, channel, seq, payload } = frame;
	if (!Number.isInteger(kind) || kind < 0 || kind > 255) throw new RangeError("frame kind is not a byte");
	if (!Number.isInteger(channel) || channel < 0 || channel > 65535) throw new RangeError("channel is not a u16");
	if (!Number.isInteger(seq) || seq < 0 || seq > 4294967295) throw new RangeError("seq is not a u32");
	if (!(payload instanceof Uint8Array)) throw new TypeError("payload is not a Uint8Array");
	const from = frame.from;
	if (down && (from === void 0 || !Number.isInteger(from) || from < 0 || from > 65535)) throw new RangeError("down frames need from (u16)");
	const out = new Uint8Array(headerBytes + payload.length);
	const dv = view(out);
	out[0] = kind;
	out[1] = (frame.reliable ? FLAG_RELIABLE : 0) | (frame.latestWins ? FLAG_LATEST_WINS : 0) | (frame.compressed ? FLAG_COMPRESSED : 0) | (frame.json ? FLAG_JSON : 0);
	dv.setUint16(2, channel, true);
	dv.setUint32(4, seq, true);
	if (down) dv.setUint16(8, from, true);
	out.set(payload, headerBytes);
	const check = decodeFrame(out, options);
	if (!check.ok) throw new RangeError(`invalid frame: ${check.code} (${check.detail})`);
	return out;
}
function encodeBatch(frames, options) {
	const cap = options?.cap ?? LIMITS.roomFrameCapBytes;
	const groups = [];
	let current = [];
	let size = 0;
	for (const f of frames) {
		const record = 4 + f.length;
		if (record > cap) return tooLarge("one frame is over the cap");
		if (size + record > cap) {
			groups.push(current);
			current = [];
			size = 0;
		}
		current.push(f);
		size += record;
	}
	if (current.length) groups.push(current);
	return {
		ok: true,
		messages: groups.map((group) => {
			const out = new Uint8Array(group.reduce((n, f) => n + 4 + f.length, 0));
			const dv = view(out);
			let at = 0;
			for (const f of group) {
				dv.setUint32(at, f.length, true);
				out.set(f, at + 4);
				at += 4 + f.length;
			}
			return out;
		})
	};
}
function decodeBatch(message, options) {
	const cap = options?.cap ?? LIMITS.roomFrameCapBytes;
	if (message.length > cap) return tooLarge("message over the cap");
	if (message.length === 0) return bad("empty message");
	const dv = view(message);
	const frames = [];
	let at = 0;
	while (at < message.length) {
		if (at + 4 > message.length) return bad("truncated length");
		const length = dv.getUint32(at, true);
		if (length === 0) return bad("zero-length record");
		if (at + 4 + length > message.length) return bad("truncated record");
		frames.push(message.subarray(at + 4, at + 4 + length));
		at += 4 + length;
	}
	return {
		ok: true,
		frames
	};
}
function decodeText(text, options) {
	const cap = options?.cap ?? LIMITS.roomFrameCapBytes;
	if (text.length * 3 > cap && utf8Length(text) > cap) return tooLarge("text message over the cap");
	let msg;
	try {
		msg = JSON.parse(text);
	} catch {
		return bad("not JSON");
	}
	if (!isObject$1(msg)) return bad("not a JSON object");
	return {
		ok: true,
		msg
	};
}
function parseUpgrade(request, options) {
	const supported = options?.supported ?? SUPPORTED_PROTOCOLS;
	if (request.url.includes("?")) return {
		ok: false,
		code: "ticket_in_query"
	};
	const entries = (typeof request.protocols === "string" ? request.protocols.split(",") : request.protocols).map((p) => p.trim()).filter((p) => p !== "");
	const offers = [];
	const tickets = [];
	for (const entry of entries) {
		const m = OFFER_RE.exec(entry);
		if (m) offers.push(Number(m[1]));
		else tickets.push(entry);
	}
	if (tickets.length === 0) return {
		ok: false,
		code: "no_ticket"
	};
	if (tickets.length > 1) return bad("more than one ticket");
	const common = offers.filter((p) => supported.includes(p));
	if (common.length === 0) return {
		ok: false,
		code: "UNSUPPORTED_PROTOCOL"
	};
	const protocol = Math.max(...common);
	return {
		ok: true,
		protocol,
		subprotocol: `nf-mp-v${protocol}`,
		ticket: tickets[0]
	};
}
var FRAME_KIND, FLAG_RELIABLE, FLAG_LATEST_WINS, FLAG_COMPRESSED, FLAG_JSON, OFFER_RE;
var init_frames = __esmMin((() => {
	init_constants();
	init_util();
	FRAME_KIND = {
		input: 1,
		message: 2,
		statePatch: 3,
		snapshot: 4,
		ack: 5
	};
	FLAG_RELIABLE = 1;
	FLAG_LATEST_WINS = 2;
	FLAG_COMPRESSED = 4;
	FLAG_JSON = 8;
	OFFER_RE = /^nf-mp-v([1-9][0-9]{0,8})$/;
}));
function fieldsOk(msg, fields) {
	for (const [name, [check, optional]] of Object.entries(fields)) {
		const v = msg[name];
		if (v === void 0) {
			if (!optional) return false;
		} else if (!check(v)) return false;
	}
	return true;
}
function parseMpRequest(data, options = {}) {
	try {
		if (!isPlainObject$1(data) || data.type !== "nf:mp:req") return void 0;
		const reqId = data.id;
		if (typeof reqId !== "string" || !REQUEST_ID_RE$1.test(reqId)) return void 0;
		const bad = {
			id: reqId,
			bad: true
		};
		if (data.protocol !== (options.protocol ?? 1) || !onlyKeys(data, REQ_KEYS)) return bad;
		const op = data.op;
		if (typeof op !== "string" || !MP_OPS.includes(op)) return bad;
		const raw = data.args === void 0 ? {} : data.args;
		if (!isPlainObject$1(raw)) return bad;
		const fields = MP_ARGS[op];
		if (!onlyKeys(raw, Object.keys(fields)) || !fieldsOk(raw, fields)) return bad;
		if (op === "kick" && raw.hours !== void 0 && raw.ban === void 0) return bad;
		if (op === "serverDecide" && raw.shared !== void 0 && raw.decision !== "keep") return bad;
		const args = {};
		for (const k of presentKeys(raw)) args[k] = raw[k];
		if (op === "joinRoom") args.code = args.code.toUpperCase();
		return {
			id: reqId,
			op,
			args
		};
	} catch {
		return;
	}
}
function checkMp(msg, type, direction, protocol, maxBytes) {
	if (msg.protocol !== protocol) return badRequest("protocol is not the negotiated one");
	if (type === "nf:mp:req") {
		if (direction !== "up") return badRequest("nf:mp:req goes up only");
		const parsed = parseMpRequest(msg, { protocol });
		if (!parsed || "bad" in parsed) return badRequest(parsed ? `bad request for ${String(msg.op)}` : "no usable id");
		const cap = parsed.op === "serverDecide" ? Math.max(maxBytes, SERVER_DECIDE_MAX_BYTES) : maxBytes;
		if ((plainJsonBytes(parsed.args, cap) ?? Infinity) > cap) return {
			action: "error",
			code: "TOO_LARGE",
			detail: `args over ${cap} bytes`
		};
		return { action: "accept" };
	}
	if (type === "nf:mp:res") {
		if (direction !== "down") return badRequest("nf:mp:res comes down only");
		if (typeof msg.id !== "string" || !REQUEST_ID_RE$1.test(msg.id)) return badRequest("bad id");
		if (typeof msg.ok !== "boolean") return badRequest("ok is not a boolean");
		if (msg.ok) return msg.error === void 0 ? { action: "accept" } : badRequest("an answer with ok carries no error");
		if (msg.value !== void 0) return badRequest("a refusal carries no value");
		if (!mpError(msg.error)) return badRequest("bad error");
		const error = msg.error;
		if (error.retryable !== ERROR_CODES[error.code].retryable) return badRequest("retryable differs from the error table");
		return { action: "accept" };
	}
	if (type === "nf:mp:player") {
		if (direction !== "down") return badRequest("nf:mp:player comes down only");
		return mpPlayer(msg.player) ? { action: "accept" } : badRequest("bad player");
	}
	return { action: "ignore" };
}
function badRequest(detail) {
	return {
		action: "error",
		code: "BAD_REQUEST",
		detail
	};
}
function jsonStringBytes(s, budget) {
	if (s.length + 2 > budget) return budget + 1;
	let n = 2;
	for (let i = 0; i < s.length && n <= budget; i++) {
		const c = s.charCodeAt(i);
		if (c === 34 || c === 92) n += 2;
		else if (c < 32) n += c === 8 || c === 9 || c === 10 || c === 12 || c === 13 ? 2 : 6;
		else if (c < 128) n += 1;
		else if (c < 2048) n += 2;
		else if (c >= 55296 && c <= 56319 && i + 1 < s.length && (s.charCodeAt(i + 1) & 64512) === 56320) {
			n += 4;
			i++;
		} else if (c >= 55296 && c <= 57343) n += 6;
		else n += 3;
	}
	return n;
}
function plainJsonBytes(v, cap, depth = 1, seen = new Set()) {
	if (v === null) return 4;
	switch (typeof v) {
		case "boolean": return v ? 4 : 5;
		case "number": return Number.isFinite(v) ? String(v).length : void 0;
		case "string": return jsonStringBytes(v, cap);
		case "object": break;
		default: return;
	}
	if (depth > MAX_JSON_DEPTH$1 || seen.has(v)) return void 0;
	seen.add(v);
	let n = 2;
	const add = (x) => {
		const b = plainJsonBytes(x, n > cap ? 0 : cap - n, depth + 1, seen);
		if (b === void 0) return false;
		n = Math.min(n + b, cap + 1);
		return true;
	};
	if (Array.isArray(v)) {
		if (Object.getPrototypeOf(v) !== Array.prototype) return void 0;
		for (let i = 0; i < v.length; i++) {
			if (i > 0) n = Math.min(n + 1, cap + 1);
			if (!add(v[i])) return void 0;
		}
		return n;
	}
	if (!isPlainObject$1(v)) return void 0;
	let first = true;
	for (const key of Object.keys(v)) {
		n = Math.min(n + (first ? 0 : 1) + jsonStringBytes(key, n > cap ? 0 : cap - n) + 1, cap + 1);
		first = false;
		if (!add(v[key])) return void 0;
	}
	return n;
}
function validateControl(msg, options) {
	try {
		return checkControl(msg, options);
	} catch {
		return badRequest("unreadable message");
	}
}
function checkControl(msg, options) {
	const protocol = options.protocol ?? 1;
	if (!isObject$1(msg)) return badRequest("not an object");
	const type = msg.type;
	if (typeof type !== "string") return badRequest("no type");
	if (type.startsWith("nf:mp:")) return checkMp(msg, type, options.direction, protocol, options.maxMessageBytes ?? LIMITS.maxMessageBytes);
	if (!type.startsWith("nf:room:") && !type.startsWith("nf:social:")) return badRequest("not an nf:room:, nf:social: or nf:mp: type");
	if (msg.protocol !== protocol) return badRequest("protocol is not the negotiated one");
	if (msg.requestId !== void 0 && (typeof msg.requestId !== "string" || !REQUEST_ID_RE$1.test(msg.requestId))) return badRequest("bad requestId");
	if (WINDOW_ONLY.has(type)) return badRequest(`${type} belongs on window`);
	const table = options.direction === "up" ? UP : DOWN;
	if (!Object.hasOwn(table, type)) return { action: "ignore" };
	const rules = table[type];
	if (NEEDS_REQUEST_ID.has(type) && msg.requestId === void 0) return badRequest("requestId required");
	if (options.direction === "down" && type === "nf:room:match") {
		const problem = matchProblem(msg);
		if (problem) return badRequest(problem);
	}
	if (!fieldsOk(msg, rules)) return badRequest(`bad fields for ${type}`);
	if (type === "nf:room:server") {
		if (options.direction === "down" && !fieldsOk(msg, DOWN_SERVER[msg.event])) return badRequest(`bad fields for ${type} ${msg.event}`);
		if (options.direction === "up" && msg.shared !== void 0 && msg.decision !== "keep") return badRequest("shared goes with keep only");
	}
	if (type === "nf:room:state") {
		if (options.direction === "down" && !fieldsOk(msg, DOWN_STATE[msg.scope])) return badRequest(`bad fields for ${type} ${msg.scope}`);
		if (options.direction === "up" && msg.scope === "mine" && (msg.hostOnly !== void 0 || msg.ifRev !== void 0)) return badRequest("hostOnly and ifRev go only with scope shared");
	}
	if (options.direction === "down" && type === "nf:room:match") {
		if (msg.phase === "countdown" !== (msg.startsAt !== void 0)) return badRequest("startsAt goes with countdown and only there");
		if (msg.minPlayers > msg.maxPlayers) return badRequest("minPlayers over maxPlayers");
	}
	const max = options.maxMessageBytes ?? LIMITS.maxMessageBytes;
	const json = options.direction !== "up" ? void 0 : type === "nf:room:send" ? {
		value: msg.data,
		cap: max,
		what: "data"
	} : type === "nf:room:state" ? {
		value: msg.patch,
		cap: max,
		what: "patch"
	} : type === "nf:room:server" && msg.shared !== void 0 ? {
		value: msg.shared,
		cap: Math.max(max, SERVER_DECIDE_MAX_BYTES),
		what: "shared"
	} : type === "nf:social:submit" && msg.meta !== void 0 ? {
		value: msg.meta,
		cap: META_MAX_BYTES,
		what: "meta"
	} : void 0;
	const jsonSize = json && plainJsonBytes(json.value, json.cap);
	if (json && jsonSize === void 0) return badRequest(`${json.what} is not plain JSON`);
	if (type === "nf:room:error") {
		const code = msg.code;
		if (msg.retryable !== ERROR_CODES[code].retryable) return badRequest("retryable differs from the error table");
		if (NEEDS_RETRY_AFTER.has(code) && msg.retryAfterMs === void 0) return badRequest(`${code} needs retryAfterMs`);
	}
	if (options.direction === "up") {
		if (json && jsonSize > json.cap) return {
			action: "error",
			code: "TOO_LARGE",
			detail: `${json.what} over ${json.cap} bytes`
		};
		if (type === "nf:social:ghost:save" && msg.size > LIMITS.ghostMaxBytes) return {
			action: "error",
			code: "TOO_LARGE",
			detail: "ghost over 64 KiB"
		};
		if (type === "nf:social:snapshot:publish" && msg.size > LIMITS.snapshotMaxBytes) return {
			action: "error",
			code: "TOO_LARGE",
			detail: "snapshot over 256 KiB"
		};
		if (type === "nf:social:chunk" && msg.bytes.byteLength > LIMITS.socialChunkBytes) return {
			action: "error",
			code: "TOO_LARGE",
			detail: "chunk over 16 KiB"
		};
	}
	return { action: "accept" };
}
function matchProblem(msg) {
	if (msg.watching !== void 0 && !spectatorCount(msg.watching)) return "watching is not 0 to 50";
	const results = msg.results;
	if (results === void 0) return void 0;
	if (msg.phase !== "over") return "results go with over and only there";
	if (!Array.isArray(results) || results.length === 0 || results.length > MAX_RESULTS) return `results is not 1 to ${MAX_RESULTS} entries`;
	if (!results.every(matchResult)) return "bad results entry";
	const pids = new Set();
	const teamRanks = new Map();
	for (const r of results) {
		if (pids.has(r.pid)) return "results name a pid twice";
		pids.add(r.pid);
		if (r.team === void 0 !== (results[0].team === void 0)) return "results have team on some entries only";
		if (r.team === void 0) continue;
		if (teamRanks.has(r.team) && teamRanks.get(r.team) !== r.rank) return "results give teammates different ranks";
		teamRanks.set(r.team, r.rank);
	}
}
function errorMessage(code, options = {}) {
	if (!Object.hasOwn(ERROR_CODES, code)) throw new RangeError(`unknown error code ${code}`);
	if (NEEDS_RETRY_AFTER.has(code) && options.retryAfterMs === void 0) throw new RangeError(`a ${code} error message must carry retryAfterMs`);
	const msg = {
		type: "nf:room:error",
		protocol: 1,
		code,
		retryable: ERROR_CODES[code].retryable
	};
	if (options.retryAfterMs !== void 0) msg.retryAfterMs = options.retryAfterMs;
	if (options.requestId !== void 0) msg.requestId = options.requestId;
	if (options.message !== void 0) msg.message = options.message;
	return msg;
}
var NONCE_RE, REQUEST_ID_RE$1, EVENT_RE, SDK_RE, req, opt, oneOf, bool, finite, int, id, pid, string, any, plainObject, arrayOf, shape, scope, count, playerCard, positive, u32, roomTime, players, timerName, spectatorCount, MAX_RESULTS, matchResult, safeKeys, revs, SERVER_ID_RE, isServerId, stateVersion, serverInfo, DOWN_SERVER, SERVER_DECIDE_MAX_BYTES, UP, DOWN, DOWN_STATE, MP_OPS, ROOM_CODE_ALPHABET$1, ROOM_CODE_RE, REPORT_REASONS, KICK_BANS, MAX_BAN_HOURS, MAX_SHARE_TEXT, MAX_LIST, MAX_PLAYERS$1, flatMeta, access, MP_ARGS, REQ_KEYS, presentKeys, onlyKeys, mpError, mpPlayer, WINDOW_ONLY, NEEDS_REQUEST_ID, MAX_JSON_DEPTH$1, META_MAX_BYTES, NEEDS_RETRY_AFTER;
var init_control = __esmMin((() => {
	init_constants();
	init_util();
	NONCE_RE = /^[0-9a-f]{32}$/;
	REQUEST_ID_RE$1 = /^[A-Za-z0-9_-]{1,64}$/;
	EVENT_RE = /^[A-Za-z0-9_:-]{1,32}$/;
	SDK_RE = /^[A-Za-z0-9_.-]{1,32}\/[0-9]{1,6}\.[0-9]{1,6}\.[0-9]{1,6}$/;
	req = (check) => [check];
	opt = (check) => [check, true];
	oneOf = (...values) => (v) => values.includes(v);
	bool = (v) => typeof v === "boolean";
	finite = isFiniteNumber;
	int = (min = -Infinity, max = Infinity) => (v) => isInt$1(v, min, max);
	id = isId;
	pid = isPid;
	string = (v) => typeof v === "string";
	any = (v) => v !== void 0;
	plainObject = isObject$1;
	arrayOf = (check) => (v) => Array.isArray(v) && v.every(check);
	shape = (fields) => (v) => isObject$1(v) && fieldsOk(v, fields);
	scope = oneOf("global", "friends", "week", "around", "today");
	count = int(1, 100);
	playerCard = shape({
		pid: req(pid),
		slot: req(int(0, 65534)),
		name: req((v) => typeof v === "string" && charLength(v) >= 1 && charLength(v) <= 32),
		color: req(int(0, LIMITS.paletteSize - 1)),
		you: req(bool),
		guest: req(bool),
		host: opt(bool),
		spectator: opt(bool),
		avatar: opt(string),
		ready: opt(bool),
		rttMs: opt(int(0, 1e4))
	});
	positive = int(1);
	u32 = int(0, 4294967295);
	roomTime = int(0, Number.MAX_SAFE_INTEGER);
	players = int(1, 1e4);
	timerName = (v) => typeof v === "string" && EVENT_RE.test(v);
	spectatorCount = int(0, 50);
	MAX_RESULTS = 64;
	matchResult = shape({
		pid: req(pid),
		rank: req(players),
		score: opt(finite),
		team: opt((v) => isInt$1(v, 0, 63) || isId(v))
	});
	safeKeys = (v) => isPlainObject$1(v) && !Object.keys(v).some((k) => PROTO_KEYS.includes(k));
	revs = (v) => safeKeys(v) && Object.values(v).every((r) => isInt$1(r, 0, Number.MAX_SAFE_INTEGER));
	SERVER_ID_RE = /^[a-z0-9-]{1,32}$/;
	isServerId = (v) => typeof v === "string" && SERVER_ID_RE.test(v);
	stateVersion = int(0, Number.MAX_SAFE_INTEGER);
	serverInfo = shape({
		id: req(isServerId),
		stateVersion: req(stateVersion),
		mineVersion: opt(shape({
			from: req(stateVersion),
			to: req(stateVersion)
		}))
	});
	DOWN_SERVER = {
		saved: { at: req(roomTime) },
		updating: { inMs: req(int(0)) },
		migrate: {
			from: req(stateVersion),
			to: req(stateVersion),
			shared: req(safeKeys),
			mine: req(safeKeys)
		}
	};
	SERVER_DECIDE_MAX_BYTES = 32768;
	UP = {
		"nf:room:init": {
			sdk: req((v) => typeof v === "string" && SDK_RE.test(v)),
			nonce: opt((v) => typeof v === "string" && NONCE_RE.test(v)),
			wants: opt(shape({
				chatBubbles: opt(bool),
				results: opt(bool)
			}))
		},
		"nf:room:lobby": {
			mode: opt(id),
			view: opt(oneOf("home", "quick", "create", "join"))
		},
		"nf:room:quickplay": { mode: req(id) },
		"nf:room:ready": { ready: req(bool) },
		"nf:room:start": { cancel: opt(bool) },
		"nf:room:readyCheck": {},
		"nf:room:leave": {},
		"nf:room:resync": {},
		"nf:room:state": {
			scope: req(oneOf("shared", "mine")),
			patch: req(safeKeys),
			hostOnly: opt(bool),
			ifRev: opt(revs)
		},
		"nf:room:timer": {
			name: req(timerName),
			seconds: req((v) => isFiniteNumber(v) && v > 0 && v <= 86400)
		},
		"nf:room:checksum": {
			frame: req(u32),
			value: req(u32)
		},
		"nf:room:send": {
			event: req((v) => typeof v === "string" && EVENT_RE.test(v)),
			data: req(any),
			to: opt(arrayOf(pid))
		},
		"nf:room:emote": { id: req(id) },
		"nf:room:result": { standings: req(arrayOf(shape({
			pid: req(pid),
			rank: req(int(1)),
			score: opt(finite)
		}))) },
		"nf:room:ticket": {},
		"nf:room:ping": { t: req(finite) },
		"nf:room:server": {
			decision: req(oneOf("keep", "reset")),
			shared: opt(safeKeys)
		},
		"nf:room:log": {
			level: req(oneOf("debug", "info", "warn", "error")),
			text: req((v) => typeof v === "string" && v.length <= 2048 && charLength(v) <= 1024)
		},
		"nf:social:submit": {
			board: req(id),
			score: req(finite),
			meta: opt(any)
		},
		"nf:social:leaderboard": {
			board: req(id),
			scope: req(scope),
			count: req(count)
		},
		"nf:social:show": { board: req(id) },
		"nf:social:ghost:save": {
			track: req(id),
			score: req(finite),
			size: req(positive)
		},
		"nf:social:ghosts": {
			track: req(id),
			scope: req(scope),
			count: req(count)
		},
		"nf:social:counter:add": {
			counter: req(id),
			delta: req(int())
		},
		"nf:social:counter": { counter: req(id) },
		"nf:social:gift:send": {
			to: req(pid),
			kind: req(id),
			amount: req(positive)
		},
		"nf:social:gifts": {},
		"nf:social:gift:claim": { id: req(id) },
		"nf:social:snapshot:publish": {
			slot: req(id),
			size: req(positive)
		},
		"nf:social:snapshot": {
			pid: req(pid),
			slot: req(id)
		},
		"nf:social:friends": {},
		"nf:social:chunk": {
			index: req(int(0)),
			last: req(bool),
			bytes: req(isArrayBuffer)
		}
	};
	DOWN = {
		"nf:room:welcome": {
			you: req(playerCard),
			limits: req(shape({
				maxMessageBytes: req(positive),
				maxMessagesPerSecond: req(positive),
				maxInputHz: req(positive),
				tickHz: req(positive),
				maxPlayers: req(positive)
			})),
			features: req(shape({
				chatBubbles: req(bool),
				emotes: req(arrayOf(string)),
				spectating: req(bool)
			})),
			transport: req(oneOf("bridge", "direct"))
		},
		"nf:room:status": {
			state: req(oneOf("idle", "lobby", "matching", "waiting", "connecting", "joined", "reconnecting", "ended")),
			detail: opt(plainObject)
		},
		"nf:room:joined": {
			room: req(shape({
				id: req(id),
				mode: req(id),
				region: req(id),
				spectator: req(bool),
				tier: opt(int(0)),
				hostPid: opt(pid)
			})),
			you: req(shape({
				pid: req(pid),
				seat: req(int(0)),
				team: opt((v) => isInt$1(v, 0) || isId(v))
			})),
			players: req(arrayOf(playerCard)),
			serverTime: req(finite),
			shared: opt(safeKeys),
			revs: opt(revs),
			states: opt((v) => isPlainObject$1(v) && Object.entries(v).every(([k, s]) => isPid(k) && safeKeys(s))),
			private: opt(any),
			server: opt(serverInfo)
		},
		"nf:room:server": { event: req(oneOf("saved", "updating", "migrate")) },
		"nf:room:state": { scope: req(oneOf("shared", "player", "private")) },
		"nf:room:applied": {
			ok: req(bool),
			code: opt(id),
			revs: opt(revs)
		},
		"nf:room:timer": { name: req(timerName) },
		"nf:room:desync": { frame: req(u32) },
		"nf:room:spectators": { count: req(spectatorCount) },
		"nf:room:player": {
			event: req(oneOf("join", "leave", "update")),
			player: req(playerCard),
			reason: opt(oneOf("left", "disconnected", "kicked", "timeout"))
		},
		"nf:room:host": { pid: req(pid) },
		"nf:room:readyCheck": {
			from: req(pid),
			endsAt: req(roomTime)
		},
		"nf:room:match": {
			phase: req(oneOf("waiting", "countdown", "started", "over")),
			startsAt: opt(roomTime),
			minPlayers: req(players),
			maxPlayers: req(players),
			results: opt(arrayOf(matchResult)),
			watching: opt(spectatorCount)
		},
		"nf:room:message": {
			from: req((v) => v === "server" || isPid(v)),
			event: req((v) => typeof v === "string" && EVENT_RE.test(v)),
			data: req(any)
		},
		"nf:room:chat": {
			from: req(pid),
			kind: req(oneOf("emote", "phrase", "text")),
			id: opt(id),
			text: opt(string)
		},
		"nf:room:visibility": { visible: req(bool) },
		"nf:room:overlay": { open: req(bool) },
		"nf:room:solo": {
			mode: req(id),
			kind: req(oneOf("bots", "practice", "solo"))
		},
		"nf:room:left": { reason: req(oneOf(...[
			"left",
			"kicked",
			"room-closed",
			"host-left",
			"banned",
			"disabled",
			"budget",
			"maintenance",
			"version-mismatch",
			"error",
			"updated"
		])) },
		"nf:room:error": {
			code: req((v) => typeof v === "string" && Object.hasOwn(ERROR_CODES, v)),
			retryable: req(bool),
			retryAfterMs: opt(int(0)),
			message: opt(string)
		},
		"nf:room:pong": {
			t: req(finite),
			serverTime: req(finite),
			rttMs: req((v) => isFiniteNumber(v) && v >= 0)
		},
		"nf:room:ticket": {
			url: req((v) => typeof v === "string" && v.startsWith("wss://")),
			protocols: req((v) => Array.isArray(v) && v.length === 2 && typeof v[0] === "string" && /^nf-mp-v[1-9][0-9]*$/.test(v[0]) && typeof v[1] === "string" && v[1] !== "" && !v[1].startsWith("nf-mp-v")),
			expiresAt: req(finite)
		},
		"nf:social:result": {
			ok: req(bool),
			data: opt(any),
			code: opt(string),
			retryAfterMs: opt(int(0))
		},
		"nf:social:counter:changed": {
			counter: req(id),
			value: req(int())
		}
	};
	DOWN_STATE = {
		shared: {
			from: req((v) => v === "server" || isPid(v)),
			patch: req(safeKeys),
			revs: req(revs)
		},
		player: {
			pid: req(pid),
			patch: req(safeKeys)
		},
		private: { value: req(any) }
	};
	MP_OPS = [
		"init",
		"createRoom",
		"joinRoom",
		"listRooms",
		"quickPlay",
		"listServers",
		"joinServer",
		"setMeta",
		"setAccess",
		"copyInvite",
		"shareInvite",
		"setReady",
		"start",
		"playAgain",
		"kick",
		"report",
		"block",
		"unblock",
		"count",
		"serverDecide"
	];
	ROOM_CODE_ALPHABET$1 = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
	ROOM_CODE_RE = new RegExp(`^[${ROOM_CODE_ALPHABET$1}]{4,6}$`, "i");
	REPORT_REASONS = [
		"harassment",
		"hateful",
		"sexual",
		"violent",
		"cheating",
		"inappropriate-name",
		"underage",
		"spam",
		"other"
	];
	KICK_BANS = [
		"room",
		"server",
		"game"
	];
	MAX_BAN_HOURS = 8760;
	MAX_SHARE_TEXT = 200;
	MAX_LIST = 50;
	MAX_PLAYERS$1 = 1e4;
	flatMeta = (v) => safeKeys(v) && Object.values(v).every((x) => typeof x === "string" || typeof x === "boolean" || isFiniteNumber(x));
	access = oneOf("private", "public");
	MP_ARGS = {
		init: {},
		createRoom: {
			mode: req(id),
			access: opt(access),
			maxPlayers: opt(int(1, MAX_PLAYERS$1)),
			meta: opt(flatMeta)
		},
		joinRoom: { code: req((v) => typeof v === "string" && ROOM_CODE_RE.test(v)) },
		listRooms: {
			mode: opt(id),
			where: opt(flatMeta),
			limit: opt(int(1, MAX_LIST))
		},
		quickPlay: {
			mode: req(id),
			where: opt(flatMeta)
		},
		listServers: {},
		joinServer: { id: req((v) => typeof v === "string" && SERVER_ID_RE.test(v)) },
		setMeta: { meta: req(flatMeta) },
		setAccess: { access: req(access) },
		copyInvite: {},
		shareInvite: { text: opt((v) => typeof v === "string" && charLength(v) <= MAX_SHARE_TEXT) },
		setReady: { ready: req(bool) },
		start: {},
		playAgain: {},
		kick: {
			pid: req(pid),
			ban: opt(oneOf(...KICK_BANS)),
			hours: opt(int(1, MAX_BAN_HOURS))
		},
		report: {
			pid: req(pid),
			reason: req(oneOf(...REPORT_REASONS))
		},
		block: { pid: req(pid) },
		unblock: { pid: req(pid) },
		count: { mode: opt(id) },
		serverDecide: {
			decision: req(oneOf("keep", "reset")),
			shared: opt(safeKeys)
		}
	};
	REQ_KEYS = [
		"type",
		"protocol",
		"id",
		"op",
		"args"
	];
	presentKeys = (v) => Object.keys(v).filter((k) => v[k] !== void 0);
	onlyKeys = (v, allowed) => presentKeys(v).every((k) => allowed.includes(k));
	mpError = shape({
		code: req((v) => typeof v === "string" && Object.hasOwn(ERROR_CODES, v)),
		retryable: req(bool),
		message: opt(string),
		retryAfterMs: opt(int(0)),
		allowed: opt(arrayOf(string)),
		field: opt(string),
		reason: opt(id)
	});
	mpPlayer = shape({
		id: req(pid),
		name: req((v) => typeof v === "string" && charLength(v) >= 1 && charLength(v) <= 32),
		guest: req(bool),
		signedIn: req(bool),
		isOwner: req(bool)
	});
	WINDOW_ONLY = new Set(["nf:room:hello", "nf:room:port"]);
	NEEDS_REQUEST_ID = new Set([
		...Object.keys(UP).filter((t) => t.startsWith("nf:social:") && t !== "nf:social:show"),
		"nf:social:result",
		"nf:room:applied",
		"nf:room:resync"
	]);
	MAX_JSON_DEPTH$1 = 32;
	META_MAX_BYTES = 1024;
	NEEDS_RETRY_AFTER = new Set(["RATE_LIMITED", "ACCOUNT_EGRESS"]);
}));
function claimsOk(claims, required, optional = {}) {
	if (!isObject$1(claims)) return false;
	for (const key of Object.keys(claims)) if (!Object.hasOwn(required, key) && !Object.hasOwn(optional, key)) return false;
	for (const [key, check] of Object.entries(required)) if (!Object.hasOwn(claims, key) || !check(claims[key], claims)) return false;
	for (const [key, check] of Object.entries(optional)) if (Object.hasOwn(claims, key) && !check(claims[key], claims)) return false;
	return true;
}
function validateTicketClaims(claims) {
	return claimsOk(claims, TICKET_CLAIMS, TICKET_OPTIONAL) ? { ok: true } : {
		ok: false,
		code: "bad_claims"
	};
}
function validateAssignmentClaims(claims) {
	return claimsOk(claims, ASSIGNMENT_CLAIMS, ASSIGNMENT_OPTIONAL);
}
function signJws$1(claims, privateKey, kid) {
	if (privateKey.type !== "private" || privateKey.asymmetricKeyType !== "ed25519") throw new TypeError("an Ed25519 private key is required");
	if (typeof kid !== "string" || kid === "") throw new TypeError("kid is required");
	const signingInput = `${b64u$1(JSON.stringify({
		alg: "EdDSA",
		kid
	}))}.${b64u$1(JSON.stringify(claims))}`;
	return `${signingInput}.${b64u$1(sign(null, Buffer.from(signingInput), privateKey))}`;
}
function signTicket(claims, options) {
	if (!validateTicketClaims(claims).ok) throw new RangeError("ticket claims are not valid (TK.1)");
	return signJws$1(claims, options.privateKey, options.kid);
}
function duplicateKeysOrDeep(text) {
	const stack = [];
	for (let i = 0; i < text.length; i++) {
		const c = text[i];
		if (c === "{" || c === "[") {
			stack.push(c === "{" ? new Set() : null);
			if (stack.length > MAX_JSON_DEPTH) return true;
		} else if (c === "}" || c === "]") stack.pop();
		else if (c === "\"") {
			let j = i + 1;
			while (text[j] !== "\"") j += text[j] === "\\" ? 2 : 1;
			const top = stack[stack.length - 1];
			let k = j + 1;
			while (text[k] === " " || text[k] === "	" || text[k] === "\n" || text[k] === "\r") k++;
			if (top && text[k] === ":") {
				const key = JSON.parse(text.slice(i, j + 1));
				if (top.has(key)) return true;
				top.add(key);
			}
			i = j;
		}
	}
	return false;
}
function parseSegment(segment) {
	try {
		const bytes = Buffer.from(segment, "base64url");
		if (bytes.toString("base64url") !== segment) return void 0;
		const text = bytes.toString("utf8");
		const value = JSON.parse(text);
		if (!isObject$1(value) || duplicateKeysOrDeep(text)) return void 0;
		return value;
	} catch {
		return;
	}
}
function openJws(token, keys) {
	if (typeof token !== "string" || token.length > MAX_TOKEN_CHARS) return {
		ok: false,
		code: "malformed"
	};
	const parts = token.split(".");
	if (parts.length !== 3 || parts[0] === "" || parts[1] === "" || !parts.every((p) => B64URL_RE.test(p))) return {
		ok: false,
		code: "malformed"
	};
	const header = parseSegment(parts[0]);
	const payload = parseSegment(parts[1]);
	const signature = Buffer.from(parts[2], "base64url");
	if (!header || !payload || signature.toString("base64url") !== parts[2]) return {
		ok: false,
		code: "malformed"
	};
	if (typeof header.kid !== "string" || header.kid === "") return {
		ok: false,
		code: "malformed"
	};
	if (Object.hasOwn(header, "crit")) return {
		ok: false,
		code: "malformed"
	};
	if (header.alg !== "EdDSA") return {
		ok: false,
		code: "bad_alg"
	};
	if (!Object.hasOwn(keys, header.kid)) return {
		ok: false,
		code: "unknown_kid"
	};
	const key = keys[header.kid];
	let valid = false;
	try {
		valid = key.asymmetricKeyType === "ed25519" && signature.length === 64 && verify(null, Buffer.from(`${parts[0]}.${parts[1]}`), key, signature);
	} catch {
		valid = false;
	}
	if (!valid) return {
		ok: false,
		code: "bad_signature"
	};
	return {
		ok: true,
		payload
	};
}
function checkExpectations(expect) {
	if (!isObject$1(expect) || typeof expect.roomId !== "string" || !isInt$1(expect.roomEpoch, 0, Number.MAX_SAFE_INTEGER) || !(expect.previewNamespace === null || typeof expect.previewNamespace === "string") || expect.environment !== void 0 && typeof expect.environment !== "string" || expect.gameId !== void 0 && typeof expect.gameId !== "string" || expect.gameVersion !== void 0 && typeof expect.gameVersion !== "string") throw new TypeError("verifyTicket needs expect: {roomId, roomEpoch, previewNamespace} (a programming error)");
}
function verifyTicket(token, options) {
	checkExpectations(options?.expect);
	if (!Number.isFinite(options.now)) return {
		ok: false,
		code: "bad_clock"
	};
	const opened = openJws(token, options.keys);
	if (!opened.ok) return opened;
	const claims = opened.payload;
	if (!validateTicketClaims(claims).ok) return {
		ok: false,
		code: "bad_claims"
	};
	if (claims.iss !== (options.issuer ?? "nimblefox-web")) return {
		ok: false,
		code: "wrong_issuer"
	};
	if (claims.aud !== options.audience) return {
		ok: false,
		code: "wrong_audience"
	};
	if (options.now > claims.exp + LIMITS.clockSkewS) return {
		ok: false,
		code: "expired"
	};
	if (options.now < claims.nbf - LIMITS.clockSkewS) return {
		ok: false,
		code: "not_yet_valid"
	};
	const expect = options.expect;
	if (expect.environment !== void 0 && claims.environment !== expect.environment) return {
		ok: false,
		code: "wrong_environment"
	};
	if (expect.gameId !== void 0 && claims.gameId !== expect.gameId) return {
		ok: false,
		code: "wrong_game"
	};
	if (expect.gameVersion !== void 0 && claims.gameVersion !== expect.gameVersion) return {
		ok: false,
		code: "wrong_version"
	};
	if (claims.previewNamespace !== expect.previewNamespace) return {
		ok: false,
		code: "wrong_namespace"
	};
	if (claims.roomId !== expect.roomId) return {
		ok: false,
		code: "wrong_room"
	};
	if (claims.roomEpoch !== expect.roomEpoch) return {
		ok: false,
		code: "stale_epoch"
	};
	return {
		ok: true,
		claims
	};
}
function verifyAssignment(token, options) {
	if (!Number.isFinite(options?.now)) return {
		ok: false,
		code: "bad_clock"
	};
	const opened = openJws(token, options.keys);
	if (!opened.ok) return opened;
	const claims = opened.payload;
	if (!validateAssignmentClaims(claims)) return {
		ok: false,
		code: "bad_claims"
	};
	if (claims.iss !== (options.issuer ?? "nf-mp-control")) return {
		ok: false,
		code: "wrong_issuer"
	};
	if (claims.aud !== options.audience) return {
		ok: false,
		code: "wrong_audience"
	};
	if (options.now > claims.exp + LIMITS.clockSkewS) return {
		ok: false,
		code: "expired"
	};
	if (options.now < claims.iat - LIMITS.clockSkewS) return {
		ok: false,
		code: "not_yet_valid"
	};
	if (claims.challenge !== options.challenge) return {
		ok: false,
		code: "wrong_challenge"
	};
	if (claims.machineId !== options.machineId) return {
		ok: false,
		code: "wrong_machine"
	};
	return {
		ok: true,
		claims
	};
}
function verifyHello(token, options) {
	try {
		if (!Number.isFinite(options?.now)) return {
			ok: false,
			code: "bad_clock"
		};
		const opened = openJws(token, options.keys);
		if (!opened.ok) return opened;
		const claims = opened.payload;
		if (!claimsOk(claims, HELLO_CLAIMS)) return {
			ok: false,
			code: "bad_claims"
		};
		if (claims.iss !== (options.issuer ?? "nf-mp-control")) return {
			ok: false,
			code: "wrong_issuer"
		};
		if (claims.aud !== options.audience) return {
			ok: false,
			code: "wrong_audience"
		};
		if (options.now > claims.exp + LIMITS.clockSkewS) return {
			ok: false,
			code: "expired"
		};
		if (options.now < claims.iat - LIMITS.clockSkewS) return {
			ok: false,
			code: "not_yet_valid"
		};
		if (claims.machineId !== options.machineId) return {
			ok: false,
			code: "wrong_machine"
		};
		return {
			ok: true,
			claims
		};
	} catch {
		return {
			ok: false,
			code: "malformed"
		};
	}
}
var JTI_RE, TICKET_PID_RE, B64URL_RE, ASSIGNMENT_LIFETIME_S, shortString, time, TICKET_CLAIMS, TICKET_OPTIONAL, ASSIGNMENT_CLAIMS, ASSIGNMENT_OPTIONAL, b64u$1, MAX_TOKEN_CHARS, MAX_JSON_DEPTH, HELLO_HEADER$1, HELLO_LIFETIME_S, HELLO_CLAIMS;
var init_tickets = __esmMin((() => {
	init_constants();
	init_util();
	JTI_RE = /^[A-Za-z0-9_-]{16,64}$/;
	TICKET_PID_RE = /^[A-Z2-7]{20}$/;
	B64URL_RE = /^[A-Za-z0-9_-]*$/;
	ASSIGNMENT_LIFETIME_S = 30;
	shortString = (v) => typeof v === "string" && v.length >= 1 && v.length <= 128;
	time = (v) => isInt$1(v, 0, Number.MAX_SAFE_INTEGER);
	TICKET_CLAIMS = {
		iss: shortString,
		aud: (v) => typeof v === "string" && /^nf-mp:[A-Za-z0-9_.-]{1,64}$/.test(v),
		iat: time,
		nbf: (v, c) => time(v) && v >= c.iat,
		exp: (v, c) => time(v) && v > c.nbf && v - c.iat <= LIMITS.ticketLifetimeS,
		jti: (v) => typeof v === "string" && JTI_RE.test(v),
		environment: (v) => typeof v === "string" && /^[A-Za-z0-9_.-]{1,64}$/.test(v),
		previewNamespace: (v) => v === null || shortString(v),
		gameId: isId,
		gameVersion: isId,
		roomId: isId,
		seatId: isId,
		roomEpoch: (v) => isInt$1(v, 0, Number.MAX_SAFE_INTEGER),
		playerId: (v) => typeof v === "string" && TICKET_PID_RE.test(v),
		role: (v) => v === "player" || v === "spectator" || v === "creator" || v === "operator",
		protocol: (v) => isInt$1(v, 1, 65535),
		transport: (v) => v === "bridge" || v === "direct",
		policy: (v) => isInt$1(v, 0, Number.MAX_SAFE_INTEGER),
		name: (v) => typeof v === "string" && charLength(v) >= 1 && charLength(v) <= 32,
		color: (v) => isInt$1(v, 0, LIMITS.paletteSize - 1),
		guest: (v) => typeof v === "boolean"
	};
	TICKET_OPTIONAL = { party: isId };
	ASSIGNMENT_CLAIMS = {
		iss: shortString,
		aud: (v) => typeof v === "string" && /^nf-mp-host:[A-Za-z0-9_.-]{1,64}$/.test(v),
		iat: time,
		exp: (v, c) => time(v) && v > c.iat && v - c.iat <= ASSIGNMENT_LIFETIME_S,
		jti: (v) => typeof v === "string" && JTI_RE.test(v),
		challenge: (v) => typeof v === "string" && /^[0-9a-f]{32}$/.test(v),
		appId: (v) => typeof v === "string" && /^nf-mp-[a-z0-9-]{1,58}$/.test(v),
		machineId: isId,
		gameId: isId,
		gameVersion: isId,
		epoch: (v) => isInt$1(v, 0, Number.MAX_SAFE_INTEGER),
		bundleSha256: (v) => v === null || typeof v === "string" && /^[0-9a-f]{64}$/.test(v)
	};
	ASSIGNMENT_OPTIONAL = { label: (v) => typeof v === "string" && /^[a-z2-7]{12}$/.test(v) };
	b64u$1 = (s) => Buffer.from(s).toString("base64url");
	MAX_TOKEN_CHARS = 8192;
	MAX_JSON_DEPTH = 32;
	HELLO_HEADER$1 = "x-nf-mp-hello";
	HELLO_LIFETIME_S = 30;
	HELLO_CLAIMS = {
		iss: shortString,
		aud: (v) => typeof v === "string" && /^nf-mp-hello:[A-Za-z0-9_.-]{1,64}$/.test(v),
		iat: time,
		exp: (v, c) => time(v) && v > c.iat && v - c.iat <= HELLO_LIFETIME_S,
		jti: (v) => typeof v === "string" && JTI_RE.test(v),
		machineId: isId
	};
}));
function validateManifest(raw, options) {
	const result = {
		ok: false,
		errors: [],
		dropped: [],
		quickPhrases: []
	};
	try {
		check$1(raw, options.filter, result);
	} catch {
		result.errors.push({
			code: "invalid",
			path: ""
		});
	}
	result.ok = result.errors.length === 0;
	return result;
}
function check$1(raw, filter, r) {
	const fail = (code, path) => r.errors.push({
		code,
		path
	});
	if (!isObject$1(raw)) return fail("invalid", "");
	if (raw.format !== 1) fail("invalid", "format");
	if (typeof raw.sdk !== "string" || !/^[0-9]{1,6}\.[0-9]{1,6}\.[0-9]{1,6}$/.test(raw.sdk)) fail("invalid", "sdk");
	if (!isArchitecture(raw.architecture)) fail("bad_architecture", "architecture");
	if (raw.social !== void 0 && !isObject$1(raw.social)) fail("invalid", "social");
	if (isObject$1(raw.social) && raw.social.leaderboards !== void 0) checkBoards(raw.social.leaderboards, fail);
	if (isObject$1(raw.social) && Array.isArray(raw.social.ghosts)) {
		const boards = Array.isArray(raw.social.leaderboards) ? raw.social.leaderboards.map((b) => isObject$1(b) ? b.id : void 0) : [];
		raw.social.ghosts.forEach((track, i) => {
			if (typeof track !== "string" || !boards.includes(track)) fail("ghost_without_board", `social.ghosts[${i}]`);
		});
	}
	if (!SOLO.includes(raw.solo)) fail("bad_solo", "solo");
	if (raw.explain !== void 0 && typeof raw.explain !== "string") fail("invalid", "explain");
	if (raw.cannot !== void 0 && !(Array.isArray(raw.cannot) && raw.cannot.every((c) => typeof c === "string"))) fail("invalid", "cannot");
	if (raw.upgradeTo !== void 0 && raw.upgradeTo !== null && !(isObject$1(raw.upgradeTo) && isArchitecture(raw.upgradeTo.architecture) && typeof raw.upgradeTo.offer === "string")) fail("invalid", "upgradeTo");
	const label = (text, path) => {
		if (typeof text !== "string") return fail("invalid", path);
		if (charLength(text) > MAX_LABEL_CHARS) return fail("label_too_long", path);
		if (filter(text) !== void 0) fail("label_refused", path);
	};
	if (!Array.isArray(raw.modes)) fail("invalid", "modes");
	else {
		const ids = new Set();
		const architectures = new Set();
		raw.modes.forEach((mode, i) => {
			const at = `modes[${i}]`;
			if (!isObject$1(mode)) return fail("invalid", at);
			if (!isId(mode.id) || ids.has(mode.id)) fail("invalid", `${at}.id`);
			else ids.add(mode.id);
			const arch = mode.architecture;
			if (!isRoomArchitecture(arch)) fail("bad_architecture", `${at}.architecture`);
			else architectures.add(arch);
			if (!isInt$1(mode.minPlayers, 1, 1e4) || !isInt$1(mode.maxPlayers, 1, 1e4) || mode.minPlayers > mode.maxPlayers) fail("invalid", `${at}.players`);
			for (const flag of [
				"ranked",
				"joinInProgress",
				"quickPlay",
				"validator",
				"ugc"
			]) if (mode[flag] !== void 0 && typeof mode[flag] !== "boolean") fail("invalid", `${at}.${flag}`);
			if (mode.transport !== void 0 && mode.transport !== "bridge" && mode.transport !== "direct") fail("invalid", `${at}.transport`);
			if (mode.start !== void 0 && mode.start !== "host" && mode.start !== "auto") fail("invalid", `${at}.start`);
			if (mode.lobby !== void 0 && mode.lobby !== "open") fail("invalid", `${at}.lobby`);
			if (mode.tickRate !== void 0 && !isInt$1(mode.tickRate, 1, 60)) fail("invalid", `${at}.tickRate`);
			if (mode.fillSeconds !== void 0 && !isInt$1(mode.fillSeconds, 0, 3600)) fail("invalid", `${at}.fillSeconds`);
			if (mode.teams !== void 0 && mode.teams !== null && !isInt$1(mode.teams, 2, 64) && !Array.isArray(mode.teams)) fail("invalid", `${at}.teams`);
			if (mode.world !== void 0 && mode.world !== null && !isObject$1(mode.world)) fail("invalid", `${at}.world`);
			if (mode.spectators !== void 0) {
				if (!isInt$1(mode.spectators, 0)) fail("invalid", `${at}.spectators`);
				else if (mode.spectators > MAX_SPECTATORS$1 || mode.spectators > 0 && arch === "lockstep") fail("spectators_not_allowed", `${at}.spectators`);
			}
			if (mode.ranked === true && isInt$1(mode.teams, 2, 64) && isInt$1(mode.maxPlayers, 1) && mode.maxPlayers % mode.teams !== 0) fail("ranked_teams_uneven", `${at}.teams`);
			if (mode.ranked === true) {
				if (!(AUTHORITATIVE.includes(arch) || VALIDATED.includes(arch) && mode.validator === true)) fail("ranked_needs_authority", `${at}.ranked`);
			}
			if (mode.ugc === true && mode.quickPlay === true) fail("ugc_needs_private", `${at}.quickPlay`);
			if (mode.label !== void 0) label(mode.label, `${at}.label`);
			if (mode.options !== void 0) checkOptions(mode.options, `${at}.options`, fail, label);
		});
		if (architectures.size > MAX_ROOM_ARCHITECTURES) fail("too_many_architectures", "modes");
	}
	if (raw.quickPhrases !== void 0) {
		if (!Array.isArray(raw.quickPhrases)) return fail("invalid", "quickPhrases");
		if (raw.quickPhrases.length > MAX_QUICK_PHRASES) fail("too_many_quick_phrases", "quickPhrases");
		raw.quickPhrases.forEach((phrase, i) => {
			const at = `quickPhrases[${i}]`;
			if (typeof phrase !== "string" || phrase.trim() === "") return fail("invalid", at);
			if (charLength(phrase) > MAX_QUICK_PHRASE_CHARS) return fail("quick_phrase_too_long", at);
			const reason = filter(phrase);
			if (reason !== void 0) r.dropped.push({
				phrase,
				reason
			});
			else r.quickPhrases.push(phrase);
		});
	}
}
function checkBoards(boards, fail) {
	if (!Array.isArray(boards)) return fail("bad_board", "social.leaderboards");
	const ids = new Set();
	boards.forEach((board, i) => {
		const at = `social.leaderboards[${i}]`;
		if (!isObject$1(board)) return fail("bad_board", at);
		if (!isId(board.id) || ids.has(board.id)) fail("bad_board", `${at}.id`);
		else ids.add(board.id);
		if (board.order !== "asc" && board.order !== "desc") fail("bad_board", `${at}.order`);
		const bounds = board.bounds;
		if (!isObject$1(bounds) || !isFiniteNumber(bounds.min) || !isFiniteNumber(bounds.max) || bounds.min > bounds.max) fail("bad_board", `${at}.bounds`);
		if (board.perSecond !== void 0 && !(isFiniteNumber(board.perSecond) && board.perSecond >= 0)) fail("bad_board", `${at}.perSecond`);
	});
}
function checkOptions(options, path, fail, label) {
	if (!Array.isArray(options)) return fail("invalid", path);
	if (options.length > MAX_OPTIONS) fail("too_many_options", path);
	options.forEach((option, i) => {
		const at = `${path}[${i}]`;
		if (!isObject$1(option)) return fail("invalid", at);
		if (!isId(option.id)) fail("invalid", `${at}.id`);
		label(option.label, `${at}.label`);
		const values = option.values;
		if (!Array.isArray(values) || values.length === 0 || !values.every((v) => isObject$1(v) && isId(v.id))) return fail("option_value_not_preset", `${at}.values`);
		if (values.length > MAX_OPTION_VALUES) fail("too_many_option_values", `${at}.values`);
		values.forEach((v, j) => label(v.label, `${at}.values[${j}].label`));
	});
}
var MAX_QUICK_PHRASES, MAX_QUICK_PHRASE_CHARS, MAX_LABEL_CHARS, MAX_OPTIONS, MAX_OPTION_VALUES, MAX_SPECTATORS$1, MAX_ROOM_ARCHITECTURES, SOLO, AUTHORITATIVE, VALIDATED, isArchitecture, isRoomArchitecture;
var init_manifest = __esmMin((() => {
	init_constants();
	init_util();
	MAX_QUICK_PHRASES = 20;
	MAX_QUICK_PHRASE_CHARS = 40;
	MAX_LABEL_CHARS = 24;
	MAX_OPTIONS = 4;
	MAX_OPTION_VALUES = 8;
	MAX_SPECTATORS$1 = 50;
	MAX_ROOM_ARCHITECTURES = 2;
	SOLO = [
		"bots",
		"practice",
		"solo"
	];
	AUTHORITATIVE = [
		"script",
		"world",
		"unity-server"
	];
	VALIDATED = ["turns-async", "turns-live"];
	isArchitecture = (v) => typeof v === "string" && ARCHITECTURES$1.includes(v);
	isRoomArchitecture = (v) => typeof v === "string" && ROOM_ARCHITECTURES.includes(v);
}));
var init_sha256 = __esmMin((() => {
	new Uint32Array([
		1116352408,
		1899447441,
		3049323471,
		3921009573,
		961987163,
		1508970993,
		2453635748,
		2870763221,
		3624381080,
		310598401,
		607225278,
		1426881987,
		1925078388,
		2162078206,
		2614888103,
		3248222580,
		3835390401,
		4022224774,
		264347078,
		604807628,
		770255983,
		1249150122,
		1555081692,
		1996064986,
		2554220882,
		2821834349,
		2952996808,
		3210313671,
		3336571891,
		3584528711,
		113926993,
		338241895,
		666307205,
		773529912,
		1294757372,
		1396182291,
		1695183700,
		1986661051,
		2177026350,
		2456956037,
		2730485921,
		2820302411,
		3259730800,
		3345764771,
		3516065817,
		3600352804,
		4094571909,
		275423344,
		430227734,
		506948616,
		659060556,
		883997877,
		958139571,
		1322822218,
		1537002063,
		1747873779,
		1955562222,
		2024104815,
		2227730452,
		2361852424,
		2428436474,
		2756734187,
		3204031479,
		3329325298
	]);
})), F32, Writer;
var init_schema = __esmMin((() => {
	init_sha256();
	init_util();
	new Set(`abstract as base bool break byte case catch char checked class const continue decimal default delegate do double
  else enum event explicit extern false finally fixed float for foreach goto if implicit in int interface internal is
  lock long namespace new null object operator out override params private protected public readonly ref return sbyte
  sealed short sizeof stackalloc static string struct switch this throw true try typeof uint ulong unchecked unsafe
  ushort using virtual void volatile while await debugger delete export extends function import instanceof let package
  super var with yield`.split(/\s+/));
	F32 = new DataView(new ArrayBuffer(4));
	Writer = class {
		buf = new Uint8Array(64);
		length = 0;
		get bytes() {
			return this.buf.subarray(0, this.length);
		}
		room(n) {
			if (this.length + n <= this.buf.length) return;
			let size = this.buf.length * 2;
			while (size < this.length + n) size *= 2;
			const grown = new Uint8Array(size);
			grown.set(this.buf.subarray(0, this.length));
			this.buf = grown;
		}
		u8(b) {
			if (this.length === this.buf.length) this.room(1);
			this.buf[this.length++] = b & 255;
		}
		uint(u, width) {
			this.room(width);
			for (let i = 0; i < width; i++) this.buf[this.length++] = Math.floor(u / 2 ** (8 * i)) & 255;
		}
		varuint(n) {
			while (n > 127) {
				this.u8(n & 127 | 128);
				n = Math.floor(n / 128);
			}
			this.u8(n);
		}
		f32(v) {
			F32.setFloat32(0, v, true);
			this.room(4);
			for (let i = 0; i < 4; i++) this.buf[this.length++] = F32.getUint8(i);
		}
		append(bytes) {
			this.room(bytes.length);
			this.buf.set(bytes, this.length);
			this.length += bytes.length;
		}
	};
}));
var init_codegen = __esmMin((() => {
	init_schema();
}));
var TWO_PI_RAW, SIN_QUARTER;
var init_nfixed_table = __esmMin((() => {
	TWO_PI_RAW = 26986075409;
	SIN_QUARTER = [
		0,
		6588395,
		13176774,
		19765122,
		26353424,
		32941664,
		39529826,
		46117895,
		52705856,
		59293692,
		65881389,
		72468931,
		79056303,
		85643488,
		92230472,
		98817239,
		105403774,
		111990060,
		118576083,
		125161827,
		131747276,
		138332416,
		144917230,
		151501702,
		158085819,
		164669563,
		171252920,
		177835874,
		184418409,
		191000511,
		197582163,
		204163350,
		210744057,
		217324267,
		223903967,
		230483139,
		237061769,
		243639842,
		250217341,
		256794251,
		263370557,
		269946243,
		276521294,
		283095695,
		289669429,
		296242481,
		302814837,
		309386480,
		315957395,
		322527566,
		329096979,
		335665617,
		342233465,
		348800508,
		355366730,
		361932116,
		368496651,
		375060318,
		381623102,
		388184989,
		394745962,
		401306007,
		407865107,
		414423247,
		420980412,
		427536587,
		434091755,
		440645902,
		447199012,
		453751070,
		460302060,
		466851967,
		473400776,
		479948470,
		486495035,
		493040456,
		499584716,
		506127800,
		512669694,
		519210381,
		525749847,
		532288075,
		538825051,
		545360759,
		551895183,
		558428309,
		564960121,
		571490604,
		578019742,
		584547519,
		591073921,
		597598933,
		604122538,
		610644721,
		617165468,
		623684762,
		630202589,
		636718933,
		643233779,
		649747111,
		656258914,
		662769172,
		669277872,
		675784996,
		682290530,
		688794459,
		695296767,
		701797439,
		708296459,
		714793813,
		721289485,
		727783459,
		734275721,
		740766255,
		747255046,
		753742079,
		760227338,
		766710808,
		773192474,
		779672321,
		786150333,
		792626495,
		799100792,
		805573208,
		812043729,
		818512339,
		824979024,
		831443766,
		837906553,
		844367368,
		850826195,
		857283021,
		863737830,
		870190606,
		876641334,
		88309e4,
		889536587,
		895981082,
		902423468,
		908863731,
		915301854,
		921737825,
		928171626,
		934603243,
		941032661,
		947459865,
		953884839,
		960307568,
		966728038,
		973146233,
		979562138,
		985975738,
		992387019,
		998795963,
		1005202558,
		1011606787,
		1018008636,
		1024408090,
		1030805132,
		1037199750,
		1043591926,
		1049981647,
		1056368897,
		1062753662,
		1069135926,
		1075515674,
		1081892891,
		1088267562,
		1094639673,
		1101009208,
		1107376152,
		1113740490,
		1120102207,
		1126461289,
		1132817720,
		1139171486,
		1145522571,
		1151870960,
		1158216639,
		1164559593,
		1170899806,
		1177237264,
		1183571952,
		1189903854,
		1196232957,
		1202559245,
		1208882703,
		1215203317,
		1221521071,
		1227835951,
		1234147941,
		1240457028,
		1246763195,
		1253066429,
		1259366714,
		1265664036,
		1271958380,
		1278249730,
		1284538073,
		1290823393,
		1297105676,
		1303384906,
		1309661069,
		1315934151,
		1322204136,
		1328471010,
		1334734758,
		1340995365,
		1347252816,
		1353507098,
		1359758194,
		1366006091,
		1372250773,
		1378492227,
		1384730436,
		1390965388,
		1397197066,
		1403425456,
		1409650544,
		1415872315,
		1422090755,
		1428305848,
		1434517580,
		1440725936,
		1446930903,
		1453132464,
		1459330606,
		1465525315,
		1471716574,
		1477904371,
		1484088690,
		1490269517,
		1496446837,
		1502620636,
		1508790899,
		1514957611,
		1521120759,
		1527280328,
		1533436302,
		1539588668,
		1545737412,
		1551882518,
		1558023973,
		1564161761,
		1570295869,
		1576426281,
		1582552984,
		1588675964,
		1594795204,
		1600910693,
		1607022414,
		1613130353,
		1619234497,
		1625334831,
		1631431340,
		1637524010,
		1643612827,
		1649697776,
		1655778843,
		1661856014,
		1667929275,
		1673998611,
		1680064008,
		1686125451,
		1692182927,
		1698236421,
		1704285919,
		1710331406,
		1716372869,
		1722410293,
		1728443664,
		1734472968,
		1740498191,
		1746519318,
		1752536335,
		1758549228,
		1764557983,
		1770562587,
		1776563023,
		1782559280,
		1788551342,
		1794539195,
		1800522825,
		1806502219,
		1812477362,
		1818448240,
		1824414839,
		1830377145,
		1836335144,
		1842288821,
		1848238164,
		1854183158,
		1860123788,
		1866060042,
		1871991904,
		1877919361,
		1883842400,
		1889761006,
		1895675165,
		1901584863,
		1907490086,
		1913390821,
		1919287054,
		1925178771,
		1931065957,
		1936948599,
		1942826684,
		1948700196,
		1954569124,
		1960433452,
		1966293167,
		1972148255,
		1977998702,
		1983844495,
		1989685620,
		1995522063,
		2001353810,
		2007180848,
		2013003163,
		2018820741,
		2024633568,
		2030441631,
		2036244917,
		2042043411,
		2047837100,
		2053625970,
		2059410008,
		2065189200,
		2070963532,
		2076732991,
		2082497563,
		2088257235,
		2094011993,
		2099761824,
		2105506713,
		2111246649,
		2116981616,
		2122711602,
		2128436593,
		2134156575,
		2139871536,
		2145581461,
		2151286337,
		2156986152,
		2162680890,
		2168370540,
		2174055087,
		2179734519,
		2185408821,
		2191077981,
		2196741986,
		2202400821,
		2208054473,
		2213702930,
		2219346178,
		2224984203,
		2230616993,
		2236244534,
		2241866812,
		2247483816,
		2253095531,
		2258701944,
		2264303042,
		2269898812,
		2275489241,
		2281074316,
		2286654023,
		2292228349,
		2297797281,
		2303360806,
		2308918911,
		2314471584,
		2320018810,
		2325560576,
		2331096871,
		2336627680,
		2342152991,
		2347672791,
		2353187066,
		2358695804,
		2364198992,
		2369696616,
		2375188665,
		2380675124,
		2386155981,
		2391631224,
		2397100839,
		2402564813,
		2408023134,
		2413475788,
		2418922764,
		2424364047,
		2429799626,
		2435229487,
		2440653617,
		2446072005,
		2451484637,
		2456891500,
		2462292582,
		2467687870,
		2473077351,
		2478461013,
		2483838842,
		2489210827,
		2494576955,
		2499937213,
		2505291588,
		2510640068,
		2515982640,
		2521319292,
		2526650010,
		2531974784,
		2537293599,
		2542606444,
		2547913306,
		2553214173,
		2558509031,
		2563797869,
		2569080674,
		2574357434,
		2579628136,
		2584892768,
		2590151318,
		2595403773,
		2600650120,
		2605890348,
		2611124444,
		2616352396,
		2621574191,
		2626789817,
		2631999263,
		2637202515,
		2642399561,
		2647590390,
		2652774988,
		2657953344,
		2663125446,
		2668291281,
		2673450838,
		2678604104,
		2683751066,
		2688891714,
		2694026034,
		2699154015,
		2704275644,
		2709390911,
		2714499801,
		2719602305,
		2724698408,
		2729788101,
		2734871369,
		2739948203,
		2745018589,
		2750082515,
		2755139971,
		2760190943,
		2765235421,
		2770273391,
		2775304843,
		2780329764,
		2785348143,
		2790359968,
		2795365227,
		2800363908,
		2805355999,
		2810341489,
		2815320366,
		2820292619,
		2825258235,
		2830217203,
		2835169511,
		2840115147,
		2845054101,
		2849986360,
		2854911913,
		2859830747,
		2864742853,
		2869648217,
		2874546829,
		2879438676,
		2884323748,
		2889202033,
		2894073520,
		2898938196,
		2903796051,
		2908647073,
		2913491250,
		2918328572,
		2923159027,
		2927982603,
		2932799290,
		2937609075,
		2942411948,
		2947207897,
		2951996911,
		2956778979,
		2961554089,
		2966322230,
		2971083391,
		2975837561,
		2980584729,
		2985324883,
		2990058012,
		2994784105,
		2999503152,
		3004215140,
		3008920059,
		3013617897,
		3018308645,
		3022992289,
		3027668821,
		3032338228,
		3037000500,
		3041655625,
		3046303593,
		3050944393,
		3055578014,
		3060204445,
		3064823674,
		3069435692,
		3074040487,
		3078638049,
		3083228366,
		3087811428,
		3092387225,
		3096955744,
		3101516976,
		3106070910,
		3110617535,
		3115156841,
		3119688816,
		3124213451,
		3128730733,
		3133240654,
		3137743202,
		3142238366,
		3146726136,
		3151206502,
		3155679453,
		3160144978,
		3164603066,
		3169053709,
		3173496894,
		3177932612,
		3182360851,
		3186781603,
		3191194855,
		3195600598,
		3199998822,
		3204389516,
		3208772670,
		3213148273,
		3217516315,
		3221876786,
		3226229675,
		3230574973,
		3234912670,
		3239242754,
		3243565216,
		3247880045,
		3252187232,
		3256486766,
		3260778637,
		3265062836,
		3269339351,
		3273608174,
		3277869293,
		3282122699,
		3286368382,
		3290606332,
		3294836538,
		3299058992,
		3303273682,
		3307480600,
		3311679735,
		3315871077,
		3320054617,
		3324230344,
		3328398249,
		3332558322,
		3336710553,
		3340854932,
		3344991450,
		3349120097,
		3353240863,
		3357353739,
		3361458715,
		3365555780,
		3369644927,
		3373726144,
		3377799422,
		3381864752,
		3385922125,
		3389971529,
		3394012957,
		3398046399,
		3402071844,
		3406089285,
		3410098710,
		3414100111,
		3418093478,
		3422078802,
		3426056074,
		3430025284,
		3433986423,
		3437939481,
		3441884449,
		3445821319,
		3449750080,
		3453670723,
		3457583240,
		3461487620,
		3465383855,
		3469271936,
		3473151854,
		3477023598,
		3480887161,
		3484742533,
		3488589706,
		3492428669,
		3496259414,
		3500081932,
		3503896214,
		3507702251,
		3511500034,
		3515289554,
		3519070803,
		3522843770,
		3526608449,
		3530364828,
		3534112901,
		3537852657,
		3541584088,
		3545307186,
		3549021941,
		3552728345,
		3556426389,
		3560116064,
		3563797363,
		3567470275,
		3571134792,
		3574790907,
		3578438609,
		3582077892,
		3585708745,
		3589331160,
		3592945130,
		3596550645,
		3600147697,
		3603736278,
		3607316378,
		3610887990,
		3614451106,
		3618005716,
		3621551813,
		3625089388,
		3628618433,
		3632138939,
		3635650898,
		3639154303,
		3642649144,
		3646135414,
		3649613104,
		3653082206,
		3656542712,
		3659994613,
		3663437903,
		3666872572,
		3670298613,
		3673716017,
		3677124776,
		3680524883,
		3683916329,
		3687299106,
		3690673207,
		3694038624,
		3697395348,
		3700743371,
		3704082687,
		3707413286,
		3710735162,
		3714048305,
		3717352710,
		3720648367,
		3723935269,
		3727213408,
		3730482776,
		3733743367,
		3736995171,
		3740238183,
		3743472393,
		3746697794,
		3749914379,
		3753122140,
		3756321069,
		3759511160,
		3762692404,
		3765864794,
		3769028322,
		3772182982,
		3775328765,
		3778465665,
		3781593674,
		3784712784,
		3787822988,
		3790924279,
		3794016650,
		3797100093,
		3800174601,
		3803240167,
		3806296784,
		3809344444,
		3812383140,
		3815412866,
		3818433613,
		3821445375,
		3824448145,
		3827441916,
		3830426680,
		3833402431,
		3836369162,
		3839326865,
		3842275534,
		3845215161,
		3848145741,
		3851067265,
		3853979728,
		3856883122,
		3859777440,
		3862662676,
		3865538822,
		3868405873,
		3871263820,
		3874112659,
		3876952381,
		3879782980,
		3882604450,
		3885416784,
		3888219974,
		3891014016,
		3893798902,
		3896574625,
		3899341179,
		3902098557,
		3904846754,
		3907585762,
		3910315575,
		3913036187,
		3915747591,
		3918449781,
		3921142750,
		3923826493,
		3926501002,
		3929166272,
		3931822297,
		3934469069,
		3937106583,
		3939734833,
		3942353812,
		3944963515,
		3947563934,
		3950155065,
		3952736900,
		3955309435,
		3957872662,
		3960426576,
		3962971170,
		3965506439,
		3968032378,
		3970548979,
		3973056236,
		3975554145,
		3978042699,
		3980521892,
		3982991719,
		3985452174,
		3987903250,
		3990344942,
		3992777245,
		3995200152,
		3997613658,
		4000017757,
		4002412444,
		4004797713,
		4007173558,
		4009539974,
		4011896955,
		4014244496,
		4016582591,
		4018911234,
		4021230421,
		4023540145,
		4025840401,
		4028131185,
		4030412489,
		4032684310,
		4034946641,
		4037199478,
		4039442815,
		4041676647,
		4043900968,
		4046115773,
		4048321058,
		4050516816,
		4052703044,
		4054879734,
		4057046884,
		4059204486,
		4061352537,
		4063491032,
		4065619964,
		4067739330,
		4069849124,
		4071949341,
		4074039976,
		4076121025,
		4078192482,
		4080254343,
		4082306603,
		4084349257,
		4086382299,
		4088405726,
		4090419533,
		4092423715,
		4094418266,
		4096403184,
		4098378461,
		4100344095,
		4102300081,
		4104246413,
		4106183088,
		4108110101,
		4110027446,
		4111935121,
		4113833119,
		4115721438,
		4117600071,
		4119469016,
		4121328267,
		4123177820,
		4125017671,
		4126847815,
		4128668249,
		4130478967,
		4132279966,
		4134071241,
		4135852789,
		4137624604,
		4139386683,
		4141139022,
		4142881616,
		4144614462,
		4146337555,
		4148050891,
		4149754467,
		4151448277,
		4153132319,
		4154806588,
		4156471081,
		4158125793,
		4159770720,
		4161405860,
		4163031206,
		4164646757,
		4166252509,
		4167848456,
		4169434596,
		4171010925,
		4172577440,
		4174134136,
		4175681009,
		4177218057,
		4178745276,
		4180262661,
		4181770210,
		4183267919,
		4184755784,
		4186233802,
		4187701970,
		4189160283,
		4190608739,
		4192047334,
		4193476065,
		4194894928,
		4196303920,
		4197703038,
		4199092278,
		4200471637,
		4201841112,
		4203200700,
		4204550397,
		4205890201,
		4207220108,
		4208540114,
		4209850218,
		4211150416,
		4212440704,
		4213721080,
		4214991540,
		4216252083,
		4217502704,
		4218743401,
		4219974170,
		4221195010,
		4222405917,
		4223606888,
		4224797921,
		4225979012,
		4227150159,
		4228311359,
		4229462610,
		4230603908,
		4231735252,
		4232856637,
		4233968062,
		4235069525,
		4236161021,
		4237242550,
		4238314108,
		4239375693,
		4240427302,
		4241468933,
		4242500584,
		4243522251,
		4244533933,
		4245535628,
		4246527332,
		4247509043,
		4248480760,
		4249442480,
		4250394200,
		4251335919,
		4252267634,
		4253189343,
		4254101044,
		4255002735,
		4255894413,
		4256776076,
		4257647723,
		4258509352,
		4259360959,
		4260202544,
		4261034104,
		4261855638,
		4262667143,
		4263468618,
		4264260060,
		4265041468,
		4265812840,
		4266574174,
		4267325469,
		4268066722,
		4268797931,
		4269519096,
		4270230215,
		4270931285,
		4271622305,
		4272303274,
		4272974189,
		4273635050,
		4274285855,
		4274926601,
		4275557289,
		4276177915,
		4276788480,
		4277388980,
		4277979416,
		4278559785,
		4279130086,
		4279690318,
		4280240479,
		4280780569,
		4281310585,
		4281830528,
		4282340394,
		4282840184,
		4283329896,
		4283809529,
		4284279082,
		4284738553,
		4285187942,
		4285627247,
		4286056468,
		4286475604,
		4286884652,
		4287283614,
		4287672487,
		4288051271,
		4288419964,
		4288778567,
		4289127078,
		4289465495,
		4289793820,
		4290112050,
		4290420185,
		4290718224,
		4291006167,
		4291284012,
		4291551760,
		4291809410,
		4292056960,
		4292294411,
		4292521761,
		4292739011,
		4292946160,
		4293143206,
		4293330151,
		4293506993,
		4293673732,
		4293830368,
		4293976900,
		4294113327,
		4294239650,
		4294355869,
		4294461982,
		4294557990,
		4294643893,
		4294719690,
		4294785381,
		4294840966,
		4294886444,
		4294921817,
		4294947083,
		4294962243,
		4294967296
	];
}));
function negateLimbs(l) {
	let carry = 1;
	return l.map((x) => {
		const y = (~x & 65535) + carry;
		carry = y >>> 16;
		return y & 65535;
	});
}
function rawLimbs(v) {
	const hi = v.hi >>> 0;
	const lo = v.lo >>> 0;
	return [
		lo & 65535,
		lo >>> 16,
		hi & 65535,
		hi >>> 16
	];
}
function magnitude(v) {
	return isNegative(v) ? negateLimbs(rawLimbs(v)) : rawLimbs(v);
}
function fromLimbs(l, negative) {
	let low = [
		l[0] ?? 0,
		l[1] ?? 0,
		l[2] ?? 0,
		l[3] ?? 0
	];
	if (negative) low = negateLimbs(low);
	return {
		hi: low[3] << 16 | low[2] | 0,
		lo: low[1] << 16 | low[0] | 0
	};
}
function numberLimbs(n, length) {
	const out = [];
	for (let i = 0; i < length; i++) {
		out.push(n % 65536);
		n = Math.floor(n / 65536);
	}
	return out;
}
function mulLimbs(a, b) {
	const out = new Array(a.length + b.length).fill(0);
	for (let i = 0; i < a.length; i++) {
		let carry = 0;
		for (let j = 0; j < b.length; j++) {
			const t = out[i + j] + a[i] * b[j] + carry;
			out[i + j] = t % 65536;
			carry = Math.floor(t / 65536);
		}
		for (let k = i + b.length; carry > 0; k++) {
			const t = out[k] + carry;
			out[k] = t % 65536;
			carry = Math.floor(t / 65536);
		}
	}
	return out;
}
function compareLimbs(a, b) {
	for (let i = Math.max(a.length, b.length) - 1; i >= 0; i--) {
		const d = (a[i] ?? 0) - (b[i] ?? 0);
		if (d !== 0) return d;
	}
	return 0;
}
function subLimbs(a, b) {
	let borrow = 0;
	for (let i = 0; i < a.length; i++) {
		let t = a[i] - (b[i] ?? 0) - borrow;
		borrow = t < 0 ? 1 : 0;
		if (t < 0) t += 65536;
		a[i] = t;
	}
}
function divLimbs(n, d) {
	const q = new Array(n.length).fill(0);
	const r = new Array(d.length + 1).fill(0);
	for (let bit = n.length * 16 - 1; bit >= 0; bit--) {
		let carry = n[bit >>> 4] >>> (bit & 15) & 1;
		for (let i = 0; i < r.length; i++) {
			const t = r[i] << 1 | carry;
			r[i] = t & 65535;
			carry = t >>> 16;
		}
		if (compareLimbs(r, d) >= 0) {
			subLimbs(r, d);
			q[bit >>> 4] |= 1 << (bit & 15);
		}
	}
	return q;
}
function divSmall(n, m) {
	let q = 0;
	let r = 0;
	for (let i = n.length - 1; i >= 0; i--) {
		const cur = r * 65536 + n[i];
		const d = Math.floor(cur / m);
		r = cur - d * m;
		q = q * 65536 + d;
	}
	return {
		q,
		r
	};
}
function add(a, b) {
	const lo = (a.lo >>> 0) + (b.lo >>> 0);
	return {
		hi: a.hi + b.hi + (lo > 4294967295 ? 1 : 0) | 0,
		lo: lo | 0
	};
}
function sub(a, b) {
	const lo = (a.lo >>> 0) - (b.lo >>> 0);
	return {
		hi: a.hi - b.hi - (lo < 0 ? 1 : 0) | 0,
		lo: lo | 0
	};
}
function mul(a, b) {
	let p = mulLimbs(magnitude(a), magnitude(b));
	if (isNegative(a) !== isNegative(b)) p = negateLimbs(p);
	return fromLimbs(p.slice(2, 6), false);
}
function div(a, b) {
	if (isZero(b)) return isZero(a) ? { ...ZERO } : isNegative(a) ? { ...MIN } : { ...MAX };
	const q = divLimbs([
		0,
		0,
		...magnitude(a)
	], magnitude(b));
	const negative = isNegative(a) !== isNegative(b);
	if (compareLimbs(q, negative ? [
		0,
		0,
		0,
		32768
	] : [
		65535,
		65535,
		65535,
		32767
	]) > 0) return negative ? { ...MIN } : { ...MAX };
	return fromLimbs(q, negative);
}
function sqrt(a) {
	if (isNegative(a) || isZero(a)) return { ...ZERO };
	const n = [
		0,
		0,
		...rawLimbs(a)
	];
	let s = Math.floor(Math.sqrt(((a.hi >>> 0) * 2 ** 32 + (a.lo >>> 0)) * 2 ** 32));
	const square = (x) => {
		const l = numberLimbs(x, 3);
		return mulLimbs(l, l);
	};
	while (s > 0 && compareLimbs(square(s), n) > 0) s--;
	while (compareLimbs(square(s + 1), n) <= 0) s++;
	return {
		hi: Math.floor(s / 2 ** 32) | 0,
		lo: s % 2 ** 32 | 0
	};
}
function table(i) {
	i = (i % 4096 + 4096) % 4096;
	const j = i % 1024;
	switch (i >>> 10) {
		case 0: return SIN_QUARTER[j];
		case 1: return SIN_QUARTER[1024 - j];
		case 2: return -SIN_QUARTER[j];
		default: return -SIN_QUARTER[1024 - j];
	}
}
function interpolate(a, shift) {
	let r = divSmall(magnitude(a), TWO_PI_RAW).r;
	if (isNegative(a) && r !== 0) r = TWO_PI_RAW - r;
	const t = r * 4096;
	let seg = Math.floor(t / TWO_PI_RAW);
	let rem = t - seg * TWO_PI_RAW;
	if (rem < 0) {
		seg--;
		rem += TWO_PI_RAW;
	} else if (rem >= 26986075409) {
		seg++;
		rem -= TWO_PI_RAW;
	}
	const s0 = table(seg + shift);
	const delta = table(seg + shift + 1) - s0;
	const { q, r: left } = divSmall(mulLimbs(numberLimbs(Math.abs(delta), 2), numberLimbs(rem, 3)), TWO_PI_RAW);
	const v = s0 + (delta < 0 ? -(q + (left > 0 ? 1 : 0)) : q);
	const hi = Math.floor(v / 2 ** 32);
	return {
		hi: hi | 0,
		lo: v - hi * 2 ** 32 | 0
	};
}
var MAX, MIN, ZERO, isNegative, isZero, NFixed;
var init_nfixed = __esmMin((() => {
	init_nfixed_table();
	MAX = Object.freeze({
		hi: 2147483647,
		lo: -1
	});
	MIN = Object.freeze({
		hi: -2147483648,
		lo: 0
	});
	ZERO = Object.freeze({
		hi: 0,
		lo: 0
	});
	isNegative = (v) => v.hi < 0;
	isZero = (v) => v.hi === 0 && v.lo === 0;
	NFixed = {
		ONE: Object.freeze({
			hi: 1,
			lo: 0
		}),
		ZERO,
		MAX,
		MIN,
		fromInt(n) {
			return {
				hi: n | 0,
				lo: 0
			};
		},
		fromRatio(num, den) {
			return div(NFixed.fromInt(num), NFixed.fromInt(den));
		},
		add,
		sub,
		mul,
		div,
		sqrt,
		sin(a) {
			return interpolate(a, 0);
		},
		cos(a) {
			return interpolate(a, 1024);
		}
	};
}));
function build(lengths, n) {
	const counts = new Uint16Array(16);
	for (let s = 0; s < n; s++) counts[lengths[s]]++;
	const offs = new Uint16Array(16);
	let left = 1;
	for (let len = 1; len < 16; len++) {
		left = left * 2 - counts[len];
		if (left < 0) throw new Bad("over-subscribed code");
	}
	for (let len = 1; len < 15; len++) offs[len + 1] = offs[len] + counts[len];
	const symbols = new Uint16Array(n);
	for (let s = 0; s < n; s++) if (lengths[s] !== 0) symbols[offs[lengths[s]]++] = s;
	return {
		code: {
			counts,
			symbols
		},
		left: counts[0] === n ? 0 : left
	};
}
var Bad;
var init_inflate = __esmMin((() => {
	Bad = class extends Error {};
	(() => {
		const lengths = new Uint8Array(288);
		lengths.fill(8, 0, 144);
		lengths.fill(9, 144, 256);
		lengths.fill(7, 256, 280);
		lengths.fill(8, 280, 288);
		return {
			lit: build(lengths, 288).code,
			dist: build(new Uint8Array(30).fill(5), 30).code
		};
	})();
}));
var init_payload = __esmMin((() => {
	init_frames();
	init_inflate();
	init_schema();
	init_util();
	new Writer();
	new TextEncoder();
	new TextDecoder("utf-8", {
		fatal: true,
		ignoreBOM: true
	});
}));
var init_protocol = __esmMin((() => {
	init_constants();
	init_frames();
	init_control();
	init_tickets();
	init_manifest();
	init_schema();
	init_codegen();
	init_nfixed();
	init_inflate();
	init_payload();
}));
init_protocol();
const RELAY_BOUNDS = {
	joinedMaxBytes: 57344,
	stateKeyMaxChars: 64,
	sharedStateMaxBytes: 30720,
	playerStateMaxBytes: 1024,
	privateMaxBytes: 4096,
	inputLogMaxBytes: 8388608,
	inputLogMinInputs: 6e4,
	catchUpRecheckMs: 50,
	checksumHorizonFrames: 600,
	validatorDeadlineMs: 5e3,
	validatorQueueMax: 64,
	catchUpQueueMaxBytes: 196608,
	maxInputBytesDefault: 256,
	catchUpAllowanceBytes: 16777216,
	catchUpAllowanceRefillMs: 6e5,
	catchUpStallMs: 3e3,
	catchUpCooldownMs: 3e4,
	catchUpHoldMaxBytes: 1048576,
	catchUpHoldEntryOverheadBytes: 256,
	catchUpHoldMaxEntries: 4096,
	catchUpHoldHostMaxBytes: 33554432,
	catchUpDeadlineMinMs: 6e4,
	catchUpDeadlineBytesPerSecond: 16384,
	maxInputBytesMax: 4096,
	nonHostSharedMaxBytes: 8192,
	validatorSeatMax: 16
};
const WAITING_ROOM = {
	countdownMs: 3e3,
	readyCheckMs: 1e4,
	rttMaxMs: 1e4,
	rttCheckMs: 1e3,
	rttRefreshMinMs: 5e3,
	rttRefreshMinDeltaMs: 10
};
const MAX_PLAYERS = 16;
const MAX_SPECTATORS = 50;
const SPECTATOR_SLOT_BASE = MAX_PLAYERS;
const BURST_FACTOR = 1.5;
const VIOLATION_WINDOW_MS = 6e4;
const MAX_VIOLATIONS = 10;
const MAX_TIMERS = 64;
const LOG_CHUNK_BYTES = 1 << 20;
const LOG_RECORD_HEADER = 9;
const ARCHITECTURES = new Set([
	"sync",
	"turns-live",
	"lockstep"
]);
const ID_RE$1 = /^[A-Za-z0-9_:-]{1,64}$/;
const REQUEST_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const PLAYER_ROLES = new Set(["player", "creator"]);
const isTeam = (link) => link.conn.claims.role === "creator";
const down = (type, fields = {}) => ({
	type,
	protocol: 1,
	...fields
});
const jsonBytes = (v) => Buffer.byteLength(JSON.stringify(v) ?? "null");
const wsBytes = (n) => n + (n < 126 ? 2 : n < 65536 ? 4 : 10);
function isPlainObject(v) {
	if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
	const proto = Object.getPrototypeOf(v);
	return proto === Object.prototype || proto === null;
}
var InputLog = class {
	#chunks = [];
	#ends = [];
	#maxChunks;
	#ledger;
	constructor(maxBytes, ledger) {
		this.#maxChunks = Math.floor(maxBytes / LOG_CHUNK_BYTES);
		this.#ledger = ledger;
	}
	release() {
		this.#ledger.logBytes -= this.#chunks.length * LOG_CHUNK_BYTES;
		this.#chunks.length = 0;
		this.#ends.length = 0;
	}
	append(slot, channel, reliable, payload) {
		const size = LOG_RECORD_HEADER + payload.byteLength;
		let last = this.#chunks.length - 1;
		if (last < 0 || this.#ends[last] + size > LOG_CHUNK_BYTES) {
			if (this.#chunks.length >= this.#maxChunks) return false;
			if (this.#ledger.logBytes + LOG_CHUNK_BYTES > this.#ledger.logBudget) return false;
			this.#ledger.logBytes += LOG_CHUNK_BYTES;
			this.#chunks.push(Buffer.allocUnsafeSlow(LOG_CHUNK_BYTES));
			this.#ends.push(0);
			last++;
		}
		const chunk = this.#chunks[last];
		let at = this.#ends[last];
		chunk.writeUInt16LE(slot, at);
		chunk.writeUInt16LE(channel, at + 2);
		chunk.writeUInt8(reliable ? 1 : 0, at + 4);
		chunk.writeUInt32LE(payload.byteLength, at + 5);
		at += LOG_RECORD_HEADER;
		chunk.set(payload, at);
		this.#ends[last] = at + payload.byteLength;
		return true;
	}
	start() {
		return {
			chunk: 0,
			offset: 0
		};
	}
	peek(cursor) {
		let { chunk, offset } = cursor;
		if (chunk < this.#chunks.length && offset >= this.#ends[chunk]) {
			chunk++;
			offset = 0;
		}
		if (chunk >= this.#chunks.length || offset >= this.#ends[chunk]) return null;
		const buf = this.#chunks[chunk];
		const length = buf.readUInt32LE(offset + 5);
		const start = offset + LOG_RECORD_HEADER;
		return {
			frame: {
				kind: FRAME_KIND.input,
				reliable: buf.readUInt8(offset + 4) === 1,
				latestWins: false,
				compressed: false,
				channel: buf.readUInt16LE(offset + 2),
				from: buf.readUInt16LE(offset),
				payload: buf.subarray(start, start + length)
			},
			next: {
				chunk,
				offset: start + length
			}
		};
	}
};
function checkMode(info, validator) {
	const mode = info.mode;
	const rate = (v) => v === void 0 || Number.isSafeInteger(v) && v >= 1 && v <= 1e4;
	if (!isPlainObject(mode)) throw new TypeError("relay rooms need a mode");
	if (typeof mode.id !== "string" || !ID_RE$1.test(mode.id)) throw new TypeError("bad mode id");
	if (!ARCHITECTURES.has(mode.architecture)) throw new TypeError(`relay rooms don't serve ${String(mode.architecture)}`);
	if (!Number.isSafeInteger(mode.spectators) || mode.spectators < 0 || mode.spectators > MAX_SPECTATORS) throw new TypeError("bad spectators");
	if (mode.architecture === "lockstep" && mode.spectators !== 0) throw new TypeError("lockstep rooms have no spectators");
	if (mode.transport !== "bridge" && mode.transport !== "direct") throw new TypeError("bad transport");
	if (typeof mode.validator !== "boolean" || mode.validator && !validator) throw new TypeError("a validator mode needs a validator endpoint");
	if (!rate(mode.maxMessagesPerSecond) || !rate(mode.maxInputHz)) throw new TypeError("bad rate caps");
	const inputBytes = mode.maxInputBytes;
	if (inputBytes !== void 0 && !(Number.isSafeInteger(inputBytes) && inputBytes >= 1 && inputBytes <= RELAY_BOUNDS.maxInputBytesMax)) throw new TypeError("bad maxInputBytes");
	const bytes = mode.maxMessageBytes;
	if (bytes !== void 0 && !(Number.isSafeInteger(bytes) && bytes >= 1 && bytes <= LIMITS.roomFrameCapBytes - 64)) throw new TypeError("bad maxMessageBytes");
	if (info.capacity > MAX_PLAYERS) throw new TypeError("a relay room holds at most 16 players");
	const min = mode.minPlayers;
	if (min !== void 0 && !(Number.isSafeInteger(min) && min >= 1 && min <= info.capacity)) throw new TypeError("bad minPlayers");
	if (mode.autoStart !== void 0 && typeof mode.autoStart !== "boolean") throw new TypeError("bad autoStart");
	return mode;
}
function createRelayRooms(options) {
	const ledger = {
		total: 0,
		links: new Set(),
		logBytes: 0,
		logBudget: options.inputLogBudgetBytes ?? Infinity
	};
	return (info) => new RelayRoom(info, checkMode(info, options.validator), options, ledger);
}
var RelayRoom = class {
	#info;
	#mode;
	#clock;
	#region;
	#validator;
	#log;
	#lockstep;
	#maxBytes;
	#msgRate;
	#inputRate;
	#maxPlayers;
	#seats = new Map();
	#pending = new Map();
	#links = new Map();
	#shared = new Map();
	#sharedValueBytes = 0;
	#sharedRevBytes = 0;
	#openCount = 0;
	#openValueBytes = 0;
	#openRevBytes = 0;
	#timers = new Map();
	#inputLog;
	#desynced = false;
	#capped = false;
	#matchOver = false;
	#hostPid = null;
	#liveSpectators = 0;
	#closed = false;
	#calls = [];
	#calling = false;
	#actionsBySeat = new Map();
	#knownByValidator = new Set();
	#endingOne = new Set();
	#maxInputBytes;
	#minPlayers;
	#autoStart;
	#phase = "waiting";
	#startsAt = 0;
	#results;
	#countdownTimer = null;
	#readyCheck = null;
	#rttTimer = null;
	#catchUpAllowance = new Map();
	#ledger;
	#logWireBytes = 0;
	#catchUpCooldown = new Map();
	#server;
	#migrating = null;
	#decideTimer = null;
	#heldJoins = new Map();
	constructor(info, mode, options, ledger) {
		this.#ledger = ledger;
		this.#inputLog = new InputLog(RELAY_BOUNDS.inputLogMaxBytes, ledger);
		this.#info = info;
		this.#mode = mode;
		this.#clock = options.clock;
		this.#region = options.region ?? "local";
		this.#validator = mode.validator ? options.validator : null;
		this.#log = options.log ?? (() => {});
		this.#lockstep = mode.architecture === "lockstep";
		this.#maxBytes = mode.maxMessageBytes ?? LIMITS.maxMessageBytes;
		this.#msgRate = mode.maxMessagesPerSecond ?? LIMITS.maxMessagesPerSecond;
		this.#inputRate = mode.maxInputHz ?? LIMITS.maxInputHz;
		this.#maxPlayers = Math.min(info.capacity, MAX_PLAYERS);
		this.#maxInputBytes = mode.maxInputBytes ?? RELAY_BOUNDS.maxInputBytesDefault;
		this.#minPlayers = mode.minPlayers ?? 1;
		this.#autoStart = this.#lockstep || mode.autoStart === true;
		if (!this.#lockstep && typeof info.hostPid === "string") this.#hostPid = info.hostPid;
		this.#server = options.server?.(info) ?? null;
		if (this.#server) this.#openServer(this.#server);
		this.#rttTimer = this.#clock.setTimeout(() => this.#refreshRtts(), WAITING_ROOM.rttCheckMs);
		if (this.#validator) this.#call({
			op: "open",
			roomId: info.roomId,
			roomEpoch: info.roomEpoch,
			gameId: info.gameId,
			gameVersion: info.gameVersion,
			mode: mode.id
		});
	}
	admit(ticket) {
		const { claims, seatId } = ticket;
		const status = this.#seats.get(seatId)?.status;
		const returning = this.#matchOver && (status === "held" || status === "away");
		if (this.#matchOver && !returning) return {
			ok: false,
			code: "match_over"
		};
		const spectator = claims.role === "spectator";
		if (!spectator && !PLAYER_ROLES.has(claims.role)) return {
			ok: false,
			code: "wrong_role"
		};
		if (claims.transport === "direct" && this.#mode.transport === "bridge") return {
			ok: false,
			code: "wrong_transport"
		};
		if (claims.protocol !== ticket.protocol) return {
			ok: false,
			code: "wrong_protocol"
		};
		if (spectator && (this.#lockstep || this.#mode.spectators === 0)) return {
			ok: false,
			code: "spectators_off"
		};
		if (!spectator && !returning && (this.#capped || this.#coolingDown(ticket.pid))) return {
			ok: false,
			code: "catch_up_unavailable"
		};
		const pending = this.#pending.get(seatId);
		if (!this.#seats.has(seatId) && !pending) {
			if (spectator && this.#count(true) >= this.#mode.spectators) return {
				ok: false,
				code: "spectators_full"
			};
			if (!spectator && this.#count(false) >= this.#maxPlayers) return {
				ok: false,
				code: "room_full"
			};
		}
		if (pending) pending.count++;
		else this.#pending.set(seatId, {
			count: 1,
			spectator
		});
		let done = false;
		return {
			ok: true,
			cancel: () => {
				if (done) return;
				done = true;
				this.#endAdmission(seatId);
				const seat = this.#seats.get(seatId);
				const refusing = this.#matchOver || this.#capped;
				if (seat && !this.#pending.has(seatId) && (seat.status === "away" || refusing && seat.status === "held")) {
					this.#removeSeat(seat, "left");
					this.#checkMatchOver();
				}
			}
		};
	}
	#coolingDown(pid) {
		const until = this.#catchUpCooldown.get(pid);
		if (until === void 0) return false;
		if (this.#clock.now() < until) return true;
		this.#catchUpCooldown.delete(pid);
		return false;
	}
	#endAdmission(seatId) {
		const pending = this.#pending.get(seatId);
		if (!pending) return;
		if (--pending.count <= 0) this.#pending.delete(seatId);
	}
	#count(spectators) {
		let n = 0;
		for (const seat of this.#seats.values()) if (seat.spectator === spectators) n++;
		for (const [seatId, p] of this.#pending) if (p.spectator === spectators && !this.#seats.has(seatId)) n++;
		return n;
	}
	join(conn) {
		this.#endAdmission(conn.seatId);
		if (this.#closed) return;
		if (this.#migrating && this.#hostPid !== null && conn.claims.role !== "spectator") {
			this.#heldJoins.set(conn.connectionId, conn);
			return;
		}
		const claims = conn.claims;
		const refusal = this.#matchOver ? "match_over" : this.#capped && claims.role !== "spectator" ? "catch_up_unavailable" : null;
		if (refusal) {
			const seat = this.#seats.get(conn.seatId);
			if (seat && (seat.status === "held" || seat.status === "away")) this.#removeSeat(seat, "left");
			conn.end(refusal);
			this.#checkMatchOver();
			return;
		}
		let seat = this.#seats.get(conn.seatId);
		const previous = seat?.status;
		if (!seat) {
			const spectator = claims.role === "spectator";
			seat = {
				seatId: conn.seatId,
				pid: conn.pid,
				spectator,
				slot: this.#freeSlot(spectator),
				name: String(claims.name),
				color: Number(claims.color),
				guest: claims.guest === true,
				status: "live",
				link: null,
				state: new Map(),
				lastFrame: -1,
				violations: [],
				checksums: new Map(),
				highestChecksum: -1,
				ready: false,
				rttShown: void 0,
				rttRefreshedAt: -Infinity
			};
			this.#seats.set(seat.seatId, seat);
		}
		let mineVersion;
		if (this.#server && !seat.spectator) mineVersion = this.#visit(seat);
		seat.name = String(claims.name);
		seat.color = Number(claims.color);
		seat.status = "live";
		const now = this.#clock.now();
		const link = {
			conn,
			seat,
			messages: {
				tokens: this.#msgRate * BURST_FACTOR,
				at: now,
				rate: this.#msgRate
			},
			inputs: {
				tokens: this.#inputRate * BURST_FACTOR,
				at: now,
				rate: this.#inputRate
			},
			seq: new Map(),
			catchUp: null,
			catchUpTimer: null,
			held: [],
			heldCost: 0,
			joinedAt: now,
			logAtJoin: 0,
			catchUpWritten: 0,
			deadlineAt: 0,
			owed: 0,
			owedAt: now,
			endOverflow: () => this.#endCatchUp(link, "overflow"),
			sentWire: 0,
			lastQueued: 0,
			lastSent: 0,
			progressAt: now
		};
		seat.link = link;
		this.#links.set(conn.connectionId, link);
		const self = seat.seatId;
		if (seat.spectator) {
			this.#liveSpectators++;
			this.#sendJoined(link);
			this.#afterJoined(link);
			this.#tellSpectatorCount(self);
			return;
		}
		const takeOver = this.#server !== null && !this.#migrating && this.#hostPid !== null && isTeam(link) && !this.#teamHosts();
		const newHost = !this.#lockstep && this.#hostPid === null || takeOver;
		if (newHost) this.#hostPid = seat.pid;
		seat.rttShown = void 0;
		this.#sendJoined(link, mineVersion);
		this.#afterJoined(link);
		if (this.#lockstep) this.#startCatchUp(link, now);
		if (newHost && this.#migrating) this.#askToMigrate(link);
		if (previous !== "away") this.#broadcast(down("nf:room:player", {
			event: "join",
			player: this.#card(seat, false)
		}), link, self);
		if (newHost) this.#broadcast(down("nf:room:host", { pid: seat.pid }), link, self);
		if (this.#validator) this.#call({
			op: "join",
			roomId: this.#info.roomId,
			player: this.#vplayer(seat),
			rejoined: previous !== void 0
		}, void 0, self);
		this.#playersChanged(self);
	}
	leave(conn, info) {
		if (this.#heldJoins.delete(conn.connectionId)) return;
		const link = this.#links.get(conn.connectionId);
		if (!link) return;
		this.#links.delete(conn.connectionId);
		this.#clock.clearTimeout(link.catchUpTimer);
		this.#clock.clearTimeout(link.resyncTimer);
		this.#releaseHeld(link);
		const seat = link.seat;
		if (seat.link === link) seat.link = null;
		if (seat.spectator) {
			this.#liveSpectators--;
			if (info.held) seat.status = "held";
			else this.#seats.delete(seat.seatId);
			this.#tellSpectatorCount(seat.seatId);
			return;
		}
		if (info.code === 4e3 && this.#endingOne.delete(conn.connectionId)) {
			this.#removeSeat(seat, "left");
			this.#checkMatchOver();
			this.#playersChanged(seat.seatId);
			return;
		}
		if (info.code === 4e3) return;
		if (info.code === 4009) {
			seat.status = "away";
			return;
		}
		if (!info.held) this.#removeSeat(seat, info.code === 4003 ? "kicked" : "left");
		else {
			seat.status = "held";
			this.#broadcast(down("nf:room:player", {
				event: "leave",
				player: this.#leaveCard(seat),
				reason: "disconnected"
			}), void 0, seat.seatId);
			if (this.#validator) this.#leaveCall(seat, "disconnected");
			if (seat.pid === this.#hostPid) this.#electHost(seat.seatId);
		}
		this.#checkMatchOver();
		this.#playersChanged(seat.seatId);
		if (this.#migrating && this.#hostPid === null) {
			const [next] = this.#heldJoins.values();
			if (next) {
				this.#heldJoins.delete(next.connectionId);
				this.join(next);
			}
		}
	}
	#checkMatchOver() {
		if (!this.#capped || this.#matchOver) return;
		for (const link of this.#links.values()) if (!link.seat.spectator) return;
		this.#matchOver = true;
		this.#log({
			event: "relay.match_over",
			roomId: this.#info.roomId,
			reason: "input log capped, no live player"
		});
	}
	ended() {
		return this.#matchOver ? "match_over" : void 0;
	}
	hostPid() {
		return this.#hostPid;
	}
	phase() {
		return this.#phase === "started" ? "match" : this.#phase === "over" ? "over" : "waiting";
	}
	seatExpired(expired) {
		const seat = this.#seats.get(expired.seatId);
		if (!seat || seat.status !== "held") return;
		if (seat.spectator) this.#seats.delete(seat.seatId);
		else this.#removeSeat(seat, "timeout");
	}
	close(reason) {
		this.#closed = true;
		this.#inputLog.release();
		for (const handle of this.#timers.values()) this.#clock.clearTimeout(handle);
		this.#timers.clear();
		this.#clock.clearTimeout(this.#countdownTimer);
		this.#clock.clearTimeout(this.#rttTimer);
		this.#clock.clearTimeout(this.#decideTimer);
		for (const link of this.#links.values()) this.#clock.clearTimeout(link.resyncTimer);
		if (this.#validator) this.#call({
			op: "close",
			roomId: this.#info.roomId,
			reason
		});
	}
	#removeSeat(seat, reason) {
		this.#seats.delete(seat.seatId);
		if (this.#server) this.#evictMines(this.#server);
		this.#broadcast(down("nf:room:player", {
			event: "leave",
			player: this.#leaveCard(seat),
			reason
		}), void 0, seat.seatId);
		if (this.#validator) this.#leaveCall(seat, reason);
		if (seat.pid === this.#hostPid) this.#electHost(seat.seatId);
	}
	#freeSlot(spectator) {
		const used = new Set();
		for (const s of this.#seats.values()) if (s.spectator === spectator) used.add(s.slot);
		let slot = spectator ? SPECTATOR_SLOT_BASE : 0;
		while (used.has(slot)) slot++;
		return slot;
	}
	#teamHosts() {
		for (const link of this.#links.values()) if (link.seat.pid === this.#hostPid && isTeam(link)) return true;
		return false;
	}
	#electHost(cause) {
		if (this.#lockstep) return;
		let best = null;
		let bestRtt = Infinity;
		let bestSince = Infinity;
		let bestLink = null;
		for (const link of this.#links.values()) {
			const seat = link.seat;
			if (seat.spectator) continue;
			if (this.#server) {
				const team = isTeam(link);
				const bestTeam = bestLink !== null && isTeam(bestLink);
				if (!best || team && !bestTeam || team === bestTeam && (link.joinedAt < bestSince || link.joinedAt === bestSince && seat.slot < best.slot)) {
					best = seat;
					bestLink = link;
					bestSince = link.joinedAt;
				}
				continue;
			}
			const rtt = link.conn.rttMs ?? Infinity;
			if (!best || rtt < bestRtt || rtt === bestRtt && seat.slot < best.slot) {
				best = seat;
				bestRtt = rtt;
			}
		}
		this.#hostPid = best?.pid ?? null;
		if (best) this.#broadcast(down("nf:room:host", { pid: best.pid }), void 0, cause);
	}
	#tellSpectatorCount(cause) {
		const msg = JSON.stringify(down("nf:room:spectators", { count: this.#liveSpectators }));
		for (const link of [...this.#links.values()]) if (!link.seat.spectator) this.#deliver(link, msg, cause);
	}
	#card(seat, you) {
		const card = {
			...this.#leaveCard(seat),
			you,
			ready: seat.ready
		};
		const rtt = this.#rttOf(seat);
		if (rtt !== void 0) card.rttMs = rtt;
		return card;
	}
	#leaveCard(seat) {
		return {
			pid: seat.pid,
			slot: seat.slot,
			name: seat.name,
			color: seat.color,
			you: false,
			guest: seat.guest
		};
	}
	#rttOf(seat) {
		const rtt = seat.link?.conn.rttMs;
		return rtt === null || rtt === void 0 ? void 0 : Math.min(WAITING_ROOM.rttMaxMs, Math.round(rtt));
	}
	#afterJoined(link) {
		const self = link.seat.seatId;
		this.#sendText(link, this.#matchMessage(), self);
		const check = this.#readyCheck;
		if (check && this.#clock.now() < check.endsAt) this.#sendText(link, down("nf:room:readyCheck", {
			from: check.from,
			endsAt: check.endsAt
		}), self);
	}
	#matchMessage(phase = this.#phase, results = this.#results) {
		const startsAt = phase === this.#phase ? this.#startsAt : this.#clock.now() + WAITING_ROOM.countdownMs;
		return down("nf:room:match", {
			phase,
			...phase === "countdown" ? { startsAt } : {},
			minPlayers: this.#minPlayers,
			maxPlayers: this.#info.capacity,
			...phase === "over" && results ? { results } : {},
			...this.#liveSpectators > 0 ? { watching: this.#liveSpectators } : {}
		});
	}
	#setPhase(phase, cause, results) {
		this.#clock.clearTimeout(this.#countdownTimer);
		this.#countdownTimer = null;
		this.#phase = phase;
		this.#results = phase === "over" ? results : void 0;
		if (phase === "countdown") {
			this.#startsAt = this.#clock.now() + WAITING_ROOM.countdownMs;
			this.#countdownTimer = this.#clock.setTimeout(() => {
				this.#countdownTimer = null;
				if (!this.#closed && this.#phase === "countdown") this.#setPhase("started", null);
			}, WAITING_ROOM.countdownMs);
		}
		this.#broadcast(this.#matchMessage(), void 0, cause);
		if (phase === "started") {
			this.#readyCheck = null;
			for (const seat of this.#seats.values()) if (seat.ready) this.#setReady(seat, false, null);
		}
	}
	#livePlayers() {
		let n = 0;
		for (const seat of this.#seats.values()) if (!seat.spectator && (seat.status === "live" || seat.status === "away")) n++;
		return n;
	}
	#playersChanged(cause) {
		if (this.#closed) return;
		const n = this.#livePlayers();
		if (this.#phase === "countdown" && n < this.#minPlayers) this.#setPhase("waiting", cause);
		else if (this.#phase === "waiting" && this.#autoStart && n >= this.#minPlayers) this.#setPhase("countdown", cause);
	}
	#sendCard(seat, cause) {
		for (const link of [...this.#links.values()]) this.#sendText(link, down("nf:room:player", {
			event: "update",
			player: this.#card(seat, link.seat === seat)
		}), cause);
		seat.rttShown = this.#rttOf(seat) ?? seat.rttShown;
	}
	#setReady(seat, ready, cause) {
		if (seat.ready === ready) return;
		seat.ready = ready;
		if (seat.link) this.#sendCard(seat, cause);
	}
	#waitingRoom(link, type, msg, requestId) {
		const seat = link.seat;
		const refuse = (code) => this.#error(link, code, requestId);
		const everyone = (text) => Buffer.byteLength(JSON.stringify(text)) * this.#links.size;
		if (type === "nf:room:ready") {
			if (this.#phase === "started") return refuse("ROOM_STARTED");
			const ready = msg.ready === true;
			if (seat.ready === ready) return;
			let bytes = 0;
			seat.ready = ready;
			for (const l of this.#links.values()) bytes += Buffer.byteLength(JSON.stringify(down("nf:room:player", {
				event: "update",
				player: this.#card(seat, l.seat === seat)
			})));
			seat.ready = !ready;
			if (!this.#charge(link, bytes, requestId)) return;
			return this.#setReady(seat, ready, seat.seatId);
		}
		if (this.#lockstep) return refuse("NOT_ALLOWED");
		if (seat.pid !== this.#hostPid) return refuse("HOST_ONLY");
		if (this.#phase === "started") return refuse("ROOM_STARTED");
		if (this.#autoStart) return refuse("NOT_ALLOWED");
		if (type === "nf:room:start") {
			const to = msg.cancel === true ? "waiting" : "countdown";
			if (to === "waiting" && this.#phase !== "countdown") return refuse("NOT_ALLOWED");
			if (to === "countdown" && (this.#phase === "countdown" || this.#livePlayers() < this.#minPlayers)) return refuse("NOT_ALLOWED");
			if (!this.#charge(link, everyone(this.#matchMessage(to)), requestId)) return;
			return this.#setPhase(to, seat.seatId);
		}
		const now = this.#clock.now();
		if (this.#phase === "countdown" || this.#readyCheck && now < this.#readyCheck.endsAt) return refuse("NOT_ALLOWED");
		const check = down("nf:room:readyCheck", {
			from: seat.pid,
			endsAt: now + WAITING_ROOM.readyCheckMs
		});
		if (!this.#charge(link, everyone(check), requestId)) return;
		this.#readyCheck = {
			from: seat.pid,
			endsAt: check.endsAt
		};
		this.#broadcast(check, void 0, seat.seatId);
	}
	#endMatch(link, standings, requestId) {
		const seat = link.seat;
		if (this.#lockstep) return this.#error(link, "NOT_ALLOWED", requestId);
		if (seat.pid !== this.#hostPid) return this.#error(link, "HOST_ONLY", requestId);
		if (this.#phase !== "started") return this.#error(link, "NOT_ALLOWED", requestId);
		const players = new Set();
		for (const s of this.#seats.values()) if (!s.spectator) players.add(s.pid);
		const results = [];
		for (const st of standings) {
			if (!players.has(st.pid)) continue;
			results.push({
				pid: st.pid,
				rank: st.rank,
				...st.score !== void 0 ? { score: st.score } : {},
				...st.team !== void 0 ? { team: st.team } : {}
			});
		}
		const over = this.#matchMessage("over", results.length > 0 ? results : void 0);
		if (validateControl(over, { direction: "down" }).action !== "accept") return this.#error(link, "BAD_REQUEST", requestId);
		const bytes = [over, ...(this.#server ? ["started"] : this.#autoStart ? ["waiting", ...this.#livePlayers() >= this.#minPlayers ? ["countdown"] : []] : []).map((phase) => this.#matchMessage(phase))].reduce((n, m) => n + Buffer.byteLength(JSON.stringify(m)), 0);
		if (!this.#charge(link, bytes * this.#links.size, requestId)) return;
		this.#setPhase("over", seat.seatId, over.results);
		if (this.#server) this.#setPhase("started", seat.seatId);
		else if (this.#autoStart) {
			this.#setPhase("waiting", seat.seatId);
			this.#playersChanged(seat.seatId);
		}
	}
	#refreshRtts() {
		if (this.#closed) return;
		this.#rttTimer = this.#clock.setTimeout(() => this.#refreshRtts(), WAITING_ROOM.rttCheckMs);
		const now = this.#clock.now();
		for (const link of [...this.#links.values()]) {
			const seat = link.seat;
			if (seat.spectator || seat.link !== link) continue;
			const shown = this.#rttOf(seat);
			if (shown === void 0 || now - seat.rttRefreshedAt < WAITING_ROOM.rttRefreshMinMs) continue;
			if (seat.rttShown !== void 0 && Math.abs(shown - seat.rttShown) < WAITING_ROOM.rttRefreshMinDeltaMs) continue;
			seat.rttRefreshedAt = now;
			this.#sendCard(seat, null);
		}
	}
	#vplayer(seat) {
		return {
			playerId: seat.pid,
			slot: seat.slot,
			name: seat.name,
			color: seat.color
		};
	}
	#sendJoined(link, mineVersion) {
		const text = this.#joinedText(link, void 0, mineVersion);
		if (link.conn.open) link.conn.egress?.(wsBytes(Buffer.byteLength(text)), { as: "joined" });
		this.#deliver(link, text, void 0, true);
	}
	#resync(link, requestId) {
		const now = this.#clock.now();
		if (link.resyncAfter !== void 0 && now < link.resyncAfter) {
			link.resyncPending = requestId;
			link.resyncTimer ??= this.#clock.setTimeout(() => {
				link.resyncTimer = void 0;
				const pending = link.resyncPending;
				link.resyncPending = void 0;
				if (pending !== void 0 && !this.#closed && this.#links.get(link.conn.connectionId) === link) this.#resync(link, pending);
			}, link.resyncAfter - now);
			return;
		}
		const text = this.#joinedText(link, requestId);
		const bytes = wsBytes(Buffer.byteLength(text));
		const paid = link.conn.egress?.(bytes, { as: "resync" });
		if (paid && !paid.ok) {
			const refusal = wsBytes(Buffer.byteLength(JSON.stringify(errorMessage("RATE_LIMITED", {
				requestId,
				retryAfterMs: 6e4
			}))));
			link.conn.egress?.(refusal, { as: "joined" });
			const after = link.conn.egress?.(bytes, { as: "resync" });
			if (after?.ok) {
				link.resyncAfter = void 0;
				this.#deliver(link, text, void 0);
				return this.#afterJoined(link);
			}
			const wait = after ? after.retryAfterMs : paid.retryAfterMs;
			const retryAfterMs = Math.min(6e4, Math.max(1, Math.ceil(wait)));
			link.resyncAfter = now + retryAfterMs;
			return this.#error(link, "RATE_LIMITED", requestId, {
				retryAfterMs,
				violation: false
			});
		}
		this.#deliver(link, text, void 0);
		this.#afterJoined(link);
	}
	#joinedText(link, requestId, mineVersion) {
		const seat = link.seat;
		const players = [...this.#links.values()].filter((l) => !l.seat.spectator).map((l) => this.#card(l.seat, l === link));
		const states = {};
		for (const s of this.#seats.values()) if (!s.spectator && s.state.size > 0) states[s.pid] = Object.fromEntries(s.state);
		const shared = {};
		const revs = {};
		for (const [key, k] of this.#shared) {
			shared[key] = k.value;
			revs[key] = k.rev;
		}
		const room = {
			id: this.#info.roomId,
			mode: this.#mode.id,
			region: this.#region,
			spectator: seat.spectator
		};
		if (this.#hostPid !== null) room.hostPid = this.#hostPid;
		const joined = down("nf:room:joined", {
			...requestId !== void 0 ? { requestId } : {},
			room,
			you: {
				pid: seat.pid,
				seat: seat.slot
			},
			players,
			serverTime: this.#clock.now(),
			shared,
			revs,
			states
		});
		if (!seat.spectator && seat.private) joined.private = seat.private.value;
		if (this.#server) joined.server = {
			id: this.#server.id,
			stateVersion: this.#server.stateVersion,
			...mineVersion ? { mineVersion } : {}
		};
		return JSON.stringify(joined);
	}
	#reply(link, msg) {
		this.#deliver(link, JSON.stringify(msg), void 0, true);
	}
	#sendText(link, msg, cause) {
		this.#deliver(link, JSON.stringify(msg), cause);
	}
	#broadcast(msg, except, cause) {
		const text = JSON.stringify(msg);
		for (const link of [...this.#links.values()]) if (link !== except) this.#deliver(link, text, cause);
	}
	#deliver(link, data, cause, direct = false) {
		if (!link.conn.open) return;
		const wire = wsBytes(typeof data === "string" ? Buffer.byteLength(data) : data.byteLength);
		if (!direct && (link.catchUp || link.held.length > 0)) return this.#hold(link, data, wire, cause);
		this.#write(link, data, cause, wire);
	}
	#hold(link, data, wire, cause) {
		const cost = wire + RELAY_BOUNDS.catchUpHoldEntryOverheadBytes;
		if (link.heldCost + cost > RELAY_BOUNDS.catchUpHoldMaxBytes || link.held.length >= RELAY_BOUNDS.catchUpHoldMaxEntries) return this.#endCatchUp(link, "overflow");
		const ledger = this.#ledger;
		while (ledger.total + cost > RELAY_BOUNDS.catchUpHoldHostMaxBytes && link.conn.open) {
			let most = null;
			for (const l of ledger.links) if (!most || l.heldCost > most.heldCost) most = l;
			if (!most) break;
			this.#log({
				event: "relay.hold_host_limit",
				roomId: most.conn.roomId,
				connectionId: most.conn.connectionId,
				heldCost: most.heldCost
			});
			ledger.links.delete(most);
			most.endOverflow();
			this.#releaseHeld(most);
		}
		if (!link.conn.open) return;
		link.held.push({
			data,
			wire,
			cause
		});
		link.heldCost += cost;
		ledger.total += cost;
		ledger.links.add(link);
	}
	#releaseHeld(link) {
		this.#ledger.total -= link.heldCost;
		this.#ledger.links.delete(link);
		link.held = [];
		link.heldCost = 0;
	}
	#write(link, data, cause, wire) {
		if (!link.conn.open) return;
		try {
			link.conn.send(data, cause === void 0 ? void 0 : cause === null ? null : { seatId: cause });
			link.sentWire += wire;
		} catch (e) {
			this.#log({
				event: "relay.send_failed",
				roomId: this.#info.roomId,
				error: e instanceof Error ? e.message : String(e)
			});
		}
	}
	#encodeFor(link, f) {
		let seq = 0;
		if (f.reliable) {
			seq = (link.seq.get(f.channel) ?? 0) + 1;
			link.seq.set(f.channel, seq);
		}
		return encodeFrame({
			...f,
			seq
		}, { direction: "down" });
	}
	#sendFrames(link, frames, cause) {
		if (frames.length === 0 || !link.conn.open) return;
		const batch = encodeBatch(frames.map((f) => this.#encodeFor(link, f)));
		if (!batch.ok) return;
		for (const message of batch.messages) this.#deliver(link, message, cause);
	}
	#error(link, code, requestId, opts = {}) {
		this.#reply(link, errorMessage(code, {
			...requestId ? { requestId } : {},
			...opts.retryAfterMs !== void 0 ? { retryAfterMs: opts.retryAfterMs } : {}
		}));
		if (!(opts.violation ?? (code === "TOO_LARGE" || code === "RATE_LIMITED"))) return;
		const seat = link.seat;
		const now = this.#clock.now();
		seat.violations = seat.violations.filter((t) => t + VIOLATION_WINDOW_MS > now);
		seat.violations.push(now);
		if (seat.violations.length >= MAX_VIOLATIONS) {
			this.#log({
				event: "relay.removed",
				roomId: this.#info.roomId,
				connectionId: link.conn.connectionId,
				reason: "violations"
			});
			link.conn.kick("violations");
		}
	}
	#take(bucket) {
		const now = this.#clock.now();
		const cap = bucket.rate * BURST_FACTOR;
		bucket.tokens = Math.min(cap, bucket.tokens + (now - bucket.at) * bucket.rate / 1e3);
		bucket.at = now;
		if (bucket.tokens >= 1) {
			bucket.tokens -= 1;
			return { ok: true };
		}
		return {
			ok: false,
			retryAfterMs: Math.min(1e3, Math.max(1, Math.ceil((1 - bucket.tokens) * 1e3 / bucket.rate)))
		};
	}
	message(conn, data) {
		const link = this.#links.get(conn.connectionId);
		if (!link || this.#closed || this.#matchOver) return;
		if (typeof data === "string") this.#text(link, data);
		else this.#binary(link, data);
	}
	#text(link, text) {
		const parsed = decodeText(text);
		const msg = parsed.ok ? parsed.msg : null;
		const requestId = typeof msg?.requestId === "string" && REQUEST_ID_RE.test(msg.requestId) ? msg.requestId : void 0;
		const token = this.#take(link.messages);
		if (!token.ok) return this.#error(link, "RATE_LIMITED", requestId, { retryAfterMs: token.retryAfterMs });
		if (!msg) return this.#error(link, "BAD_REQUEST", void 0);
		const verdict = validateControl(msg, {
			direction: "up",
			maxMessageBytes: this.#maxBytes
		});
		if (verdict.action === "ignore") return;
		if (verdict.action === "error") return this.#error(link, verdict.code, requestId);
		const type = msg.type;
		if (type === "nf:room:resync") return this.#resync(link, msg.requestId);
		if (type === "nf:room:ping") {
			const pong = JSON.stringify(down("nf:room:pong", {
				t: msg.t,
				serverTime: this.#clock.now(),
				rttMs: link.conn.rttMs ?? 0
			}));
			const paid = link.conn.egress?.(wsBytes(Buffer.byteLength(pong)), { as: "pong" });
			if (!paid || paid.ok) this.#deliver(link, pong, void 0, true);
			return;
		}
		if (![
			"nf:room:state",
			"nf:room:send",
			"nf:room:timer",
			"nf:room:checksum",
			"nf:room:ready",
			"nf:room:start",
			"nf:room:readyCheck",
			"nf:room:result",
			"nf:room:server"
		].includes(type)) return;
		if (link.seat.spectator) return this.#error(link, "NOT_ALLOWED", requestId);
		if (type === "nf:room:ready" || type === "nf:room:start" || type === "nf:room:readyCheck") return this.#waitingRoom(link, type, msg, requestId);
		if (type === "nf:room:result") return this.#endMatch(link, msg.standings, requestId);
		if (type === "nf:room:server") return this.#decide(link, msg, requestId);
		if (type === "nf:room:state") {
			if (Object.keys(msg.patch).some((k) => [...k].length > RELAY_BOUNDS.stateKeyMaxChars)) return this.#error(link, "BAD_REQUEST", requestId);
			return msg.scope === "shared" ? this.#writeShared(link, msg, requestId) : this.#writeMine(link, msg, requestId);
		}
		if (type === "nf:room:send") return this.#send(link, msg, requestId);
		if (type === "nf:room:timer") return this.#setTimer(link, msg, requestId);
		return this.#checksum(link, msg, requestId);
	}
	#binary(link, bytes) {
		const batch = decodeBatch(bytes);
		if (!batch.ok) {
			const token = this.#take(link.messages);
			if (!token.ok) return this.#error(link, "RATE_LIMITED", void 0, { retryAfterMs: token.retryAfterMs });
			return this.#error(link, batch.code, void 0);
		}
		const relayed = [];
		let full = false;
		const others = [...this.#links.values()].filter((o) => o !== link);
		for (const raw of batch.frames) {
			if (!link.conn.open) return;
			const kind = raw[0];
			const token = this.#take(kind === FRAME_KIND.input ? link.inputs : link.messages);
			if (!token.ok) {
				this.#error(link, "RATE_LIMITED", void 0, { retryAfterMs: token.retryAfterMs });
				continue;
			}
			if (kind === FRAME_KIND.ack) continue;
			if (link.seat.spectator) {
				this.#error(link, "NOT_ALLOWED", void 0);
				continue;
			}
			const decoded = decodeFrame(raw, {
				direction: "up",
				maxMessageBytes: this.#maxBytes
			});
			if (!decoded.ok) {
				this.#error(link, decoded.code, void 0);
				continue;
			}
			const frame = decoded.frame;
			const size = 14 + frame.payload.byteLength;
			if (!this.#charge(link, size * others.length, void 0)) continue;
			if (frame.kind === FRAME_KIND.input) {
				const verdict = this.#input(link, frame);
				if (verdict === "full") full = true;
				else if (verdict) {
					this.#error(link, "BAD_REQUEST", void 0, { violation: verdict === "too_big" });
					continue;
				}
			}
			relayed.push(frame);
		}
		if (relayed.length > 0 && link.conn.open) {
			const slot = link.seat.slot;
			const out = relayed.map((f) => ({
				kind: f.kind,
				reliable: f.reliable,
				latestWins: f.latestWins,
				compressed: f.compressed,
				channel: f.channel,
				from: slot,
				payload: f.payload
			}));
			const outNoInputs = out.filter((f) => f.kind !== FRAME_KIND.input);
			for (const other of [...this.#links.values()]) {
				if (other === link) continue;
				this.#sendFrames(other, other.catchUp ? outNoInputs : out, link.seat.seatId);
			}
		}
		if (full) this.#capLog();
	}
	#sharedBytesWith(patch, hostOnly) {
		let n = this.#shared.size;
		let values = this.#sharedValueBytes;
		let revs = this.#sharedRevBytes;
		let openN = this.#openCount;
		let openValues = this.#openValueBytes;
		let openRevs = this.#openRevBytes;
		for (const [k, v] of Object.entries(patch)) {
			const known = this.#shared.get(k);
			const keyBytes = jsonBytes(k) + 1;
			if (known) {
				values -= known.valueBytes;
				revs -= known.revBytes;
				if (!known.hostOnly) {
					openN--;
					openValues -= known.valueBytes;
					openRevs -= known.revBytes;
				}
			} else n++;
			const valueBytes = keyBytes + jsonBytes(v);
			const revBytes = keyBytes + String((known?.rev ?? 0) + 1).length;
			values += valueBytes;
			revs += revBytes;
			if (!(hostOnly ?? known?.hostOnly ?? true)) {
				openN++;
				openValues += valueBytes;
				openRevs += revBytes;
			}
		}
		const json = (count, v, r) => 4 + v + r + 2 * Math.max(0, count - 1);
		return {
			all: json(n, values, revs),
			open: json(openN, openValues, openRevs)
		};
	}
	#sharedFits(patch, hostOnly) {
		const size = this.#sharedBytesWith(patch, hostOnly);
		return size.all <= RELAY_BOUNDS.sharedStateMaxBytes && size.open <= RELAY_BOUNDS.nonHostSharedMaxBytes;
	}
	#writeShared(link, msg, requestId) {
		const patch = msg.patch;
		const keys = Object.keys(patch);
		const isHost = link.seat.pid === this.#hostPid;
		if (this.#server && msg.hostOnly === false) return this.#error(link, "NOT_ALLOWED", requestId);
		if (this.#server && !isHost) return this.#error(link, "HOST_ONLY", requestId);
		if (!isHost) {
			if (msg.hostOnly === true || keys.some((k) => {
				const known = this.#shared.get(k);
				return known ? known.hostOnly : msg.hostOnly !== false;
			})) return this.#error(link, "HOST_ONLY", requestId);
		}
		const ifRev = msg.ifRev;
		if (ifRev) {
			const current = {};
			let conflict = false;
			for (const [k, rev] of Object.entries(ifRev)) {
				current[k] = this.#shared.get(k)?.rev ?? 0;
				if (current[k] !== rev) conflict = true;
			}
			if (conflict) {
				if (requestId) this.#reply(link, down("nf:room:applied", {
					requestId,
					ok: false,
					code: "conflict",
					revs: current
				}));
				return;
			}
		}
		if (!this.#sharedFits(patch, msg.hostOnly)) return this.#error(link, this.#server ? "STATE_FULL" : "TOO_LARGE", requestId, { violation: false });
		const prospective = Object.fromEntries(keys.map((k) => [k, (this.#shared.get(k)?.rev ?? 0) + 1]));
		const bytes = Buffer.byteLength(JSON.stringify(down("nf:room:state", {
			scope: "shared",
			from: link.seat.pid,
			patch,
			revs: prospective
		})));
		const receivers = [...this.#links.values()];
		if (!this.#charge(link, bytes * receivers.length, requestId)) return;
		const revs = this.#applyShared(patch, msg.hostOnly);
		this.#broadcast(down("nf:room:state", {
			scope: "shared",
			from: link.seat.pid,
			patch,
			revs
		}), void 0, link.seat.seatId);
		this.#server?.changed();
		if (requestId) this.#reply(link, down("nf:room:applied", {
			requestId,
			ok: true,
			revs
		}));
	}
	#applyShared(patch, hostOnly) {
		const revs = {};
		for (const [k, value] of Object.entries(patch)) {
			const known = this.#shared.get(k);
			const keyBytes = jsonBytes(k) + 1;
			const rev = (known?.rev ?? 0) + 1;
			const next = {
				value,
				rev,
				hostOnly: hostOnly ?? known?.hostOnly ?? true,
				valueBytes: keyBytes + jsonBytes(value),
				revBytes: keyBytes + String(rev).length
			};
			this.#sharedValueBytes += next.valueBytes - (known?.valueBytes ?? 0);
			this.#sharedRevBytes += next.revBytes - (known?.revBytes ?? 0);
			if (known && !known.hostOnly) {
				this.#openCount--;
				this.#openValueBytes -= known.valueBytes;
				this.#openRevBytes -= known.revBytes;
			}
			if (!next.hostOnly) {
				this.#openCount++;
				this.#openValueBytes += next.valueBytes;
				this.#openRevBytes += next.revBytes;
			}
			this.#shared.set(k, next);
			revs[k] = rev;
		}
		return revs;
	}
	#writeMine(link, msg, requestId) {
		const patch = msg.patch;
		const seat = link.seat;
		const merged = new Map(seat.state);
		for (const [k, v] of Object.entries(patch)) merged.set(k, v);
		if (jsonBytes(Object.fromEntries(merged)) > RELAY_BOUNDS.playerStateMaxBytes) return this.#error(link, "TOO_LARGE", requestId, { violation: false });
		const out = down("nf:room:state", {
			scope: "player",
			pid: seat.pid,
			patch
		});
		const bytes = Buffer.byteLength(JSON.stringify(out));
		const receivers = [...this.#links.values()].filter((o) => o !== link);
		if (!this.#charge(link, bytes * receivers.length, requestId)) return;
		seat.state = merged;
		this.#broadcast(out, link, link.seat.seatId);
		if (this.#server) {
			this.#server.mines.delete(seat.pid);
			this.#server.mines.set(seat.pid, {
				v: this.#server.stateVersion,
				mine: Object.fromEntries(merged)
			});
			this.#server.changed();
		}
	}
	#openServer(server) {
		this.#phase = "started";
		this.#hostPid = null;
		this.#applyShared(server.shared, true);
		if (server.migrate) this.#migrating = server.migrate;
		server.attach({
			snapshot: () => {
				const shared = {};
				for (const [key, k] of this.#shared) shared[key] = k.value;
				return {
					shared,
					migrating: this.#migrating !== null
				};
			},
			tell: (event) => this.#broadcast(down("nf:room:server", event), void 0, null),
			left: (reason) => this.#broadcast(down("nf:room:left", { reason }), void 0, null)
		});
	}
	#visit(seat) {
		const server = this.#server;
		const kept = server.mines.get(seat.pid);
		if (!kept) return void 0;
		server.mines.delete(seat.pid);
		server.mines.set(seat.pid, kept);
		seat.state = new Map(Object.entries(kept.mine));
		if (kept.v === server.stateVersion) return void 0;
		const mineVersion = {
			from: kept.v,
			to: server.stateVersion
		};
		kept.v = server.stateVersion;
		server.changed();
		return mineVersion;
	}
	#evictMines(server) {
		const seated = new Set();
		for (const s of this.#seats.values()) seated.add(s.pid);
		let absent = 0;
		for (const pid of server.mines.keys()) if (!seated.has(pid)) absent++;
		for (const pid of [...server.mines.keys()]) {
			if (absent <= server.maxAbsentMines) break;
			if (seated.has(pid)) continue;
			server.mines.delete(pid);
			absent--;
			server.changed();
		}
	}
	#askToMigrate(link) {
		const server = this.#server;
		const migrating = this.#migrating;
		const mine = server.mines.get(link.seat.pid);
		this.#sendText(link, down("nf:room:server", {
			event: "migrate",
			from: migrating.from,
			to: server.stateVersion,
			shared: migrating.shared,
			mine: mine?.mine ?? {}
		}), null);
		this.#clock.clearTimeout(this.#decideTimer);
		this.#decideTimer = this.#clock.setTimeout(() => {
			this.#decideTimer = null;
			if (!this.#closed && this.#migrating) this.#decided({});
		}, server.decideMs);
	}
	#decide(link, msg, requestId) {
		if (!this.#server || !this.#migrating) return this.#error(link, "NOT_ALLOWED", requestId);
		if (link.seat.pid !== this.#hostPid) return this.#error(link, "HOST_ONLY", requestId);
		if (msg.decision === "reset") return this.#decided({});
		const world = msg.shared ?? this.#migrating.shared;
		if (Object.keys(world).some((k) => [...k].length > RELAY_BOUNDS.stateKeyMaxChars)) return this.#error(link, "BAD_REQUEST", requestId);
		if (!this.#sharedFits(world, true)) return this.#error(link, "STATE_FULL", requestId, { violation: false });
		this.#decided(world);
	}
	#decided(world) {
		this.#clock.clearTimeout(this.#decideTimer);
		this.#decideTimer = null;
		this.#migrating = null;
		if (Object.keys(world).length > 0) {
			const revs = this.#applyShared(world, true);
			this.#broadcast(down("nf:room:state", {
				scope: "shared",
				from: this.#hostPid ?? "server",
				patch: world,
				revs
			}), void 0, null);
		}
		this.#server.changed();
		const held = [...this.#heldJoins.values()];
		this.#heldJoins.clear();
		for (const conn of held) if (conn.open) this.join(conn);
	}
	#send(link, msg, requestId) {
		if (this.#validator) return this.#action(link, msg, requestId);
		const out = down("nf:room:message", {
			from: link.seat.pid,
			event: msg.event,
			data: msg.data
		});
		const to = msg.to;
		const receivers = [...this.#links.values()].filter((o) => o !== link && !(to && (o.seat.spectator || !to.includes(o.seat.pid))));
		const text = JSON.stringify(out);
		const bytes = Buffer.byteLength(text);
		if (!this.#charge(link, bytes * receivers.length, requestId)) return;
		for (const other of receivers) this.#deliver(other, text, link.seat.seatId);
	}
	#charge(link, bytes, requestId) {
		const verdict = bytes > 0 ? link.conn.egress?.(bytes) : void 0;
		if (!verdict || verdict.ok) return true;
		this.#error(link, "RATE_LIMITED", requestId, {
			retryAfterMs: verdict.retryAfterMs,
			violation: false
		});
		return false;
	}
	#setTimer(link, msg, requestId) {
		if (link.seat.pid !== this.#hostPid) return this.#error(link, "HOST_ONLY", requestId);
		const name = msg.name;
		const old = this.#timers.get(name);
		if (old === void 0 && this.#timers.size >= MAX_TIMERS) return this.#error(link, "BAD_REQUEST", requestId);
		if (old !== void 0) this.#clock.clearTimeout(old);
		const handle = this.#clock.setTimeout(() => {
			if (this.#timers.get(name) !== handle) return;
			this.#timers.delete(name);
			if (!this.#closed) this.#broadcast(down("nf:room:timer", { name }), void 0, null);
		}, msg.seconds * 1e3);
		this.#timers.set(name, handle);
	}
	#checksum(link, msg, requestId) {
		if (!this.#lockstep) return this.#error(link, "BAD_REQUEST", requestId);
		const seat = link.seat;
		const frame = msg.frame;
		const value = msg.value;
		const horizon = RELAY_BOUNDS.checksumHorizonFrames;
		if (frame < seat.highestChecksum - horizon) return this.#error(link, "BAD_REQUEST", requestId);
		if (frame > seat.highestChecksum) {
			seat.highestChecksum = frame;
			for (const f of seat.checksums.keys()) if (f < frame - horizon) seat.checksums.delete(f);
		}
		seat.checksums.set(frame, value);
		if (this.#desynced) return;
		for (const other of this.#seats.values()) {
			if (other === seat) continue;
			const theirs = other.checksums.get(frame);
			if (theirs === void 0 || theirs === value) continue;
			this.#desynced = true;
			this.#log({
				event: "relay.desync",
				roomId: this.#info.roomId,
				frame
			});
			this.#broadcast(down("nf:room:desync", { frame }), void 0, seat.seatId);
			return;
		}
	}
	#input(link, frame) {
		if (!this.#lockstep || frame.payload.byteLength < 4) return "bad";
		if (frame.payload.byteLength - 4 > this.#maxInputBytes) return "too_big";
		const stamp = new DataView(frame.payload.buffer, frame.payload.byteOffset, 4).getUint32(0, true);
		if (stamp <= link.seat.lastFrame) return "bad";
		link.seat.lastFrame = stamp;
		if (this.#capped) return "full";
		if (!this.#inputLog.append(link.seat.slot, frame.channel, frame.reliable, frame.payload)) return "full";
		this.#logWireBytes += 14 + frame.payload.byteLength;
		return null;
	}
	#capLog() {
		if (this.#capped) return;
		this.#capped = true;
		this.#log({
			event: "relay.log_capped",
			roomId: this.#info.roomId
		});
		for (const link of [...this.#links.values()]) {
			if (!link.catchUp) continue;
			this.#clock.clearTimeout(link.catchUpTimer);
			this.#endingOne.add(link.conn.connectionId);
			link.conn.end("catch_up_unavailable");
		}
		this.#checkMatchOver();
	}
	#startCatchUp(link, now) {
		link.catchUp = this.#inputLog.start();
		link.progressAt = now;
		link.joinedAt = now;
		link.logAtJoin = this.#logWireBytes;
		link.catchUpWritten = 0;
		link.owed = 0;
		link.owedAt = now;
		link.deadlineAt = now + Math.max(RELAY_BOUNDS.catchUpDeadlineMinMs, link.logAtJoin * 1e3 / this.#catchUpRate(link));
		link.lastQueued = link.conn.queuedBytes;
		link.lastSent = link.sentWire;
		this.#pump(link);
	}
	#catchUpRate(link) {
		return Math.max(1, Math.min(RELAY_BOUNDS.catchUpDeadlineBytesPerSecond, (link.conn.guaranteedBytesPerSecond ?? Infinity) / 2));
	}
	#pastDeadline(link, now) {
		link.owed += this.#catchUpRate(link) * (now - link.owedAt) / 1e3;
		link.owedAt = now;
		return now >= link.deadlineAt && link.catchUpWritten < link.owed;
	}
	#pump(link) {
		link.catchUpTimer = null;
		if (!link.conn.open) return;
		const now = this.#clock.now();
		const queuedNow = link.conn.queuedBytes;
		if (link.lastQueued + (link.sentWire - link.lastSent) - queuedNow > 0 || queuedNow === 0) link.progressAt = now;
		else if (now - link.progressAt >= RELAY_BOUNDS.catchUpStallMs) return this.#endCatchUp(link, "stall");
		if (link.catchUp && this.#pastDeadline(link, now)) return this.#endCatchUp(link, "deadline");
		const later = () => {
			link.lastQueued = link.conn.queuedBytes;
			link.lastSent = link.sentWire;
			link.catchUpTimer = this.#clock.setTimeout(() => this.#pump(link), RELAY_BOUNDS.catchUpRecheckMs);
		};
		const fits = (wire) => link.conn.queuedBytes + wire <= RELAY_BOUNDS.catchUpQueueMaxBytes;
		while (link.held.length > 0 && link.conn.open) {
			const next = link.held[0];
			if (!fits(next.wire)) return later();
			link.held.shift();
			const cost = next.wire + RELAY_BOUNDS.catchUpHoldEntryOverheadBytes;
			link.heldCost -= cost;
			this.#ledger.total -= cost;
			if (link.held.length === 0) this.#ledger.links.delete(link);
			if (link.catchUp) link.catchUpWritten += next.wire;
			this.#write(link, next.data, next.cause, next.wire);
		}
		const batchMax = Math.min(LIMITS.roomFrameCapBytes, Math.floor(link.conn.guaranteedBytesPerSecond ?? Infinity));
		while (link.catchUp && link.conn.open) {
			const frames = [];
			let bytes = 0;
			let cursor = link.catchUp;
			for (;;) {
				const record = this.#inputLog.peek(cursor);
				if (!record) break;
				const size = 14 + record.frame.payload.byteLength;
				if (frames.length > 0 && (bytes + size > LIMITS.roomFrameCapBytes || wsBytes(bytes + size) > batchMax)) break;
				frames.push(record.frame);
				bytes += size;
				cursor = record.next;
			}
			if (frames.length === 0) {
				link.catchUp = null;
				break;
			}
			const wire = wsBytes(bytes);
			if (!fits(wire)) return later();
			const allowance = this.#allowanceOf(link.seat.pid, now);
			if (allowance.tokens < wire) return later();
			const paid = link.conn.egress?.(wire);
			if (paid && !paid.ok) return later();
			allowance.tokens -= wire;
			link.catchUp = cursor;
			const batch = encodeBatch(frames.map((f) => this.#encodeFor(link, f)));
			if (batch.ok) for (const message of batch.messages) {
				link.catchUpWritten += wsBytes(message.byteLength);
				this.#write(link, message, void 0, wsBytes(message.byteLength));
			}
		}
	}
	#allowanceOf(pid, now) {
		const cap = RELAY_BOUNDS.catchUpAllowanceBytes;
		let a = this.#catchUpAllowance.get(pid);
		if (!a) this.#catchUpAllowance.set(pid, a = {
			tokens: cap,
			at: now
		});
		a.tokens = Math.min(cap, a.tokens + (now - a.at) * cap / RELAY_BOUNDS.catchUpAllowanceRefillMs);
		a.at = now;
		return a;
	}
	#endCatchUp(link, why) {
		if (!link.conn.open) return;
		this.#log({
			event: "relay.catch_up_ended",
			roomId: this.#info.roomId,
			connectionId: link.conn.connectionId,
			why
		});
		this.#clock.clearTimeout(link.catchUpTimer);
		link.catchUpTimer = null;
		if (why === "stall") this.#catchUpCooldown.set(link.seat.pid, this.#clock.now() + RELAY_BOUNDS.catchUpCooldownMs);
		this.#endingOne.add(link.conn.connectionId);
		link.conn.end("catch_up_unavailable");
	}
	#action(link, msg, requestId) {
		const seat = link.seat;
		const mine = this.#actionsBySeat.get(seat.pid) ?? 0;
		if (this.#calls.length >= RELAY_BOUNDS.validatorQueueMax || mine >= RELAY_BOUNDS.validatorSeatMax) return this.#error(link, "RATE_LIMITED", requestId, {
			retryAfterMs: 1e3,
			violation: false
		});
		this.#actionsBySeat.set(seat.pid, mine + 1);
		this.#call({
			op: "action",
			roomId: this.#info.roomId,
			player: this.#vplayer(seat),
			event: msg.event,
			data: msg.data
		}, (outcome) => {
			const to = seat.link;
			if (!to) return;
			if ("failed" in outcome) return this.#error(to, outcome.failed === "timeout" ? "TIMEOUT" : "SCRIPT_ERROR", requestId, { violation: false });
			if (!requestId) return;
			const reply = outcome.reply;
			const code = reply.accept ? void 0 : typeof reply.code === "string" && ID_RE$1.test(reply.code) ? reply.code : "rejected";
			this.#reply(to, down("nf:room:applied", {
				requestId,
				ok: reply.accept === true,
				...code ? { code } : {}
			}));
		}, seat.seatId);
	}
	#call(request, settled, cause = null) {
		this.#calls.push({
			request,
			settled,
			cause
		});
		if (!this.#calling) this.#nextCall();
	}
	#leaveCall(seat, reason) {
		const pid = seat.pid;
		const final = reason !== "disconnected";
		const mine = (r) => (r.op === "join" || r.op === "leave" || r.op === "action") && r.player.playerId === pid;
		const first = this.#calling ? 1 : 0;
		const at = this.#calls.findLastIndex((c, i) => i >= first && c.request.op === "join" && mine(c.request));
		if (at >= first) {
			for (let i = this.#calls.length - 1; i >= at; i--) {
				const r = this.#calls[i].request;
				if (r.op === "action" && mine(r)) this.#releaseAction(pid);
				if ((r.op === "action" || r.op === "join") && mine(r)) this.#calls.splice(i, 1);
			}
			if (!final) return;
		}
		const last = this.#calls.findLast((c, i) => i >= first && mine(c.request) && (c.request.op === "join" || c.request.op === "leave" && c.request.reason !== "disconnected"));
		if (!(last ? last.request.op === "join" : this.#knownByValidator.has(pid))) return;
		this.#call({
			op: "leave",
			roomId: this.#info.roomId,
			player: this.#vplayer(seat),
			reason
		}, void 0, seat.seatId);
	}
	#releaseAction(pid) {
		const n = (this.#actionsBySeat.get(pid) ?? 1) - 1;
		if (n <= 0) this.#actionsBySeat.delete(pid);
		else this.#actionsBySeat.set(pid, n);
	}
	#nextCall() {
		const call = this.#calls[0];
		if (!call) {
			this.#calling = false;
			return;
		}
		this.#calling = true;
		if (call.request.op === "join") this.#knownByValidator.add(call.request.player.playerId);
		if (call.request.op === "leave" && call.request.reason !== "disconnected") this.#knownByValidator.delete(call.request.player.playerId);
		let done = false;
		const finish = (outcome) => {
			if (done) return;
			done = true;
			this.#clock.clearTimeout(deadline);
			this.#calls.shift();
			if (call.request.op === "action") this.#releaseAction(call.request.player.playerId);
			if (!this.#closed || call.request.op === "close") {
				if ("reply" in outcome && Array.isArray(outcome.reply.effects)) for (const effect of outcome.reply.effects) this.#effect(effect, call.cause);
				call.settled?.(outcome);
			}
			this.#nextCall();
		};
		const deadline = this.#clock.setTimeout(() => {
			this.#log({
				event: "relay.validator_timeout",
				roomId: this.#info.roomId,
				op: call.request.op
			});
			finish({ failed: "timeout" });
		}, RELAY_BOUNDS.validatorDeadlineMs);
		let pending;
		try {
			pending = this.#validator.call(call.request);
		} catch (e) {
			pending = Promise.reject(e);
		}
		pending.then((reply) => finish(isPlainObject(reply) ? { reply } : { failed: "error" }), (e) => {
			this.#log({
				event: "relay.validator_error",
				roomId: this.#info.roomId,
				op: call.request.op,
				error: e instanceof Error ? e.message : String(e)
			});
			finish({ failed: "error" });
		});
	}
	#effect(effect, cause) {
		if (!isPlainObject(effect)) return;
		if (effect.type === "shared") {
			const patch = effect.patch;
			if (!isPlainObject(patch) || Object.keys(patch).some((k) => [...k].length > RELAY_BOUNDS.stateKeyMaxChars)) return;
			if (validateControl(down("nf:room:state", {
				scope: "shared",
				from: "server",
				patch,
				revs: Object.fromEntries(Object.keys(patch).map((k) => [k, 1]))
			}), { direction: "down" }).action !== "accept") return;
			if (!this.#sharedFits(patch, void 0)) {
				this.#log({
					event: "relay.validator_effect_dropped",
					roomId: this.#info.roomId,
					reason: "shared state budget"
				});
				return;
			}
			this.#broadcast(down("nf:room:state", {
				scope: "shared",
				from: "server",
				patch,
				revs: this.#applyShared(patch, void 0)
			}), void 0, cause);
			return;
		}
		if (effect.type === "private") {
			const seat = [...this.#seats.values()].find((s) => s.pid === effect.playerId && !s.spectator);
			if (!seat) return;
			if (jsonBytes(effect.value) > RELAY_BOUNDS.privateMaxBytes) {
				this.#log({
					event: "relay.validator_effect_dropped",
					roomId: this.#info.roomId,
					reason: "private value over 4 KiB"
				});
				return;
			}
			seat.private = { value: effect.value };
			if (seat.link) this.#sendText(seat.link, down("nf:room:state", {
				scope: "private",
				value: effect.value
			}), cause);
			return;
		}
		if (effect.type === "send") {
			const msg = down("nf:room:message", {
				from: "server",
				event: effect.event,
				data: effect.data
			});
			if (validateControl(msg, { direction: "down" }).action !== "accept") return;
			const to = effect.to;
			if (to === "all") return this.#broadcast(msg, void 0, cause);
			if (!Array.isArray(to)) return;
			for (const link of [...this.#links.values()]) if (!link.seat.spectator && to.includes(link.seat.pid)) this.#sendText(link, msg, cause);
		}
	}
};
function saveJson(file, value) {
	const tmp = `${file}.${process.pid}.tmp`;
	const fd = openSync(tmp, "w", 384);
	try {
		writeSync(fd, JSON.stringify(value));
		fsyncSync(fd);
	} finally {
		closeSync(fd);
	}
	renameSync(tmp, file);
}
const BACKUPS_KEPT = 24;
const BACKUP_EVERY_MS = 36e5;
const STALE_LOCK_MS = 5e3;
const LOCK_TRIES = 200;
const segment = (value) => encodeURIComponent(value).replace(/\./g, "%2E");
const sizeOf = (path) => {
	try {
		return statSync(path).size;
	} catch {
		return 0;
	}
};
var StoreUsage = class StoreUsage {
	#o;
	#byGame = new Map();
	#total = 0;
	#warned = false;
	constructor(data, o) {
		this.#o = o;
		const walk = (dir) => {
			let bytes = 0;
			for (const entry of safeList(dir)) {
				const path = join(dir, entry.name);
				bytes += entry.isDirectory() ? walk(path) : sizeOf(path);
			}
			return bytes;
		};
		for (const ns of safeList(data)) {
			if (!ns.isDirectory()) continue;
			for (const game of safeList(join(data, ns.name))) if (game.isDirectory()) this.add(`${ns.name}/${game.name}`, walk(join(data, ns.name, game.name)));
		}
	}
	static key(namespace, gameId) {
		return `${segment(namespace ?? "main")}/${segment(gameId)}`;
	}
	used() {
		return this.#total;
	}
	full(namespace, gameId) {
		if (this.#total >= this.#o.totalBytes) return "store";
		if ((this.#byGame.get(StoreUsage.key(namespace, gameId)) ?? 0) >= this.#o.perGameBytes) return "game";
	}
	roomForBackups() {
		return this.#total < this.#o.totalBytes;
	}
	forget(gameKey) {
		this.add(gameKey, -(this.#byGame.get(gameKey) ?? 0));
		this.#byGame.delete(gameKey);
	}
	add(gameKey, bytes) {
		if (bytes === 0) return;
		this.#byGame.set(gameKey, Math.max(0, (this.#byGame.get(gameKey) ?? 0) + bytes));
		this.#total = Math.max(0, this.#total + bytes);
		const high = this.#o.highWater ?? .8;
		if (!this.#warned && this.#total >= this.#o.totalBytes * high) {
			this.#warned = true;
			this.#o.say(JSON.stringify({
				event: "mp_store_high_water",
				bytes: this.#total,
				quotaBytes: this.#o.totalBytes
			}));
		} else if (this.#warned && this.#total < this.#o.totalBytes * high * .9) this.#warned = false;
	}
};
function safeList(dir) {
	try {
		return readdirSync(dir, { withFileTypes: true });
	} catch {
		return [];
	}
}
function removeGame(data, gameId, usage) {
	let removed = 0;
	for (const ns of safeList(data)) {
		const dir = join(data, ns.name, segment(gameId));
		if (!ns.isDirectory() || !existsSync(dir)) continue;
		rmSync(dir, {
			recursive: true,
			force: true
		});
		usage?.forget(`${ns.name}/${segment(gameId)}`);
		removed++;
	}
	return removed;
}
const isSnapshot = (v) => typeof v === "object" && v !== null && Number.isSafeInteger(v.stateVersion) && typeof v.shared === "object";
var ServerStore = class {
	#dir;
	#file;
	#lock;
	#backups;
	#usage;
	#gameKey;
	constructor(data, namespace, gameId, serverId, usage) {
		this.#usage = usage;
		this.#gameKey = StoreUsage.key(namespace, gameId);
		this.#dir = join(data, segment(namespace ?? "main"), segment(gameId));
		this.#file = join(this.#dir, `${segment(serverId)}.json`);
		this.#lock = join(this.#dir, `${segment(serverId)}.lock`);
		this.#backups = join(this.#dir, "backups", segment(serverId));
	}
	claim() {
		return this.#locked(() => {
			const raw = this.#raw();
			const epoch = (raw?.epoch ?? 0) + 1;
			const snapshot = isSnapshot(raw) ? raw : void 0;
			this.#write(snapshot ? {
				...snapshot,
				epoch
			} : { epoch });
			return {
				snapshot,
				epoch
			};
		});
	}
	save(snapshot, now = Date.now()) {
		const saved = this.#locked(() => {
			if ((this.#raw()?.epoch ?? 0) !== snapshot.epoch) return false;
			this.#write({
				...snapshot,
				savedAt: now
			});
			return true;
		});
		if (saved && now - this.#newestBackup() >= BACKUP_EVERY_MS) this.backup({
			...snapshot,
			savedAt: now
		}, now);
		return saved;
	}
	backup(snapshot, now = Date.now()) {
		if (this.#usage && !this.#usage.roomForBackups()) return;
		mkdirSync(this.#backups, { recursive: true });
		let at = now;
		while (existsSync(join(this.#backups, `${at}.json`))) at++;
		const path = join(this.#backups, `${at}.json`);
		const text = JSON.stringify(snapshot);
		try {
			writeFileSync(path, text);
		} catch (error) {
			rmSync(path, { force: true });
			throw error;
		}
		this.#usage?.add(this.#gameKey, Buffer.byteLength(text));
		for (const old of this.backups().slice(BACKUPS_KEPT)) {
			const oldPath = join(this.#backups, `${old}.json`);
			const size = sizeOf(oldPath);
			rmSync(oldPath, { force: true });
			this.#usage?.add(this.#gameKey, -size);
		}
	}
	backups() {
		if (!existsSync(this.#backups)) return [];
		return readdirSync(this.#backups).map((name) => /^(\d{1,16})\.json$/.exec(name)?.[1]).filter((at) => at !== void 0).map(Number).sort((a, b) => b - a);
	}
	restore(at) {
		const path = join(this.#backups, `${at}.json`);
		if (!Number.isSafeInteger(at) || !existsSync(path)) return false;
		const snapshot = JSON.parse(readFileSync(path, "utf8"));
		return this.#locked(() => {
			let epoch = 0;
			try {
				epoch = this.#raw()?.epoch ?? 0;
			} catch {}
			this.#write({
				...snapshot,
				epoch
			});
			return true;
		});
	}
	read() {
		const raw = this.#raw();
		return isSnapshot(raw) ? raw : void 0;
	}
	#newestBackup() {
		return this.backups()[0] ?? -Infinity;
	}
	#raw() {
		let text;
		try {
			text = readFileSync(this.#file, "utf8");
		} catch (error) {
			if (error.code === "ENOENT") return void 0;
			throw error;
		}
		const raw = JSON.parse(text);
		if (typeof raw !== "object" || raw === null || Array.isArray(raw)) throw new Error(`${this.#file} isn't a server's state`);
		return raw;
	}
	#write(snapshot) {
		mkdirSync(this.#dir, { recursive: true });
		const tmp = `${this.#file}.${randomBytes(6).toString("hex")}.tmp`;
		const text = JSON.stringify(snapshot);
		const before = sizeOf(this.#file);
		try {
			const fd = openSync(tmp, "w", 384);
			try {
				writeSync(fd, text);
				fsyncSync(fd);
			} finally {
				closeSync(fd);
			}
			renameSync(tmp, this.#file);
		} catch (error) {
			rmSync(tmp, { force: true });
			throw error;
		}
		this.#usage?.add(this.#gameKey, Buffer.byteLength(text) - before);
		const dir = openSync(this.#dir, "r");
		try {
			fsyncSync(dir);
		} finally {
			closeSync(dir);
		}
	}
	#locked(fn) {
		mkdirSync(this.#dir, { recursive: true });
		for (let attempt = 0;; attempt++) try {
			closeSync(openSync(this.#lock, "wx"));
			break;
		} catch (error) {
			if (error.code !== "EEXIST") throw error;
			try {
				if (Date.now() - statSync(this.#lock).mtimeMs > STALE_LOCK_MS) unlinkSync(this.#lock);
			} catch {}
			if (attempt >= LOCK_TRIES) throw new Error(`the server's lock ${this.#lock} is held`);
			Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5);
		}
		try {
			return fn();
		} finally {
			try {
				unlinkSync(this.#lock);
			} catch {}
		}
	}
};
var require_constants = __commonJSMin(((exports, module) => {
	const BINARY_TYPES = [
		"nodebuffer",
		"arraybuffer",
		"fragments"
	];
	const hasBlob = typeof Blob !== "undefined";
	if (hasBlob) BINARY_TYPES.push("blob");
	module.exports = {
		BINARY_TYPES,
		CLOSE_TIMEOUT: 3e4,
		EMPTY_BUFFER: Buffer.alloc(0),
		GUID: "258EAFA5-E914-47DA-95CA-C5AB0DC85B11",
		hasBlob,
		kForOnEventAttribute: Symbol("kIsForOnEventAttribute"),
		kListener: Symbol("kListener"),
		kStatusCode: Symbol("status-code"),
		kWebSocket: Symbol("websocket"),
		NOOP: () => {}
	};
}));
var require__nf_absent_bufferutil = __commonJSMin((() => {
	throw new Error("bufferutil is not bundled");
}));
var require_buffer_util = __commonJSMin(((exports, module) => {
	const { websocketMask, websocketUnmask } = __require("http");
	const { EMPTY_BUFFER } = require_constants();
	const FastBuffer = Buffer[Symbol.species];
	function concat(list, totalLength) {
		if (list.length === 0) return EMPTY_BUFFER;
		if (list.length === 1) return list[0];
		const target = Buffer.allocUnsafe(totalLength);
		let offset = 0;
		for (let i = 0; i < list.length; i++) {
			const buf = list[i];
			target.set(buf, offset);
			offset += buf.length;
		}
		if (offset < totalLength) return new FastBuffer(target.buffer, target.byteOffset, offset);
		return target;
	}
	function _mask(source, mask, output, offset, length) {
		for (let i = 0; i < length; i++) output[offset + i] = source[i] ^ mask[i & 3];
	}
	function _unmask(buffer, mask) {
		for (let i = 0; i < buffer.length; i++) buffer[i] ^= mask[i & 3];
	}
	function toArrayBuffer(buf) {
		if (buf.length === buf.buffer.byteLength) return buf.buffer;
		return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length);
	}
	function toBuffer(data) {
		toBuffer.readOnly = true;
		if (Buffer.isBuffer(data)) return data;
		let buf;
		if (data instanceof ArrayBuffer) buf = new FastBuffer(data);
		else if (ArrayBuffer.isView(data)) buf = new FastBuffer(data.buffer, data.byteOffset, data.byteLength);
		else {
			buf = Buffer.from(data);
			toBuffer.readOnly = false;
		}
		return buf;
	}
	module.exports = {
		concat,
		mask: _mask,
		toArrayBuffer,
		toBuffer,
		unmask: _unmask
	};
	if (websocketMask) {
		module.exports.mask = function(source, mask, output, offset, length) {
			if (length < 24) _mask(source, mask, output, offset, length);
			else websocketMask(source, mask, output, offset, length);
		};
		module.exports.unmask = function(buffer, mask) {
			if (buffer.length < 24) _unmask(buffer, mask);
			else websocketUnmask(buffer, mask);
		};
	} else if (!process.env.WS_NO_BUFFER_UTIL) try {
		const bufferUtil = require__nf_absent_bufferutil();
		module.exports.mask = function(source, mask, output, offset, length) {
			if (length < 48) _mask(source, mask, output, offset, length);
			else bufferUtil.mask(source, mask, output, offset, length);
		};
		module.exports.unmask = function(buffer, mask) {
			if (buffer.length < 32) _unmask(buffer, mask);
			else bufferUtil.unmask(buffer, mask);
		};
	} catch (e) {}
}));
var require_limiter = __commonJSMin(((exports, module) => {
	const kDone = Symbol("kDone");
	const kRun = Symbol("kRun");
	var Limiter = class {
		constructor(concurrency) {
			this[kDone] = () => {
				this.pending--;
				this[kRun]();
			};
			this.concurrency = concurrency || Infinity;
			this.jobs = [];
			this.pending = 0;
		}
		add(job) {
			this.jobs.push(job);
			this[kRun]();
		}
		[kRun]() {
			if (this.pending === this.concurrency) return;
			if (this.jobs.length) {
				const job = this.jobs.shift();
				this.pending++;
				job(this[kDone]);
			}
		}
	};
	module.exports = Limiter;
}));
var require_permessage_deflate = __commonJSMin(((exports, module) => {
	const zlib = __require("zlib");
	const bufferUtil = require_buffer_util();
	const Limiter = require_limiter();
	const { kStatusCode } = require_constants();
	const FastBuffer = Buffer[Symbol.species];
	const TRAILER = Buffer.from([
		0,
		0,
		255,
		255
	]);
	const kPerMessageDeflate = Symbol("permessage-deflate");
	const kTotalLength = Symbol("total-length");
	const kCallback = Symbol("callback");
	const kBuffers = Symbol("buffers");
	const kError = Symbol("error");
	let zlibLimiter;
	var PerMessageDeflate = class {
		constructor(options) {
			this._options = options || {};
			this._threshold = this._options.threshold !== void 0 ? this._options.threshold : 1024;
			this._maxPayload = this._options.maxPayload | 0;
			this._isServer = !!this._options.isServer;
			this._deflate = null;
			this._inflate = null;
			this.params = null;
			if (!zlibLimiter) {
				const concurrency = this._options.concurrencyLimit !== void 0 ? this._options.concurrencyLimit : 10;
				zlibLimiter = new Limiter(concurrency);
			}
		}
		static get extensionName() {
			return "permessage-deflate";
		}
		offer() {
			const params = {};
			if (this._options.serverNoContextTakeover) params.server_no_context_takeover = true;
			if (this._options.clientNoContextTakeover) params.client_no_context_takeover = true;
			if (this._options.serverMaxWindowBits) params.server_max_window_bits = this._options.serverMaxWindowBits;
			if (this._options.clientMaxWindowBits) params.client_max_window_bits = this._options.clientMaxWindowBits;
			else if (this._options.clientMaxWindowBits == null) params.client_max_window_bits = true;
			return params;
		}
		accept(configurations) {
			configurations = this.normalizeParams(configurations);
			this.params = this._isServer ? this.acceptAsServer(configurations) : this.acceptAsClient(configurations);
			return this.params;
		}
		cleanup() {
			if (this._inflate) {
				this._inflate.close();
				this._inflate = null;
			}
			if (this._deflate) {
				const callback = this._deflate[kCallback];
				this._deflate.close();
				this._deflate = null;
				if (callback) callback(new Error("The deflate stream was closed while data was being processed"));
			}
		}
		acceptAsServer(offers) {
			const opts = this._options;
			const accepted = offers.find((params) => {
				if (opts.serverNoContextTakeover === false && params.server_no_context_takeover || params.server_max_window_bits && (opts.serverMaxWindowBits === false || typeof opts.serverMaxWindowBits === "number" && opts.serverMaxWindowBits > params.server_max_window_bits) || typeof opts.clientMaxWindowBits === "number" && (typeof params.client_max_window_bits === "number" ? opts.clientMaxWindowBits > params.client_max_window_bits : !params.client_max_window_bits)) return false;
				return true;
			});
			if (!accepted) throw new Error("None of the extension offers can be accepted");
			if (opts.serverNoContextTakeover) accepted.server_no_context_takeover = true;
			if (opts.clientNoContextTakeover) accepted.client_no_context_takeover = true;
			if (typeof opts.serverMaxWindowBits === "number") accepted.server_max_window_bits = opts.serverMaxWindowBits;
			if (typeof opts.clientMaxWindowBits === "number") accepted.client_max_window_bits = opts.clientMaxWindowBits;
			else if (accepted.client_max_window_bits === true || opts.clientMaxWindowBits === false) delete accepted.client_max_window_bits;
			return accepted;
		}
		acceptAsClient(response) {
			const params = response[0];
			if (this._options.clientNoContextTakeover === false && params.client_no_context_takeover) throw new Error("Unexpected parameter \"client_no_context_takeover\"");
			if (!params.client_max_window_bits) {
				if (typeof this._options.clientMaxWindowBits === "number") params.client_max_window_bits = this._options.clientMaxWindowBits;
			} else if (this._options.clientMaxWindowBits === false || typeof this._options.clientMaxWindowBits === "number" && params.client_max_window_bits > this._options.clientMaxWindowBits) throw new Error("Unexpected or invalid parameter \"client_max_window_bits\"");
			return params;
		}
		normalizeParams(configurations) {
			configurations.forEach((params) => {
				Object.keys(params).forEach((key) => {
					let value = params[key];
					if (value.length > 1) throw new Error(`Parameter "${key}" must have only a single value`);
					value = value[0];
					if (key === "client_max_window_bits") {
						if (value !== true) {
							const num = +value;
							if (!Number.isInteger(num) || num < 8 || num > 15) throw new TypeError(`Invalid value for parameter "${key}": ${value}`);
							value = num;
						} else if (!this._isServer) throw new TypeError(`Invalid value for parameter "${key}": ${value}`);
					} else if (key === "server_max_window_bits") {
						const num = +value;
						if (!Number.isInteger(num) || num < 8 || num > 15) throw new TypeError(`Invalid value for parameter "${key}": ${value}`);
						value = num;
					} else if (key === "client_no_context_takeover" || key === "server_no_context_takeover") {
						if (value !== true) throw new TypeError(`Invalid value for parameter "${key}": ${value}`);
					} else throw new Error(`Unknown parameter "${key}"`);
					params[key] = value;
				});
			});
			return configurations;
		}
		decompress(data, fin, callback) {
			zlibLimiter.add((done) => {
				this._decompress(data, fin, (err, result) => {
					done();
					callback(err, result);
				});
			});
		}
		compress(data, fin, callback) {
			zlibLimiter.add((done) => {
				this._compress(data, fin, (err, result) => {
					done();
					callback(err, result);
				});
			});
		}
		_decompress(data, fin, callback) {
			const endpoint = this._isServer ? "client" : "server";
			if (!this._inflate) {
				const key = `${endpoint}_max_window_bits`;
				const windowBits = typeof this.params[key] !== "number" ? zlib.Z_DEFAULT_WINDOWBITS : this.params[key];
				this._inflate = zlib.createInflateRaw({
					...this._options.zlibInflateOptions,
					windowBits
				});
				this._inflate[kPerMessageDeflate] = this;
				this._inflate[kTotalLength] = 0;
				this._inflate[kBuffers] = [];
				this._inflate.on("error", inflateOnError);
				this._inflate.on("data", inflateOnData);
			}
			this._inflate[kCallback] = callback;
			this._inflate.write(data);
			if (fin) this._inflate.write(TRAILER);
			this._inflate.flush(() => {
				const err = this._inflate[kError];
				if (err) {
					this._inflate.close();
					this._inflate = null;
					callback(err);
					return;
				}
				const data = bufferUtil.concat(this._inflate[kBuffers], this._inflate[kTotalLength]);
				if (this._inflate._readableState.endEmitted) {
					this._inflate.close();
					this._inflate = null;
				} else {
					this._inflate[kTotalLength] = 0;
					this._inflate[kBuffers] = [];
					if (fin && this.params[`${endpoint}_no_context_takeover`]) this._inflate.reset();
				}
				callback(null, data);
			});
		}
		_compress(data, fin, callback) {
			const endpoint = this._isServer ? "server" : "client";
			if (!this._deflate) {
				const key = `${endpoint}_max_window_bits`;
				const windowBits = typeof this.params[key] !== "number" ? zlib.Z_DEFAULT_WINDOWBITS : this.params[key];
				this._deflate = zlib.createDeflateRaw({
					...this._options.zlibDeflateOptions,
					windowBits
				});
				this._deflate[kTotalLength] = 0;
				this._deflate[kBuffers] = [];
				this._deflate.on("data", deflateOnData);
			}
			this._deflate[kCallback] = callback;
			this._deflate.write(data);
			this._deflate.flush(zlib.Z_SYNC_FLUSH, () => {
				if (!this._deflate) return;
				let data = bufferUtil.concat(this._deflate[kBuffers], this._deflate[kTotalLength]);
				if (fin) data = new FastBuffer(data.buffer, data.byteOffset, data.length - 4);
				this._deflate[kCallback] = null;
				this._deflate[kTotalLength] = 0;
				this._deflate[kBuffers] = [];
				if (fin && this.params[`${endpoint}_no_context_takeover`]) this._deflate.reset();
				callback(null, data);
			});
		}
	};
	module.exports = PerMessageDeflate;
	function deflateOnData(chunk) {
		this[kBuffers].push(chunk);
		this[kTotalLength] += chunk.length;
	}
	function inflateOnData(chunk) {
		this[kTotalLength] += chunk.length;
		if (this[kPerMessageDeflate]._maxPayload < 1 || this[kTotalLength] <= this[kPerMessageDeflate]._maxPayload) {
			this[kBuffers].push(chunk);
			return;
		}
		this[kError] = new RangeError("Max payload size exceeded");
		this[kError].code = "WS_ERR_UNSUPPORTED_MESSAGE_LENGTH";
		this[kError][kStatusCode] = 1009;
		this.removeListener("data", inflateOnData);
		this.reset();
	}
	function inflateOnError(err) {
		this[kPerMessageDeflate]._inflate = null;
		if (this[kError]) {
			this[kCallback](this[kError]);
			return;
		}
		err[kStatusCode] = 1007;
		this[kCallback](err);
	}
}));
var require__nf_absent_utf_8_validate = __commonJSMin((() => {
	throw new Error("utf-8-validate is not bundled");
}));
var require_validation = __commonJSMin(((exports, module) => {
	const { isUtf8 } = __require("buffer");
	const { hasBlob } = require_constants();
	const tokenChars = [
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		1,
		0,
		1,
		1,
		1,
		1,
		1,
		0,
		0,
		1,
		1,
		0,
		1,
		1,
		0,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		0,
		0,
		0,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		0,
		1,
		0,
		1,
		0
	];
	function isValidStatusCode(code) {
		return code >= 1e3 && code <= 1014 && code !== 1004 && code !== 1005 && code !== 1006 || code >= 3e3 && code <= 4999;
	}
	function _isValidUTF8(buf) {
		const len = buf.length;
		let i = 0;
		while (i < len) if ((buf[i] & 128) === 0) i++;
		else if ((buf[i] & 224) === 192) {
			if (i + 1 === len || (buf[i + 1] & 192) !== 128 || (buf[i] & 254) === 192) return false;
			i += 2;
		} else if ((buf[i] & 240) === 224) {
			if (i + 2 >= len || (buf[i + 1] & 192) !== 128 || (buf[i + 2] & 192) !== 128 || buf[i] === 224 && (buf[i + 1] & 224) === 128 || buf[i] === 237 && (buf[i + 1] & 224) === 160) return false;
			i += 3;
		} else if ((buf[i] & 248) === 240) {
			if (i + 3 >= len || (buf[i + 1] & 192) !== 128 || (buf[i + 2] & 192) !== 128 || (buf[i + 3] & 192) !== 128 || buf[i] === 240 && (buf[i + 1] & 240) === 128 || buf[i] === 244 && buf[i + 1] > 143 || buf[i] > 244) return false;
			i += 4;
		} else return false;
		return true;
	}
	function isBlob(value) {
		return hasBlob && typeof value === "object" && typeof value.arrayBuffer === "function" && typeof value.type === "string" && typeof value.stream === "function" && (value[Symbol.toStringTag] === "Blob" || value[Symbol.toStringTag] === "File");
	}
	module.exports = {
		isBlob,
		isValidStatusCode,
		isValidUTF8: _isValidUTF8,
		tokenChars
	};
	if (isUtf8) module.exports.isValidUTF8 = function(buf) {
		return buf.length < 24 ? _isValidUTF8(buf) : isUtf8(buf);
	};
	else if (!process.env.WS_NO_UTF_8_VALIDATE) try {
		const isValidUTF8 = require__nf_absent_utf_8_validate();
		module.exports.isValidUTF8 = function(buf) {
			return buf.length < 32 ? _isValidUTF8(buf) : isValidUTF8(buf);
		};
	} catch (e) {}
}));
var require_receiver = __commonJSMin(((exports, module) => {
	const { Writable } = __require("stream");
	const PerMessageDeflate = require_permessage_deflate();
	const { BINARY_TYPES, EMPTY_BUFFER, kStatusCode, kWebSocket } = require_constants();
	const { concat, toArrayBuffer, unmask } = require_buffer_util();
	const { isValidStatusCode, isValidUTF8 } = require_validation();
	const FastBuffer = Buffer[Symbol.species];
	const GET_INFO = 0;
	const GET_PAYLOAD_LENGTH_16 = 1;
	const GET_PAYLOAD_LENGTH_64 = 2;
	const GET_MASK = 3;
	const GET_DATA = 4;
	const INFLATING = 5;
	const DEFER_EVENT = 6;
	var Receiver = class extends Writable {
		constructor(options = {}) {
			super();
			this._allowSynchronousEvents = options.allowSynchronousEvents !== void 0 ? options.allowSynchronousEvents : true;
			this._binaryType = options.binaryType || BINARY_TYPES[0];
			this._extensions = options.extensions || {};
			this._isServer = !!options.isServer;
			this._maxBufferedChunks = options.maxBufferedChunks | 0;
			this._maxFragments = options.maxFragments | 0;
			this._maxPayload = options.maxPayload | 0;
			this._skipUTF8Validation = !!options.skipUTF8Validation;
			this[kWebSocket] = void 0;
			this._bufferedBytes = 0;
			this._buffers = [];
			this._compressed = false;
			this._payloadLength = 0;
			this._mask = void 0;
			this._fragmented = 0;
			this._masked = false;
			this._fin = false;
			this._opcode = 0;
			this._totalPayloadLength = 0;
			this._messageLength = 0;
			this._numFragments = 0;
			this._fragments = [];
			this._errored = false;
			this._loop = false;
			this._state = GET_INFO;
		}
		_write(chunk, encoding, cb) {
			if (this._opcode === 8 && this._state == GET_INFO) return cb();
			if (this._maxBufferedChunks > 0 && this._buffers.length >= this._maxBufferedChunks) {
				cb(this.createError(RangeError, "Too many buffered chunks", false, 1008, "WS_ERR_TOO_MANY_BUFFERED_PARTS"));
				return;
			}
			this._bufferedBytes += chunk.length;
			this._buffers.push(chunk);
			this.startLoop(cb);
		}
		consume(n) {
			this._bufferedBytes -= n;
			if (n === this._buffers[0].length) return this._buffers.shift();
			if (n < this._buffers[0].length) {
				const buf = this._buffers[0];
				this._buffers[0] = new FastBuffer(buf.buffer, buf.byteOffset + n, buf.length - n);
				return new FastBuffer(buf.buffer, buf.byteOffset, n);
			}
			const dst = Buffer.allocUnsafe(n);
			do {
				const buf = this._buffers[0];
				const offset = dst.length - n;
				if (n >= buf.length) dst.set(this._buffers.shift(), offset);
				else {
					dst.set(new Uint8Array(buf.buffer, buf.byteOffset, n), offset);
					this._buffers[0] = new FastBuffer(buf.buffer, buf.byteOffset + n, buf.length - n);
				}
				n -= buf.length;
			} while (n > 0);
			return dst;
		}
		startLoop(cb) {
			this._loop = true;
			do
				switch (this._state) {
					case GET_INFO:
						this.getInfo(cb);
						break;
					case GET_PAYLOAD_LENGTH_16:
						this.getPayloadLength16(cb);
						break;
					case GET_PAYLOAD_LENGTH_64:
						this.getPayloadLength64(cb);
						break;
					case GET_MASK:
						this.getMask();
						break;
					case GET_DATA:
						this.getData(cb);
						break;
					case INFLATING:
					case DEFER_EVENT:
						this._loop = false;
						return;
				}
			while (this._loop);
			if (!this._errored) cb();
		}
		getInfo(cb) {
			if (this._bufferedBytes < 2) {
				this._loop = false;
				return;
			}
			const buf = this.consume(2);
			if ((buf[0] & 48) !== 0) {
				cb(this.createError(RangeError, "RSV2 and RSV3 must be clear", true, 1002, "WS_ERR_UNEXPECTED_RSV_2_3"));
				return;
			}
			const compressed = (buf[0] & 64) === 64;
			if (compressed && !this._extensions[PerMessageDeflate.extensionName]) {
				cb(this.createError(RangeError, "RSV1 must be clear", true, 1002, "WS_ERR_UNEXPECTED_RSV_1"));
				return;
			}
			this._fin = (buf[0] & 128) === 128;
			this._opcode = buf[0] & 15;
			this._payloadLength = buf[1] & 127;
			if (this._opcode === 0) {
				if (compressed) {
					cb(this.createError(RangeError, "RSV1 must be clear", true, 1002, "WS_ERR_UNEXPECTED_RSV_1"));
					return;
				}
				if (!this._fragmented) {
					cb(this.createError(RangeError, "invalid opcode 0", true, 1002, "WS_ERR_INVALID_OPCODE"));
					return;
				}
				this._opcode = this._fragmented;
			} else if (this._opcode === 1 || this._opcode === 2) {
				if (this._fragmented) {
					cb(this.createError(RangeError, `invalid opcode ${this._opcode}`, true, 1002, "WS_ERR_INVALID_OPCODE"));
					return;
				}
				this._compressed = compressed;
			} else if (this._opcode > 7 && this._opcode < 11) {
				if (!this._fin) {
					cb(this.createError(RangeError, "FIN must be set", true, 1002, "WS_ERR_EXPECTED_FIN"));
					return;
				}
				if (compressed) {
					cb(this.createError(RangeError, "RSV1 must be clear", true, 1002, "WS_ERR_UNEXPECTED_RSV_1"));
					return;
				}
				if (this._payloadLength > 125 || this._opcode === 8 && this._payloadLength === 1) {
					cb(this.createError(RangeError, `invalid payload length ${this._payloadLength}`, true, 1002, "WS_ERR_INVALID_CONTROL_PAYLOAD_LENGTH"));
					return;
				}
			} else {
				cb(this.createError(RangeError, `invalid opcode ${this._opcode}`, true, 1002, "WS_ERR_INVALID_OPCODE"));
				return;
			}
			if (!this._fin && !this._fragmented) this._fragmented = this._opcode;
			this._masked = (buf[1] & 128) === 128;
			if (this._isServer) {
				if (!this._masked) {
					cb(this.createError(RangeError, "MASK must be set", true, 1002, "WS_ERR_EXPECTED_MASK"));
					return;
				}
			} else if (this._masked) {
				cb(this.createError(RangeError, "MASK must be clear", true, 1002, "WS_ERR_UNEXPECTED_MASK"));
				return;
			}
			if (this._payloadLength === 126) this._state = GET_PAYLOAD_LENGTH_16;
			else if (this._payloadLength === 127) this._state = GET_PAYLOAD_LENGTH_64;
			else this.haveLength(cb);
		}
		getPayloadLength16(cb) {
			if (this._bufferedBytes < 2) {
				this._loop = false;
				return;
			}
			this._payloadLength = this.consume(2).readUInt16BE(0);
			this.haveLength(cb);
		}
		getPayloadLength64(cb) {
			if (this._bufferedBytes < 8) {
				this._loop = false;
				return;
			}
			const buf = this.consume(8);
			const num = buf.readUInt32BE(0);
			if (num > Math.pow(2, 21) - 1) {
				cb(this.createError(RangeError, "Unsupported WebSocket frame: payload length > 2^53 - 1", false, 1009, "WS_ERR_UNSUPPORTED_DATA_PAYLOAD_LENGTH"));
				return;
			}
			this._payloadLength = num * Math.pow(2, 32) + buf.readUInt32BE(4);
			this.haveLength(cb);
		}
		haveLength(cb) {
			if (this._payloadLength && this._opcode < 8) {
				this._totalPayloadLength += this._payloadLength;
				if (this._totalPayloadLength > this._maxPayload && this._maxPayload > 0) {
					cb(this.createError(RangeError, "Max payload size exceeded", false, 1009, "WS_ERR_UNSUPPORTED_MESSAGE_LENGTH"));
					return;
				}
			}
			if (this._masked) this._state = GET_MASK;
			else this._state = GET_DATA;
		}
		getMask() {
			if (this._bufferedBytes < 4) {
				this._loop = false;
				return;
			}
			this._mask = this.consume(4);
			this._state = GET_DATA;
		}
		getData(cb) {
			let data = EMPTY_BUFFER;
			if (this._payloadLength) {
				if (this._bufferedBytes < this._payloadLength) {
					this._loop = false;
					return;
				}
				data = this.consume(this._payloadLength);
				if (this._masked && (this._mask[0] | this._mask[1] | this._mask[2] | this._mask[3]) !== 0) unmask(data, this._mask);
			}
			this._mask = void 0;
			if (this._opcode > 7) {
				this.controlMessage(data, cb);
				return;
			}
			if (this._maxFragments > 0 && ++this._numFragments > this._maxFragments) {
				cb(this.createError(RangeError, "Too many message fragments", false, 1008, "WS_ERR_TOO_MANY_BUFFERED_PARTS"));
				return;
			}
			if (this._compressed) {
				this._state = INFLATING;
				this.decompress(data, cb);
				return;
			}
			if (data.length) {
				this._messageLength = this._totalPayloadLength;
				this._fragments.push(data);
			}
			this.dataMessage(cb);
		}
		decompress(data, cb) {
			this._extensions[PerMessageDeflate.extensionName].decompress(data, this._fin, (err, buf) => {
				if (err) return cb(err);
				if (buf.length) {
					this._messageLength += buf.length;
					if (this._messageLength > this._maxPayload && this._maxPayload > 0) {
						cb(this.createError(RangeError, "Max payload size exceeded", false, 1009, "WS_ERR_UNSUPPORTED_MESSAGE_LENGTH"));
						return;
					}
					this._fragments.push(buf);
				}
				this.dataMessage(cb);
				if (this._state === GET_INFO) this.startLoop(cb);
			});
		}
		dataMessage(cb) {
			if (!this._fin) {
				this._state = GET_INFO;
				return;
			}
			const messageLength = this._messageLength;
			const fragments = this._fragments;
			this._totalPayloadLength = 0;
			this._messageLength = 0;
			this._fragmented = 0;
			this._numFragments = 0;
			this._fragments = [];
			if (this._opcode === 2) {
				let data;
				if (this._binaryType === "nodebuffer") data = concat(fragments, messageLength);
				else if (this._binaryType === "arraybuffer") data = toArrayBuffer(concat(fragments, messageLength));
				else if (this._binaryType === "blob") data = new Blob(fragments);
				else data = fragments;
				if (this._allowSynchronousEvents) {
					this.emit("message", data, true);
					this._state = GET_INFO;
				} else {
					this._state = DEFER_EVENT;
					setImmediate(() => {
						this.emit("message", data, true);
						this._state = GET_INFO;
						this.startLoop(cb);
					});
				}
			} else {
				const buf = concat(fragments, messageLength);
				if (!this._skipUTF8Validation && !isValidUTF8(buf)) {
					cb(this.createError(Error, "invalid UTF-8 sequence", true, 1007, "WS_ERR_INVALID_UTF8"));
					return;
				}
				if (this._state === INFLATING || this._allowSynchronousEvents) {
					this.emit("message", buf, false);
					this._state = GET_INFO;
				} else {
					this._state = DEFER_EVENT;
					setImmediate(() => {
						this.emit("message", buf, false);
						this._state = GET_INFO;
						this.startLoop(cb);
					});
				}
			}
		}
		controlMessage(data, cb) {
			if (this._opcode === 8) {
				if (data.length === 0) {
					this._loop = false;
					this.emit("conclude", 1005, EMPTY_BUFFER);
					this.end();
				} else {
					const code = data.readUInt16BE(0);
					if (!isValidStatusCode(code)) {
						cb(this.createError(RangeError, `invalid status code ${code}`, true, 1002, "WS_ERR_INVALID_CLOSE_CODE"));
						return;
					}
					const buf = new FastBuffer(data.buffer, data.byteOffset + 2, data.length - 2);
					if (!this._skipUTF8Validation && !isValidUTF8(buf)) {
						cb(this.createError(Error, "invalid UTF-8 sequence", true, 1007, "WS_ERR_INVALID_UTF8"));
						return;
					}
					this._loop = false;
					this.emit("conclude", code, buf);
					this.end();
				}
				this._state = GET_INFO;
				return;
			}
			if (this._allowSynchronousEvents) {
				this.emit(this._opcode === 9 ? "ping" : "pong", data);
				this._state = GET_INFO;
			} else {
				this._state = DEFER_EVENT;
				setImmediate(() => {
					this.emit(this._opcode === 9 ? "ping" : "pong", data);
					this._state = GET_INFO;
					this.startLoop(cb);
				});
			}
		}
		createError(ErrorCtor, message, prefix, statusCode, errorCode) {
			this._loop = false;
			this._errored = true;
			const err = new ErrorCtor(prefix ? `Invalid WebSocket frame: ${message}` : message);
			Error.captureStackTrace(err, this.createError);
			err.code = errorCode;
			err[kStatusCode] = statusCode;
			return err;
		}
	};
	module.exports = Receiver;
}));
var require_sender = __commonJSMin(((exports, module) => {
	const { Duplex: Duplex$3 } = __require("stream");
	const { randomFillSync } = __require("crypto");
	const { types: { isUint8Array } } = __require("util");
	const PerMessageDeflate = require_permessage_deflate();
	const { EMPTY_BUFFER, kWebSocket, NOOP } = require_constants();
	const { isBlob, isValidStatusCode } = require_validation();
	const { mask: applyMask, toBuffer } = require_buffer_util();
	const kByteLength = Symbol("kByteLength");
	const maskBuffer = Buffer.alloc(4);
	const RANDOM_POOL_SIZE = 8192;
	let randomPool;
	let randomPoolPointer = RANDOM_POOL_SIZE;
	const DEFAULT = 0;
	const DEFLATING = 1;
	const GET_BLOB_DATA = 2;
	module.exports = class Sender {
		constructor(socket, extensions, generateMask) {
			this._extensions = extensions || {};
			if (generateMask) {
				this._generateMask = generateMask;
				this._maskBuffer = Buffer.alloc(4);
			}
			this._socket = socket;
			this._firstFragment = true;
			this._compress = false;
			this._bufferedBytes = 0;
			this._queue = [];
			this._state = DEFAULT;
			this.onerror = NOOP;
			this[kWebSocket] = void 0;
		}
		static frame(data, options) {
			let mask;
			let merge = false;
			let offset = 2;
			let skipMasking = false;
			if (options.mask) {
				mask = options.maskBuffer || maskBuffer;
				if (options.generateMask) options.generateMask(mask);
				else {
					if (randomPoolPointer === RANDOM_POOL_SIZE) {
						if (randomPool === void 0) randomPool = Buffer.alloc(RANDOM_POOL_SIZE);
						randomFillSync(randomPool, 0, RANDOM_POOL_SIZE);
						randomPoolPointer = 0;
					}
					mask[0] = randomPool[randomPoolPointer++];
					mask[1] = randomPool[randomPoolPointer++];
					mask[2] = randomPool[randomPoolPointer++];
					mask[3] = randomPool[randomPoolPointer++];
				}
				skipMasking = (mask[0] | mask[1] | mask[2] | mask[3]) === 0;
				offset = 6;
			}
			let dataLength;
			if (typeof data === "string") {
				if ((!options.mask || skipMasking) && options[kByteLength] !== void 0) dataLength = options[kByteLength];
				else {
					data = Buffer.from(data);
					dataLength = data.length;
				}
			} else {
				dataLength = data.length;
				merge = options.mask && options.readOnly && !skipMasking;
			}
			let payloadLength = dataLength;
			if (dataLength >= 65536) {
				offset += 8;
				payloadLength = 127;
			} else if (dataLength > 125) {
				offset += 2;
				payloadLength = 126;
			}
			const target = Buffer.allocUnsafe(merge ? dataLength + offset : offset);
			target[0] = options.fin ? options.opcode | 128 : options.opcode;
			if (options.rsv1) target[0] |= 64;
			target[1] = payloadLength;
			if (payloadLength === 126) target.writeUInt16BE(dataLength, 2);
			else if (payloadLength === 127) {
				target[2] = target[3] = 0;
				target.writeUIntBE(dataLength, 4, 6);
			}
			if (!options.mask) return dataLength ? [target, data] : [target];
			target[1] |= 128;
			target[offset - 4] = mask[0];
			target[offset - 3] = mask[1];
			target[offset - 2] = mask[2];
			target[offset - 1] = mask[3];
			if (!dataLength) return [target];
			if (skipMasking) return [target, data];
			if (merge) {
				applyMask(data, mask, target, offset, dataLength);
				return [target];
			}
			applyMask(data, mask, data, 0, dataLength);
			return [target, data];
		}
		close(code, data, mask, cb) {
			let buf;
			if (code === void 0) buf = EMPTY_BUFFER;
			else if (typeof code !== "number" || !isValidStatusCode(code)) throw new TypeError("First argument must be a valid error code number");
			else if (data === void 0 || !data.length) {
				buf = Buffer.allocUnsafe(2);
				buf.writeUInt16BE(code, 0);
			} else {
				const length = Buffer.byteLength(data);
				if (length > 123) throw new RangeError("The message must not be greater than 123 bytes");
				buf = Buffer.allocUnsafe(2 + length);
				buf.writeUInt16BE(code, 0);
				if (typeof data === "string") buf.write(data, 2);
				else if (isUint8Array(data)) buf.set(data, 2);
				else throw new TypeError("Second argument must be a string or a Uint8Array");
			}
			const options = {
				[kByteLength]: buf.length,
				fin: true,
				generateMask: this._generateMask,
				mask,
				maskBuffer: this._maskBuffer,
				opcode: 8,
				readOnly: false,
				rsv1: false
			};
			if (this._state !== DEFAULT) this.enqueue([
				this.dispatch,
				buf,
				false,
				options,
				cb
			]);
			else this.sendFrame(Sender.frame(buf, options), cb);
		}
		ping(data, mask, cb) {
			let byteLength;
			let readOnly;
			if (typeof data === "string") {
				byteLength = Buffer.byteLength(data);
				readOnly = false;
			} else if (isBlob(data)) {
				byteLength = data.size;
				readOnly = false;
			} else {
				data = toBuffer(data);
				byteLength = data.length;
				readOnly = toBuffer.readOnly;
			}
			if (byteLength > 125) throw new RangeError("The data size must not be greater than 125 bytes");
			const options = {
				[kByteLength]: byteLength,
				fin: true,
				generateMask: this._generateMask,
				mask,
				maskBuffer: this._maskBuffer,
				opcode: 9,
				readOnly,
				rsv1: false
			};
			if (isBlob(data)) {
				if (this._state !== DEFAULT) this.enqueue([
					this.getBlobData,
					data,
					false,
					options,
					cb
				]);
				else this.getBlobData(data, false, options, cb);
			} else if (this._state !== DEFAULT) this.enqueue([
				this.dispatch,
				data,
				false,
				options,
				cb
			]);
			else this.sendFrame(Sender.frame(data, options), cb);
		}
		pong(data, mask, cb) {
			let byteLength;
			let readOnly;
			if (typeof data === "string") {
				byteLength = Buffer.byteLength(data);
				readOnly = false;
			} else if (isBlob(data)) {
				byteLength = data.size;
				readOnly = false;
			} else {
				data = toBuffer(data);
				byteLength = data.length;
				readOnly = toBuffer.readOnly;
			}
			if (byteLength > 125) throw new RangeError("The data size must not be greater than 125 bytes");
			const options = {
				[kByteLength]: byteLength,
				fin: true,
				generateMask: this._generateMask,
				mask,
				maskBuffer: this._maskBuffer,
				opcode: 10,
				readOnly,
				rsv1: false
			};
			if (isBlob(data)) {
				if (this._state !== DEFAULT) this.enqueue([
					this.getBlobData,
					data,
					false,
					options,
					cb
				]);
				else this.getBlobData(data, false, options, cb);
			} else if (this._state !== DEFAULT) this.enqueue([
				this.dispatch,
				data,
				false,
				options,
				cb
			]);
			else this.sendFrame(Sender.frame(data, options), cb);
		}
		send(data, options, cb) {
			const perMessageDeflate = this._extensions[PerMessageDeflate.extensionName];
			let opcode = options.binary ? 2 : 1;
			let rsv1 = options.compress;
			let byteLength;
			let readOnly;
			if (typeof data === "string") {
				byteLength = Buffer.byteLength(data);
				readOnly = false;
			} else if (isBlob(data)) {
				byteLength = data.size;
				readOnly = false;
			} else {
				data = toBuffer(data);
				byteLength = data.length;
				readOnly = toBuffer.readOnly;
			}
			if (this._firstFragment) {
				this._firstFragment = false;
				if (rsv1 && perMessageDeflate && perMessageDeflate.params[perMessageDeflate._isServer ? "server_no_context_takeover" : "client_no_context_takeover"]) rsv1 = byteLength >= perMessageDeflate._threshold;
				this._compress = rsv1;
			} else {
				rsv1 = false;
				opcode = 0;
			}
			if (options.fin) this._firstFragment = true;
			const opts = {
				[kByteLength]: byteLength,
				fin: options.fin,
				generateMask: this._generateMask,
				mask: options.mask,
				maskBuffer: this._maskBuffer,
				opcode,
				readOnly,
				rsv1
			};
			if (isBlob(data)) {
				if (this._state !== DEFAULT) this.enqueue([
					this.getBlobData,
					data,
					this._compress,
					opts,
					cb
				]);
				else this.getBlobData(data, this._compress, opts, cb);
			} else if (this._state !== DEFAULT) this.enqueue([
				this.dispatch,
				data,
				this._compress,
				opts,
				cb
			]);
			else this.dispatch(data, this._compress, opts, cb);
		}
		getBlobData(blob, compress, options, cb) {
			this._bufferedBytes += options[kByteLength];
			this._state = GET_BLOB_DATA;
			blob.arrayBuffer().then((arrayBuffer) => {
				if (this._socket.destroyed) {
					const err = new Error("The socket was closed while the blob was being read");
					process.nextTick(callCallbacks, this, err, cb);
					return;
				}
				this._bufferedBytes -= options[kByteLength];
				const data = toBuffer(arrayBuffer);
				if (!compress) {
					this._state = DEFAULT;
					this.sendFrame(Sender.frame(data, options), cb);
					this.dequeue();
				} else this.dispatch(data, compress, options, cb);
			}).catch((err) => {
				process.nextTick(onError, this, err, cb);
			});
		}
		dispatch(data, compress, options, cb) {
			if (!compress) {
				this.sendFrame(Sender.frame(data, options), cb);
				return;
			}
			const perMessageDeflate = this._extensions[PerMessageDeflate.extensionName];
			this._bufferedBytes += options[kByteLength];
			this._state = DEFLATING;
			perMessageDeflate.compress(data, options.fin, (_, buf) => {
				if (this._socket.destroyed) {
					const err = new Error("The socket was closed while data was being compressed");
					callCallbacks(this, err, cb);
					return;
				}
				this._bufferedBytes -= options[kByteLength];
				this._state = DEFAULT;
				options.readOnly = false;
				this.sendFrame(Sender.frame(buf, options), cb);
				this.dequeue();
			});
		}
		dequeue() {
			while (this._state === DEFAULT && this._queue.length) {
				const params = this._queue.shift();
				this._bufferedBytes -= params[3][kByteLength];
				Reflect.apply(params[0], this, params.slice(1));
			}
		}
		enqueue(params) {
			this._bufferedBytes += params[3][kByteLength];
			this._queue.push(params);
		}
		sendFrame(list, cb) {
			if (list.length === 2) {
				this._socket.cork();
				this._socket.write(list[0]);
				this._socket.write(list[1], cb);
				this._socket.uncork();
			} else this._socket.write(list[0], cb);
		}
	};
	function callCallbacks(sender, err, cb) {
		if (typeof cb === "function") cb(err);
		for (let i = 0; i < sender._queue.length; i++) {
			const params = sender._queue[i];
			const callback = params[params.length - 1];
			if (typeof callback === "function") callback(err);
		}
	}
	function onError(sender, err, cb) {
		callCallbacks(sender, err, cb);
		sender.onerror(err);
	}
}));
var require_event_target = __commonJSMin(((exports, module) => {
	const { kForOnEventAttribute, kListener } = require_constants();
	const kCode = Symbol("kCode");
	const kData = Symbol("kData");
	const kError = Symbol("kError");
	const kMessage = Symbol("kMessage");
	const kReason = Symbol("kReason");
	const kTarget = Symbol("kTarget");
	const kType = Symbol("kType");
	const kWasClean = Symbol("kWasClean");
	var Event = class {
		constructor(type) {
			this[kTarget] = null;
			this[kType] = type;
		}
		get target() {
			return this[kTarget];
		}
		get type() {
			return this[kType];
		}
	};
	Object.defineProperty(Event.prototype, "target", { enumerable: true });
	Object.defineProperty(Event.prototype, "type", { enumerable: true });
	var CloseEvent = class extends Event {
		constructor(type, options = {}) {
			super(type);
			this[kCode] = options.code === void 0 ? 0 : options.code;
			this[kReason] = options.reason === void 0 ? "" : options.reason;
			this[kWasClean] = options.wasClean === void 0 ? false : options.wasClean;
		}
		get code() {
			return this[kCode];
		}
		get reason() {
			return this[kReason];
		}
		get wasClean() {
			return this[kWasClean];
		}
	};
	Object.defineProperty(CloseEvent.prototype, "code", { enumerable: true });
	Object.defineProperty(CloseEvent.prototype, "reason", { enumerable: true });
	Object.defineProperty(CloseEvent.prototype, "wasClean", { enumerable: true });
	var ErrorEvent = class extends Event {
		constructor(type, options = {}) {
			super(type);
			this[kError] = options.error === void 0 ? null : options.error;
			this[kMessage] = options.message === void 0 ? "" : options.message;
		}
		get error() {
			return this[kError];
		}
		get message() {
			return this[kMessage];
		}
	};
	Object.defineProperty(ErrorEvent.prototype, "error", { enumerable: true });
	Object.defineProperty(ErrorEvent.prototype, "message", { enumerable: true });
	var MessageEvent = class extends Event {
		constructor(type, options = {}) {
			super(type);
			this[kData] = options.data === void 0 ? null : options.data;
		}
		get data() {
			return this[kData];
		}
	};
	Object.defineProperty(MessageEvent.prototype, "data", { enumerable: true });
	module.exports = {
		CloseEvent,
		ErrorEvent,
		Event,
		EventTarget: {
			addEventListener(type, handler, options = {}) {
				for (const listener of this.listeners(type)) if (!options[kForOnEventAttribute] && listener[kListener] === handler && !listener[kForOnEventAttribute]) return;
				let wrapper;
				if (type === "message") wrapper = function onMessage(data, isBinary) {
					const event = new MessageEvent("message", { data: isBinary ? data : data.toString() });
					event[kTarget] = this;
					callListener(handler, this, event);
				};
				else if (type === "close") wrapper = function onClose(code, message) {
					const event = new CloseEvent("close", {
						code,
						reason: message.toString(),
						wasClean: this._closeFrameReceived && this._closeFrameSent
					});
					event[kTarget] = this;
					callListener(handler, this, event);
				};
				else if (type === "error") wrapper = function onError(error) {
					const event = new ErrorEvent("error", {
						error,
						message: error.message
					});
					event[kTarget] = this;
					callListener(handler, this, event);
				};
				else if (type === "open") wrapper = function onOpen() {
					const event = new Event("open");
					event[kTarget] = this;
					callListener(handler, this, event);
				};
				else return;
				wrapper[kForOnEventAttribute] = !!options[kForOnEventAttribute];
				wrapper[kListener] = handler;
				if (options.once) this.once(type, wrapper);
				else this.on(type, wrapper);
			},
			removeEventListener(type, handler) {
				for (const listener of this.listeners(type)) if (listener[kListener] === handler && !listener[kForOnEventAttribute]) {
					this.removeListener(type, listener);
					break;
				}
			}
		},
		MessageEvent
	};
	function callListener(listener, thisArg, event) {
		if (typeof listener === "object" && listener.handleEvent) listener.handleEvent.call(listener, event);
		else listener.call(thisArg, event);
	}
}));
var require_extension = __commonJSMin(((exports, module) => {
	const { tokenChars } = require_validation();
	function push(dest, name, elem) {
		if (dest[name] === void 0) dest[name] = [elem];
		else dest[name].push(elem);
	}
	function parse(header) {
		const offers = Object.create(null);
		let params = Object.create(null);
		let mustUnescape = false;
		let isEscaping = false;
		let inQuotes = false;
		let extensionName;
		let paramName;
		let start = -1;
		let code = -1;
		let end = -1;
		let i = 0;
		for (; i < header.length; i++) {
			code = header.charCodeAt(i);
			if (extensionName === void 0) {
				if (end === -1 && tokenChars[code] === 1) {
					if (start === -1) start = i;
				} else if (i !== 0 && (code === 32 || code === 9)) {
					if (end === -1 && start !== -1) end = i;
				} else if (code === 59 || code === 44) {
					if (start === -1) throw new SyntaxError(`Unexpected character at index ${i}`);
					if (end === -1) end = i;
					const name = header.slice(start, end);
					if (code === 44) {
						push(offers, name, params);
						params = Object.create(null);
					} else extensionName = name;
					start = end = -1;
				} else throw new SyntaxError(`Unexpected character at index ${i}`);
			} else if (paramName === void 0) {
				if (end === -1 && tokenChars[code] === 1) {
					if (start === -1) start = i;
				} else if (code === 32 || code === 9) {
					if (end === -1 && start !== -1) end = i;
				} else if (code === 59 || code === 44) {
					if (start === -1) throw new SyntaxError(`Unexpected character at index ${i}`);
					if (end === -1) end = i;
					push(params, header.slice(start, end), true);
					if (code === 44) {
						push(offers, extensionName, params);
						params = Object.create(null);
						extensionName = void 0;
					}
					start = end = -1;
				} else if (code === 61 && start !== -1 && end === -1) {
					paramName = header.slice(start, i);
					start = end = -1;
				} else throw new SyntaxError(`Unexpected character at index ${i}`);
			} else if (isEscaping) {
				if (tokenChars[code] !== 1) throw new SyntaxError(`Unexpected character at index ${i}`);
				if (start === -1) start = i;
				else if (!mustUnescape) mustUnescape = true;
				isEscaping = false;
			} else if (inQuotes) {
				if (tokenChars[code] === 1) {
					if (start === -1) start = i;
				} else if (code === 34 && start !== -1) {
					inQuotes = false;
					end = i;
				} else if (code === 92) isEscaping = true;
				else throw new SyntaxError(`Unexpected character at index ${i}`);
			} else if (code === 34 && header.charCodeAt(i - 1) === 61) inQuotes = true;
			else if (end === -1 && tokenChars[code] === 1) {
				if (start === -1) start = i;
			} else if (start !== -1 && (code === 32 || code === 9)) {
				if (end === -1) end = i;
			} else if (code === 59 || code === 44) {
				if (start === -1) throw new SyntaxError(`Unexpected character at index ${i}`);
				if (end === -1) end = i;
				let value = header.slice(start, end);
				if (mustUnescape) {
					value = value.replace(/\\/g, "");
					mustUnescape = false;
				}
				push(params, paramName, value);
				if (code === 44) {
					push(offers, extensionName, params);
					params = Object.create(null);
					extensionName = void 0;
				}
				paramName = void 0;
				start = end = -1;
			} else throw new SyntaxError(`Unexpected character at index ${i}`);
		}
		if (start === -1 || inQuotes || code === 32 || code === 9) throw new SyntaxError("Unexpected end of input");
		if (end === -1) end = i;
		const token = header.slice(start, end);
		if (extensionName === void 0) push(offers, token, params);
		else {
			if (paramName === void 0) push(params, token, true);
			else if (mustUnescape) push(params, paramName, token.replace(/\\/g, ""));
			else push(params, paramName, token);
			push(offers, extensionName, params);
		}
		return offers;
	}
	function format(extensions) {
		return Object.keys(extensions).map((extension) => {
			let configurations = extensions[extension];
			if (!Array.isArray(configurations)) configurations = [configurations];
			return configurations.map((params) => {
				return [extension].concat(Object.keys(params).map((k) => {
					let values = params[k];
					if (!Array.isArray(values)) values = [values];
					return values.map((v) => v === true ? k : `${k}=${v}`).join("; ");
				})).join("; ");
			}).join(", ");
		}).join(", ");
	}
	module.exports = {
		format,
		parse
	};
}));
var require_websocket = __commonJSMin(((exports, module) => {
	const EventEmitter$1 = __require("events");
	const https = __require("https");
	const http$1 = __require("http");
	const net = __require("net");
	const querystring = __require("querystring");
	const tls = __require("tls");
	const { randomBytes: randomBytes$1, createHash: createHash$1 } = __require("crypto");
	const { Duplex: Duplex$2, Readable } = __require("stream");
	const { URL: URL$1 } = __require("url");
	const PerMessageDeflate = require_permessage_deflate();
	const Receiver = require_receiver();
	const Sender = require_sender();
	const { isBlob } = require_validation();
	const { BINARY_TYPES, CLOSE_TIMEOUT, EMPTY_BUFFER, GUID, kForOnEventAttribute, kListener, kStatusCode, kWebSocket, NOOP } = require_constants();
	const { EventTarget: { addEventListener, removeEventListener } } = require_event_target();
	const { format, parse } = require_extension();
	const { toBuffer } = require_buffer_util();
	const kAborted = Symbol("kAborted");
	const protocolVersions = [8, 13];
	const readyStates = [
		"CONNECTING",
		"OPEN",
		"CLOSING",
		"CLOSED"
	];
	const subprotocolRegex = /^[!#$%&'*+\-.0-9A-Z^_`|a-z~]+$/;
	var WebSocket = class WebSocket extends EventEmitter$1 {
		constructor(address, protocols, options) {
			super();
			this._binaryType = BINARY_TYPES[0];
			this._closeCode = 1006;
			this._closeFrameReceived = false;
			this._closeFrameSent = false;
			this._closeMessage = EMPTY_BUFFER;
			this._closeTimer = null;
			this._errorEmitted = false;
			this._extensions = {};
			this._paused = false;
			this._protocol = "";
			this._readyState = WebSocket.CONNECTING;
			this._receiver = null;
			this._sender = null;
			this._socket = null;
			if (address !== null) {
				this._bufferedAmount = 0;
				this._isServer = false;
				this._redirects = 0;
				if (protocols === void 0) {
					if (!options || options.protocols === void 0) protocols = [];
					else if (Array.isArray(options.protocols)) protocols = options.protocols;
					else protocols = [options.protocols];
				} else if (!Array.isArray(protocols)) {
					if (typeof protocols === "object" && protocols !== null) {
						options = protocols;
						if (options.protocols === void 0) protocols = [];
						else if (Array.isArray(options.protocols)) protocols = options.protocols;
						else protocols = [options.protocols];
					} else protocols = [protocols];
				}
				initAsClient(this, address, protocols, options);
			} else {
				this._autoPong = options.autoPong;
				this._closeTimeout = options.closeTimeout;
				this._isServer = true;
			}
		}
		get binaryType() {
			return this._binaryType;
		}
		set binaryType(type) {
			if (!BINARY_TYPES.includes(type)) return;
			this._binaryType = type;
			if (this._receiver) this._receiver._binaryType = type;
		}
		get bufferedAmount() {
			if (!this._socket) return this._bufferedAmount;
			return this._socket._writableState.length + this._sender._bufferedBytes;
		}
		get extensions() {
			return Object.keys(this._extensions).join();
		}
		get isPaused() {
			return this._paused;
		}
		get onclose() {
			return null;
		}
		get onerror() {
			return null;
		}
		get onopen() {
			return null;
		}
		get onmessage() {
			return null;
		}
		get protocol() {
			return this._protocol;
		}
		get readyState() {
			return this._readyState;
		}
		get url() {
			return this._url;
		}
		setSocket(socket, head, options) {
			const receiver = new Receiver({
				allowSynchronousEvents: options.allowSynchronousEvents,
				binaryType: this.binaryType,
				extensions: this._extensions,
				isServer: this._isServer,
				maxBufferedChunks: options.maxBufferedChunks,
				maxFragments: options.maxFragments,
				maxPayload: options.maxPayload,
				skipUTF8Validation: options.skipUTF8Validation
			});
			const sender = new Sender(socket, this._extensions, options.generateMask);
			this._receiver = receiver;
			this._sender = sender;
			this._socket = socket;
			receiver[kWebSocket] = this;
			sender[kWebSocket] = this;
			socket[kWebSocket] = this;
			receiver.on("conclude", receiverOnConclude);
			receiver.on("drain", receiverOnDrain);
			receiver.on("error", receiverOnError);
			receiver.on("message", receiverOnMessage);
			receiver.on("ping", receiverOnPing);
			receiver.on("pong", receiverOnPong);
			sender.onerror = senderOnError;
			if (socket.setTimeout) socket.setTimeout(0);
			if (socket.setNoDelay) socket.setNoDelay();
			if (head.length > 0) socket.unshift(head);
			socket.on("close", socketOnClose);
			socket.on("data", socketOnData);
			socket.on("end", socketOnEnd);
			socket.on("error", socketOnError);
			this._readyState = WebSocket.OPEN;
			this.emit("open");
		}
		emitClose() {
			if (!this._socket) {
				this._readyState = WebSocket.CLOSED;
				this.emit("close", this._closeCode, this._closeMessage);
				return;
			}
			if (this._extensions[PerMessageDeflate.extensionName]) this._extensions[PerMessageDeflate.extensionName].cleanup();
			this._receiver.removeAllListeners();
			this._readyState = WebSocket.CLOSED;
			this.emit("close", this._closeCode, this._closeMessage);
		}
		close(code, data) {
			if (this.readyState === WebSocket.CLOSED) return;
			if (this.readyState === WebSocket.CONNECTING) {
				abortHandshake(this, this._req, "WebSocket was closed before the connection was established");
				return;
			}
			if (this.readyState === WebSocket.CLOSING) {
				if (this._closeFrameSent && (this._closeFrameReceived || this._receiver._writableState.errorEmitted)) this._socket.end();
				return;
			}
			this._sender.close(code, data, !this._isServer, (err) => {
				if (err) return;
				this._closeFrameSent = true;
				if (this._closeFrameReceived || this._receiver._writableState.errorEmitted) this._socket.end();
			});
			this._readyState = WebSocket.CLOSING;
			setCloseTimer(this);
		}
		pause() {
			if (this.readyState === WebSocket.CONNECTING || this.readyState === WebSocket.CLOSED) return;
			this._paused = true;
			this._socket.pause();
		}
		ping(data, mask, cb) {
			if (this.readyState === WebSocket.CONNECTING) throw new Error("WebSocket is not open: readyState 0 (CONNECTING)");
			if (typeof data === "function") {
				cb = data;
				data = mask = void 0;
			} else if (typeof mask === "function") {
				cb = mask;
				mask = void 0;
			}
			if (typeof data === "number") data = data.toString();
			if (this.readyState !== WebSocket.OPEN) {
				sendAfterClose(this, data, cb);
				return;
			}
			if (mask === void 0) mask = !this._isServer;
			this._sender.ping(data || EMPTY_BUFFER, mask, cb);
		}
		pong(data, mask, cb) {
			if (this.readyState === WebSocket.CONNECTING) throw new Error("WebSocket is not open: readyState 0 (CONNECTING)");
			if (typeof data === "function") {
				cb = data;
				data = mask = void 0;
			} else if (typeof mask === "function") {
				cb = mask;
				mask = void 0;
			}
			if (typeof data === "number") data = data.toString();
			if (this.readyState !== WebSocket.OPEN) {
				sendAfterClose(this, data, cb);
				return;
			}
			if (mask === void 0) mask = !this._isServer;
			this._sender.pong(data || EMPTY_BUFFER, mask, cb);
		}
		resume() {
			if (this.readyState === WebSocket.CONNECTING || this.readyState === WebSocket.CLOSED) return;
			this._paused = false;
			if (!this._receiver._writableState.needDrain) this._socket.resume();
		}
		send(data, options, cb) {
			if (this.readyState === WebSocket.CONNECTING) throw new Error("WebSocket is not open: readyState 0 (CONNECTING)");
			if (typeof options === "function") {
				cb = options;
				options = {};
			}
			if (typeof data === "number") data = data.toString();
			if (this.readyState !== WebSocket.OPEN) {
				sendAfterClose(this, data, cb);
				return;
			}
			const opts = {
				binary: typeof data !== "string",
				mask: !this._isServer,
				compress: true,
				fin: true,
				...options
			};
			if (!this._extensions[PerMessageDeflate.extensionName]) opts.compress = false;
			this._sender.send(data || EMPTY_BUFFER, opts, cb);
		}
		terminate() {
			if (this.readyState === WebSocket.CLOSED) return;
			if (this.readyState === WebSocket.CONNECTING) {
				abortHandshake(this, this._req, "WebSocket was closed before the connection was established");
				return;
			}
			if (this._socket) {
				this._readyState = WebSocket.CLOSING;
				this._socket.destroy();
			}
		}
	};
	Object.defineProperty(WebSocket, "CONNECTING", {
		enumerable: true,
		value: readyStates.indexOf("CONNECTING")
	});
	Object.defineProperty(WebSocket.prototype, "CONNECTING", {
		enumerable: true,
		value: readyStates.indexOf("CONNECTING")
	});
	Object.defineProperty(WebSocket, "OPEN", {
		enumerable: true,
		value: readyStates.indexOf("OPEN")
	});
	Object.defineProperty(WebSocket.prototype, "OPEN", {
		enumerable: true,
		value: readyStates.indexOf("OPEN")
	});
	Object.defineProperty(WebSocket, "CLOSING", {
		enumerable: true,
		value: readyStates.indexOf("CLOSING")
	});
	Object.defineProperty(WebSocket.prototype, "CLOSING", {
		enumerable: true,
		value: readyStates.indexOf("CLOSING")
	});
	Object.defineProperty(WebSocket, "CLOSED", {
		enumerable: true,
		value: readyStates.indexOf("CLOSED")
	});
	Object.defineProperty(WebSocket.prototype, "CLOSED", {
		enumerable: true,
		value: readyStates.indexOf("CLOSED")
	});
	[
		"binaryType",
		"bufferedAmount",
		"extensions",
		"isPaused",
		"protocol",
		"readyState",
		"url"
	].forEach((property) => {
		Object.defineProperty(WebSocket.prototype, property, { enumerable: true });
	});
	[
		"open",
		"error",
		"close",
		"message"
	].forEach((method) => {
		Object.defineProperty(WebSocket.prototype, `on${method}`, {
			enumerable: true,
			get() {
				for (const listener of this.listeners(method)) if (listener[kForOnEventAttribute]) return listener[kListener];
				return null;
			},
			set(handler) {
				for (const listener of this.listeners(method)) if (listener[kForOnEventAttribute]) {
					this.removeListener(method, listener);
					break;
				}
				if (typeof handler !== "function") return;
				this.addEventListener(method, handler, { [kForOnEventAttribute]: true });
			}
		});
	});
	WebSocket.prototype.addEventListener = addEventListener;
	WebSocket.prototype.removeEventListener = removeEventListener;
	module.exports = WebSocket;
	function initAsClient(websocket, address, protocols, options) {
		const opts = {
			allowSynchronousEvents: true,
			autoPong: true,
			closeTimeout: CLOSE_TIMEOUT,
			protocolVersion: protocolVersions[1],
			maxBufferedChunks: 262144,
			maxFragments: 16384,
			maxPayload: 104857600,
			skipUTF8Validation: false,
			perMessageDeflate: true,
			followRedirects: false,
			maxRedirects: 10,
			...options,
			socketPath: void 0,
			hostname: void 0,
			protocol: void 0,
			protocols: void 0,
			timeout: void 0,
			method: "GET",
			host: void 0,
			path: void 0,
			port: void 0
		};
		websocket._autoPong = opts.autoPong;
		websocket._closeTimeout = opts.closeTimeout;
		if (!protocolVersions.includes(opts.protocolVersion)) throw new RangeError(`Unsupported protocol version: ${opts.protocolVersion} (supported versions: ${protocolVersions.join(", ")})`);
		let parsedUrl;
		if (address instanceof URL$1) parsedUrl = address;
		else try {
			parsedUrl = new URL$1(address);
		} catch {
			throw new SyntaxError(`Invalid URL: ${address}`);
		}
		if (parsedUrl.protocol === "http:" || parsedUrl.protocol === "https:") {
			parsedUrl = new URL$1(parsedUrl);
			parsedUrl.protocol = parsedUrl.protocol === "http:" ? "ws:" : "wss:";
		}
		websocket._url = parsedUrl.href;
		const isSecure = parsedUrl.protocol === "wss:";
		const isIpcUrl = parsedUrl.protocol === "ws+unix:";
		let invalidUrlMessage;
		if (parsedUrl.protocol !== "ws:" && !isSecure && !isIpcUrl) invalidUrlMessage = "The URL's protocol must be one of \"ws:\", \"wss:\", \"http:\", \"https:\", or \"ws+unix:\"";
		else if (isIpcUrl && !parsedUrl.pathname) invalidUrlMessage = "The URL's pathname is empty";
		else if (parsedUrl.hash) invalidUrlMessage = "The URL contains a fragment identifier";
		if (invalidUrlMessage) {
			const err = new SyntaxError(invalidUrlMessage);
			if (websocket._redirects === 0) throw err;
			else {
				emitErrorAndClose(websocket, err);
				return;
			}
		}
		const defaultPort = isSecure ? 443 : 80;
		const key = randomBytes$1(16).toString("base64");
		const request = isSecure ? https.request : http$1.request;
		const protocolSet = new Set();
		let perMessageDeflate;
		opts.createConnection = opts.createConnection || (isSecure ? tlsConnect : netConnect);
		opts.defaultPort = opts.defaultPort || defaultPort;
		opts.port = parsedUrl.port || defaultPort;
		opts.host = parsedUrl.hostname.startsWith("[") ? parsedUrl.hostname.slice(1, -1) : parsedUrl.hostname;
		opts.headers = {
			...opts.headers,
			"Sec-WebSocket-Version": opts.protocolVersion,
			"Sec-WebSocket-Key": key,
			Connection: "Upgrade",
			Upgrade: "websocket"
		};
		opts.path = parsedUrl.pathname + parsedUrl.search;
		opts.timeout = opts.handshakeTimeout;
		if (opts.perMessageDeflate) {
			perMessageDeflate = new PerMessageDeflate({
				...opts.perMessageDeflate,
				isServer: false,
				maxPayload: opts.maxPayload
			});
			opts.headers["Sec-WebSocket-Extensions"] = format({ [PerMessageDeflate.extensionName]: perMessageDeflate.offer() });
		}
		if (protocols.length) {
			for (const protocol of protocols) {
				if (typeof protocol !== "string" || !subprotocolRegex.test(protocol) || protocolSet.has(protocol)) throw new SyntaxError("An invalid or duplicated subprotocol was specified");
				protocolSet.add(protocol);
			}
			opts.headers["Sec-WebSocket-Protocol"] = protocols.join(",");
		}
		if (opts.origin) {
			if (opts.protocolVersion < 13) opts.headers["Sec-WebSocket-Origin"] = opts.origin;
			else opts.headers.Origin = opts.origin;
		}
		if (parsedUrl.username || parsedUrl.password) opts.auth = `${querystring.unescape(parsedUrl.username)}:${querystring.unescape(parsedUrl.password)}`;
		if (isIpcUrl) {
			const i = opts.path.indexOf(":");
			if (i === -1) {
				opts.socketPath = opts.path;
				opts.path = "";
			} else {
				opts.socketPath = opts.path.slice(0, i);
				opts.path = opts.path.slice(i + 1);
			}
		}
		let req;
		if (opts.followRedirects) {
			if (websocket._redirects === 0) {
				websocket._originalIpc = isIpcUrl;
				websocket._originalSecure = isSecure;
				websocket._originalHostOrSocketPath = isIpcUrl ? opts.socketPath : parsedUrl.host;
				const headers = options && options.headers;
				options = {
					...options,
					headers: {}
				};
				if (headers) for (const [key, value] of Object.entries(headers)) options.headers[key.toLowerCase()] = value;
			} else if (websocket.listenerCount("redirect") === 0) {
				const isSameHost = isIpcUrl ? websocket._originalIpc ? opts.socketPath === websocket._originalHostOrSocketPath : false : websocket._originalIpc ? false : parsedUrl.host === websocket._originalHostOrSocketPath;
				if (!isSameHost || websocket._originalSecure && !isSecure) {
					delete opts.headers.authorization;
					delete opts.headers.cookie;
					if (!isSameHost) delete opts.headers.host;
					opts.auth = void 0;
				}
			}
			if (opts.auth && !options.headers.authorization) options.headers.authorization = "Basic " + Buffer.from(opts.auth).toString("base64");
			req = websocket._req = request(opts);
			if (websocket._redirects) websocket.emit("redirect", websocket.url, req);
		} else req = websocket._req = request(opts);
		if (opts.timeout) req.on("timeout", () => {
			abortHandshake(websocket, req, "Opening handshake has timed out");
		});
		req.on("error", (err) => {
			if (req === null || req[kAborted]) return;
			req = websocket._req = null;
			emitErrorAndClose(websocket, err);
		});
		req.on("response", (res) => {
			const location = res.headers.location;
			const statusCode = res.statusCode;
			if (location && opts.followRedirects && statusCode >= 300 && statusCode < 400) {
				if (++websocket._redirects > opts.maxRedirects) {
					abortHandshake(websocket, req, "Maximum redirects exceeded");
					return;
				}
				req.abort();
				let addr;
				try {
					addr = new URL$1(location, address);
				} catch (e) {
					emitErrorAndClose(websocket, new SyntaxError(`Invalid URL: ${location}`));
					return;
				}
				initAsClient(websocket, addr, protocols, options);
			} else if (!websocket.emit("unexpected-response", req, res)) abortHandshake(websocket, req, `Unexpected server response: ${res.statusCode}`);
		});
		req.on("upgrade", (res, socket, head) => {
			websocket.emit("upgrade", res);
			if (websocket.readyState !== WebSocket.CONNECTING) return;
			req = websocket._req = null;
			const upgrade = res.headers.upgrade;
			if (upgrade === void 0 || upgrade.toLowerCase() !== "websocket") {
				abortHandshake(websocket, socket, "Invalid Upgrade header");
				return;
			}
			const digest = createHash$1("sha1").update(key + GUID).digest("base64");
			if (res.headers["sec-websocket-accept"] !== digest) {
				abortHandshake(websocket, socket, "Invalid Sec-WebSocket-Accept header");
				return;
			}
			const serverProt = res.headers["sec-websocket-protocol"];
			let protError;
			if (serverProt !== void 0) {
				if (!protocolSet.size) protError = "Server sent a subprotocol but none was requested";
				else if (!protocolSet.has(serverProt)) protError = "Server sent an invalid subprotocol";
			} else if (protocolSet.size) protError = "Server sent no subprotocol";
			if (protError) {
				abortHandshake(websocket, socket, protError);
				return;
			}
			if (serverProt) websocket._protocol = serverProt;
			const secWebSocketExtensions = res.headers["sec-websocket-extensions"];
			if (secWebSocketExtensions !== void 0) {
				if (!perMessageDeflate) {
					abortHandshake(websocket, socket, "Server sent a Sec-WebSocket-Extensions header but no extension was requested");
					return;
				}
				let extensions;
				try {
					extensions = parse(secWebSocketExtensions);
				} catch (err) {
					abortHandshake(websocket, socket, "Invalid Sec-WebSocket-Extensions header");
					return;
				}
				const extensionNames = Object.keys(extensions);
				if (extensionNames.length !== 1 || extensionNames[0] !== PerMessageDeflate.extensionName) {
					abortHandshake(websocket, socket, "Server indicated an extension that was not requested");
					return;
				}
				try {
					perMessageDeflate.accept(extensions[PerMessageDeflate.extensionName]);
				} catch (err) {
					abortHandshake(websocket, socket, "Invalid Sec-WebSocket-Extensions header");
					return;
				}
				websocket._extensions[PerMessageDeflate.extensionName] = perMessageDeflate;
			}
			websocket.setSocket(socket, head, {
				allowSynchronousEvents: opts.allowSynchronousEvents,
				generateMask: opts.generateMask,
				maxBufferedChunks: opts.maxBufferedChunks,
				maxFragments: opts.maxFragments,
				maxPayload: opts.maxPayload,
				skipUTF8Validation: opts.skipUTF8Validation
			});
		});
		if (opts.finishRequest) opts.finishRequest(req, websocket);
		else req.end();
	}
	function emitErrorAndClose(websocket, err) {
		websocket._readyState = WebSocket.CLOSING;
		websocket._errorEmitted = true;
		websocket.emit("error", err);
		websocket.emitClose();
	}
	function netConnect(options) {
		options.path = options.socketPath;
		return net.connect(options);
	}
	function tlsConnect(options) {
		options.path = void 0;
		if (!options.servername && options.servername !== "") options.servername = net.isIP(options.host) ? "" : options.host;
		return tls.connect(options);
	}
	function abortHandshake(websocket, stream, message) {
		websocket._readyState = WebSocket.CLOSING;
		const err = new Error(message);
		Error.captureStackTrace(err, abortHandshake);
		if (stream.setHeader) {
			stream[kAborted] = true;
			stream.abort();
			if (stream.socket && !stream.socket.destroyed) stream.socket.destroy();
			process.nextTick(emitErrorAndClose, websocket, err);
		} else {
			stream.destroy(err);
			stream.once("error", websocket.emit.bind(websocket, "error"));
			stream.once("close", websocket.emitClose.bind(websocket));
		}
	}
	function sendAfterClose(websocket, data, cb) {
		if (data) {
			const length = isBlob(data) ? data.size : toBuffer(data).length;
			if (websocket._socket) websocket._sender._bufferedBytes += length;
			else websocket._bufferedAmount += length;
		}
		if (cb) {
			const err = new Error(`WebSocket is not open: readyState ${websocket.readyState} (${readyStates[websocket.readyState]})`);
			process.nextTick(cb, err);
		}
	}
	function receiverOnConclude(code, reason) {
		const websocket = this[kWebSocket];
		websocket._closeFrameReceived = true;
		websocket._closeCode = code;
		if (reason.length === 0) websocket._closeMessage = EMPTY_BUFFER;
		else {
			websocket._closeMessage = Buffer.allocUnsafeSlow(reason.length);
			websocket._closeMessage.set(reason);
		}
		if (websocket._socket[kWebSocket] === void 0) return;
		websocket._socket.removeListener("data", socketOnData);
		process.nextTick(resume, websocket._socket);
		if (code === 1005) websocket.close();
		else websocket.close(code, reason);
	}
	function receiverOnDrain() {
		const websocket = this[kWebSocket];
		if (!websocket.isPaused) websocket._socket.resume();
	}
	function receiverOnError(err) {
		const websocket = this[kWebSocket];
		if (websocket._socket[kWebSocket] !== void 0) {
			websocket._socket.removeListener("data", socketOnData);
			process.nextTick(resume, websocket._socket);
			websocket.close(err[kStatusCode]);
		}
		if (!websocket._errorEmitted) {
			websocket._errorEmitted = true;
			websocket.emit("error", err);
		}
	}
	function receiverOnFinish() {
		this[kWebSocket].emitClose();
	}
	function receiverOnMessage(data, isBinary) {
		this[kWebSocket].emit("message", data, isBinary);
	}
	function receiverOnPing(data) {
		const websocket = this[kWebSocket];
		if (websocket._autoPong) websocket.pong(data, !this._isServer, NOOP);
		websocket.emit("ping", data);
	}
	function receiverOnPong(data) {
		this[kWebSocket].emit("pong", data);
	}
	function resume(stream) {
		stream.resume();
	}
	function senderOnError(err) {
		const websocket = this[kWebSocket];
		if (websocket.readyState === WebSocket.CLOSED) return;
		if (websocket.readyState === WebSocket.OPEN) {
			websocket._readyState = WebSocket.CLOSING;
			setCloseTimer(websocket);
		}
		this._socket.end();
		if (!websocket._errorEmitted) {
			websocket._errorEmitted = true;
			websocket.emit("error", err);
		}
	}
	function setCloseTimer(websocket) {
		websocket._closeTimer = setTimeout(websocket._socket.destroy.bind(websocket._socket), websocket._closeTimeout);
	}
	function socketOnClose() {
		const websocket = this[kWebSocket];
		this.removeListener("close", socketOnClose);
		this.removeListener("data", socketOnData);
		this.removeListener("end", socketOnEnd);
		websocket._readyState = WebSocket.CLOSING;
		if (!this._readableState.endEmitted && !websocket._closeFrameReceived && !websocket._receiver._writableState.errorEmitted && this._readableState.length !== 0) {
			const chunk = this.read(this._readableState.length);
			websocket._receiver.write(chunk);
		}
		websocket._receiver.end();
		this[kWebSocket] = void 0;
		clearTimeout(websocket._closeTimer);
		if (websocket._receiver._writableState.finished || websocket._receiver._writableState.errorEmitted) websocket.emitClose();
		else {
			websocket._receiver.on("error", receiverOnFinish);
			websocket._receiver.on("finish", receiverOnFinish);
		}
	}
	function socketOnData(chunk) {
		if (!this[kWebSocket]._receiver.write(chunk)) this.pause();
	}
	function socketOnEnd() {
		const websocket = this[kWebSocket];
		websocket._readyState = WebSocket.CLOSING;
		websocket._receiver.end();
		this.end();
	}
	function socketOnError() {
		const websocket = this[kWebSocket];
		this.removeListener("error", socketOnError);
		this.on("error", NOOP);
		if (websocket) {
			websocket._readyState = WebSocket.CLOSING;
			this.destroy();
		}
	}
}));
var require_stream = __commonJSMin(((exports, module) => {
	require_websocket();
	const { Duplex: Duplex$1 } = __require("stream");
	function emitClose(stream) {
		stream.emit("close");
	}
	function duplexOnEnd() {
		if (!this.destroyed && this._writableState.finished) this.destroy();
	}
	function duplexOnError(err) {
		this.removeListener("error", duplexOnError);
		this.destroy();
		if (this.listenerCount("error") === 0) this.emit("error", err);
	}
	function createWebSocketStream(ws, options) {
		let terminateOnDestroy = true;
		const duplex = new Duplex$1({
			...options,
			autoDestroy: false,
			emitClose: false,
			objectMode: false,
			writableObjectMode: false
		});
		ws.on("message", function message(msg, isBinary) {
			const data = !isBinary && duplex._readableState.objectMode ? msg.toString() : msg;
			if (!duplex.push(data)) ws.pause();
		});
		ws.once("error", function error(err) {
			if (duplex.destroyed) return;
			terminateOnDestroy = false;
			duplex.destroy(err);
		});
		ws.once("close", function close() {
			if (duplex.destroyed) return;
			duplex.push(null);
		});
		duplex._destroy = function(err, callback) {
			if (ws.readyState === ws.CLOSED) {
				callback(err);
				process.nextTick(emitClose, duplex);
				return;
			}
			let called = false;
			ws.once("error", function error(err) {
				called = true;
				callback(err);
			});
			ws.once("close", function close() {
				if (!called) callback(err);
				process.nextTick(emitClose, duplex);
			});
			if (terminateOnDestroy) ws.terminate();
		};
		duplex._final = function(callback) {
			if (ws.readyState === ws.CONNECTING) {
				ws.once("open", function open() {
					duplex._final(callback);
				});
				return;
			}
			if (ws._socket === null) return;
			if (ws._socket._writableState.finished) {
				callback();
				if (duplex._readableState.endEmitted) duplex.destroy();
			} else {
				ws._socket.once("finish", function finish() {
					callback();
				});
				ws.close();
			}
		};
		duplex._read = function() {
			if (ws.isPaused) ws.resume();
		};
		duplex._write = function(chunk, encoding, callback) {
			if (ws.readyState === ws.CONNECTING) {
				ws.once("open", function open() {
					duplex._write(chunk, encoding, callback);
				});
				return;
			}
			ws.send(chunk, callback);
		};
		duplex.on("end", duplexOnEnd);
		duplex.on("error", duplexOnError);
		return duplex;
	}
	module.exports = createWebSocketStream;
}));
var require_subprotocol = __commonJSMin(((exports, module) => {
	const { tokenChars } = require_validation();
	function parse(header) {
		const protocols = new Set();
		let start = -1;
		let end = -1;
		let i = 0;
		for (; i < header.length; i++) {
			const code = header.charCodeAt(i);
			if (end === -1 && tokenChars[code] === 1) {
				if (start === -1) start = i;
			} else if (i !== 0 && (code === 32 || code === 9)) {
				if (end === -1 && start !== -1) end = i;
			} else if (code === 44) {
				if (start === -1) throw new SyntaxError(`Unexpected character at index ${i}`);
				if (end === -1) end = i;
				const protocol = header.slice(start, end);
				if (protocols.has(protocol)) throw new SyntaxError(`The "${protocol}" subprotocol is duplicated`);
				protocols.add(protocol);
				start = end = -1;
			} else throw new SyntaxError(`Unexpected character at index ${i}`);
		}
		if (start === -1 || end !== -1) throw new SyntaxError("Unexpected end of input");
		const protocol = header.slice(start, i);
		if (protocols.has(protocol)) throw new SyntaxError(`The "${protocol}" subprotocol is duplicated`);
		protocols.add(protocol);
		return protocols;
	}
	module.exports = { parse };
}));
var require_websocket_server = __commonJSMin(((exports, module) => {
	const EventEmitter = __require("events");
	const http = __require("http");
	const { Duplex } = __require("stream");
	const { createHash } = __require("crypto");
	const extension = require_extension();
	const PerMessageDeflate = require_permessage_deflate();
	const subprotocol = require_subprotocol();
	const WebSocket = require_websocket();
	const { CLOSE_TIMEOUT, GUID, kWebSocket } = require_constants();
	const keyRegex = /^[+/0-9A-Za-z]{22}==$/;
	const RUNNING = 0;
	const CLOSING = 1;
	const CLOSED = 2;
	var WebSocketServer = class extends EventEmitter {
		constructor(options, callback) {
			super();
			options = {
				allowSynchronousEvents: true,
				autoPong: true,
				maxBufferedChunks: 262144,
				maxFragments: 16384,
				maxPayload: 104857600,
				skipUTF8Validation: false,
				perMessageDeflate: false,
				handleProtocols: null,
				clientTracking: true,
				closeTimeout: CLOSE_TIMEOUT,
				verifyClient: null,
				noServer: false,
				backlog: null,
				server: null,
				host: null,
				path: null,
				port: null,
				WebSocket,
				...options
			};
			if (options.port == null && !options.server && !options.noServer || options.port != null && (options.server || options.noServer) || options.server && options.noServer) throw new TypeError("One and only one of the \"port\", \"server\", or \"noServer\" options must be specified");
			if (options.port != null) {
				this._server = http.createServer((req, res) => {
					const body = http.STATUS_CODES[426];
					res.writeHead(426, {
						"Content-Length": body.length,
						"Content-Type": "text/plain"
					});
					res.end(body);
				});
				this._server.listen(options.port, options.host, options.backlog, callback);
			} else if (options.server) this._server = options.server;
			if (this._server) {
				const emitConnection = this.emit.bind(this, "connection");
				this._removeListeners = addListeners(this._server, {
					listening: this.emit.bind(this, "listening"),
					error: this.emit.bind(this, "error"),
					upgrade: (req, socket, head) => {
						this.handleUpgrade(req, socket, head, emitConnection);
					}
				});
			}
			if (options.perMessageDeflate === true) options.perMessageDeflate = {};
			if (options.clientTracking) {
				this.clients = new Set();
				this._shouldEmitClose = false;
			}
			this.options = options;
			this._state = RUNNING;
		}
		address() {
			if (this.options.noServer) throw new Error("The server is operating in \"noServer\" mode");
			if (!this._server) return null;
			return this._server.address();
		}
		close(cb) {
			if (this._state === CLOSED) {
				if (cb) this.once("close", () => {
					cb(new Error("The server is not running"));
				});
				process.nextTick(emitClose, this);
				return;
			}
			if (cb) this.once("close", cb);
			if (this._state === CLOSING) return;
			this._state = CLOSING;
			if (this.options.noServer || this.options.server) {
				if (this._server) {
					this._removeListeners();
					this._removeListeners = this._server = null;
				}
				if (this.clients) {
					if (!this.clients.size) process.nextTick(emitClose, this);
					else this._shouldEmitClose = true;
				} else process.nextTick(emitClose, this);
			} else {
				const server = this._server;
				this._removeListeners();
				this._removeListeners = this._server = null;
				server.close(() => {
					emitClose(this);
				});
			}
		}
		shouldHandle(req) {
			if (this.options.path) {
				const index = req.url.indexOf("?");
				if ((index !== -1 ? req.url.slice(0, index) : req.url) !== this.options.path) return false;
			}
			return true;
		}
		handleUpgrade(req, socket, head, cb) {
			socket.on("error", socketOnError);
			const key = req.headers["sec-websocket-key"];
			const upgrade = req.headers.upgrade;
			const version = +req.headers["sec-websocket-version"];
			if (req.method !== "GET") {
				abortHandshakeOrEmitwsClientError(this, req, socket, 405, "Invalid HTTP method");
				return;
			}
			if (upgrade === void 0 || upgrade.toLowerCase() !== "websocket") {
				abortHandshakeOrEmitwsClientError(this, req, socket, 400, "Invalid Upgrade header");
				return;
			}
			if (key === void 0 || !keyRegex.test(key)) {
				abortHandshakeOrEmitwsClientError(this, req, socket, 400, "Missing or invalid Sec-WebSocket-Key header");
				return;
			}
			if (version !== 13 && version !== 8) {
				abortHandshakeOrEmitwsClientError(this, req, socket, 400, "Missing or invalid Sec-WebSocket-Version header", { "Sec-WebSocket-Version": "13, 8" });
				return;
			}
			if (!this.shouldHandle(req)) {
				abortHandshake(socket, 400);
				return;
			}
			const secWebSocketProtocol = req.headers["sec-websocket-protocol"];
			let protocols = new Set();
			if (secWebSocketProtocol !== void 0) try {
				protocols = subprotocol.parse(secWebSocketProtocol);
			} catch (err) {
				abortHandshakeOrEmitwsClientError(this, req, socket, 400, "Invalid Sec-WebSocket-Protocol header");
				return;
			}
			const secWebSocketExtensions = req.headers["sec-websocket-extensions"];
			const extensions = {};
			if (this.options.perMessageDeflate && secWebSocketExtensions !== void 0) {
				const perMessageDeflate = new PerMessageDeflate({
					...this.options.perMessageDeflate,
					isServer: true,
					maxPayload: this.options.maxPayload
				});
				try {
					const offers = extension.parse(secWebSocketExtensions);
					if (offers[PerMessageDeflate.extensionName]) {
						perMessageDeflate.accept(offers[PerMessageDeflate.extensionName]);
						extensions[PerMessageDeflate.extensionName] = perMessageDeflate;
					}
				} catch (err) {
					abortHandshakeOrEmitwsClientError(this, req, socket, 400, "Invalid or unacceptable Sec-WebSocket-Extensions header");
					return;
				}
			}
			if (this.options.verifyClient) {
				const info = {
					origin: req.headers[`${version === 8 ? "sec-websocket-origin" : "origin"}`],
					secure: !!(req.socket.authorized || req.socket.encrypted),
					req
				};
				if (this.options.verifyClient.length === 2) {
					this.options.verifyClient(info, (verified, code, message, headers) => {
						if (!verified) return abortHandshake(socket, code || 401, message, headers);
						this.completeUpgrade(extensions, key, protocols, req, socket, head, cb);
					});
					return;
				}
				if (!this.options.verifyClient(info)) return abortHandshake(socket, 401);
			}
			this.completeUpgrade(extensions, key, protocols, req, socket, head, cb);
		}
		completeUpgrade(extensions, key, protocols, req, socket, head, cb) {
			if (!socket.readable || !socket.writable) return socket.destroy();
			if (socket[kWebSocket]) throw new Error("server.handleUpgrade() was called more than once with the same socket, possibly due to a misconfiguration");
			if (this._state > RUNNING) return abortHandshake(socket, 503);
			const headers = [
				"HTTP/1.1 101 Switching Protocols",
				"Upgrade: websocket",
				"Connection: Upgrade",
				`Sec-WebSocket-Accept: ${createHash("sha1").update(key + GUID).digest("base64")}`
			];
			const ws = new this.options.WebSocket(null, void 0, this.options);
			if (protocols.size) {
				const protocol = this.options.handleProtocols ? this.options.handleProtocols(protocols, req) : protocols.values().next().value;
				if (protocol) {
					headers.push(`Sec-WebSocket-Protocol: ${protocol}`);
					ws._protocol = protocol;
				}
			}
			if (extensions[PerMessageDeflate.extensionName]) {
				const params = extensions[PerMessageDeflate.extensionName].params;
				const value = extension.format({ [PerMessageDeflate.extensionName]: [params] });
				headers.push(`Sec-WebSocket-Extensions: ${value}`);
				ws._extensions = extensions;
			}
			this.emit("headers", headers, req);
			socket.write(headers.concat("\r\n").join("\r\n"));
			socket.removeListener("error", socketOnError);
			ws.setSocket(socket, head, {
				allowSynchronousEvents: this.options.allowSynchronousEvents,
				maxBufferedChunks: this.options.maxBufferedChunks,
				maxFragments: this.options.maxFragments,
				maxPayload: this.options.maxPayload,
				skipUTF8Validation: this.options.skipUTF8Validation
			});
			if (this.clients) {
				this.clients.add(ws);
				ws.on("close", () => {
					this.clients.delete(ws);
					if (this._shouldEmitClose && !this.clients.size) process.nextTick(emitClose, this);
				});
			}
			cb(ws, req);
		}
	};
	module.exports = WebSocketServer;
	function addListeners(server, map) {
		for (const event of Object.keys(map)) server.on(event, map[event]);
		return function removeListeners() {
			for (const event of Object.keys(map)) server.removeListener(event, map[event]);
		};
	}
	function emitClose(server) {
		server._state = CLOSED;
		server.emit("close");
	}
	function socketOnError() {
		this.destroy();
	}
	function abortHandshake(socket, code, message, headers) {
		message = message || http.STATUS_CODES[code];
		headers = {
			Connection: "close",
			"Content-Type": "text/html",
			"Content-Length": Buffer.byteLength(message),
			...headers
		};
		socket.once("finish", socket.destroy);
		socket.end(`HTTP/1.1 ${code} ${http.STATUS_CODES[code]}\r\n` + Object.keys(headers).map((h) => `${h}: ${headers[h]}`).join("\r\n") + "\r\n\r\n" + message);
	}
	function abortHandshakeOrEmitwsClientError(server, req, socket, code, message, headers) {
		if (server.listenerCount("wsClientError")) {
			const err = new Error(message);
			Error.captureStackTrace(err, abortHandshakeOrEmitwsClientError);
			server.emit("wsClientError", err, socket, req);
		} else abortHandshake(socket, code, message, headers);
	}
})), import_websocket, import_websocket_server, wrapper_default;
var init_wrapper = __esmMin((() => {
	require_stream();
	require_extension();
	require_permessage_deflate();
	require_receiver();
	require_sender();
	require_subprotocol();
	import_websocket = __toESM(require_websocket(), 1);
	import_websocket_server = __toESM(require_websocket_server(), 1);
	wrapper_default = import_websocket.default;
}));
init_wrapper();
function b64u(data) {
	return Buffer.from(data).toString("base64url");
}
function signJws(header, payload, privateKey) {
	const input = `${b64u(JSON.stringify(header))}.${b64u(JSON.stringify(payload))}`;
	return `${input}.${b64u(sign(null, Buffer.from(input), privateKey))}`;
}
function keyPair() {
	return generateKeyPairSync("ed25519");
}
const HELD_MS = 12e4;
const HELLO_HEADER = "x-nf-mp-hello";
const FLY_SRC_HEADER = "fly-src";
const FLY_SRC_SIGNATURE_HEADER = "fly-src-signature";
var FakeControl = class {
	rooms = new Map();
	seats = new Map();
	hostRequests = [];
	#consumedJtis = new Map();
	#byRoom = new Map();
	#seq = 0;
	withheldOps = new Set();
	#withheld = [];
	ignoredOps = new Set();
	ignoredRequests = [];
	opts;
	constructor(opts) {
		this.opts = opts;
	}
	placeRoom(roomId, opts = {}) {
		const room = {
			roomId,
			roomEpoch: opts.roomEpoch ?? 1,
			machineId: opts.machineId ?? this.opts.machineId,
			capacity: opts.capacity ?? 8,
			closed: false
		};
		this.rooms.set(roomId, room);
		return room;
	}
	reserve(input) {
		for (const seatId of this.#byRoom.get(input.roomId) ?? []) {
			const seat = this.#current(seatId);
			if (seat.pid !== input.pid) continue;
			if (seat.state === "reserved" && this.#lapsed(seat)) this.#end(seat, "expired");
			if (seat.state === "consumed" || seat.state === "held" || seat.state === "reserved") {
				seat.reservation = {
					jti: input.jti,
					exp: input.exp
				};
				return {
					seatId: seat.seatId,
					rejoin: seat.state !== "reserved"
				};
			}
		}
		const seatId = `s_${(++this.#seq).toString(36)}${randomBytes(4).toString("hex")}`;
		this.seats.set(seatId, {
			seatId,
			roomId: input.roomId,
			pid: input.pid,
			state: "reserved",
			connectionId: null,
			heldAt: null,
			reservation: {
				jti: input.jti,
				exp: input.exp
			},
			endedAt: null
		});
		let ids = this.#byRoom.get(input.roomId);
		if (!ids) this.#byRoom.set(input.roomId, ids = new Set());
		ids.add(seatId);
		return {
			seatId,
			rejoin: false
		};
	}
	seat(seatId) {
		const seat = this.#current(seatId);
		const state = seat?.state === "reserved" && this.#lapsed(seat) ? "expired" : seat?.state;
		return seat && {
			state,
			connectionId: seat.connectionId,
			pid: seat.pid
		};
	}
	consumeSeat(a) {
		const room = this.rooms.get(a.roomId);
		const seat = this.#current(a.seatId);
		if (!room || !seat || seat.roomId !== a.roomId) return {
			ok: false,
			code: "UNKNOWN_SEAT"
		};
		if (room.closed) return {
			ok: false,
			code: "ROOM_CLOSED"
		};
		if (room.roomEpoch !== a.roomEpoch || room.machineId !== a.machineId) return {
			ok: false,
			code: "STALE_PLACEMENT"
		};
		if (this.#consumedJtis.has(a.jti)) return {
			ok: false,
			code: "REPLAYED"
		};
		if (seat.state === "released" || seat.state === "expired") return {
			ok: false,
			code: "SEAT_ENDED"
		};
		if (!seat.reservation || seat.reservation.jti !== a.jti) return {
			ok: false,
			code: "UNKNOWN_SEAT"
		};
		if (this.#lapsed(seat)) {
			seat.reservation = null;
			if (seat.state === "reserved") this.#end(seat, "expired");
			return {
				ok: false,
				code: "EXPIRED"
			};
		}
		this.#consumedJtis.set(a.jti, {
			roomId: a.roomId,
			until: seat.reservation.exp * 1e3 + 5e3
		});
		const superseded = seat.state === "consumed" ? seat.connectionId : null;
		seat.state = "consumed";
		seat.connectionId = a.connectionId;
		seat.heldAt = null;
		seat.reservation = null;
		return {
			ok: true,
			seatId: seat.seatId,
			pid: seat.pid,
			superseded
		};
	}
	holdSeat(a) {
		const seat = this.#current(a.seatId);
		if (!seat || seat.roomId !== a.roomId) return {
			ok: false,
			code: "UNKNOWN_SEAT"
		};
		if (seat.state === "released" || seat.state === "expired") return {
			ok: false,
			code: "SEAT_ENDED"
		};
		if (seat.connectionId !== a.connectionId || seat.state !== "consumed") return {
			ok: false,
			code: "NOT_CURRENT"
		};
		seat.state = "held";
		seat.heldAt = this.opts.clock.now();
		return { ok: true };
	}
	releaseSeat(a) {
		const seat = this.#current(a.seatId);
		if (!seat || seat.roomId !== a.roomId) return {
			ok: false,
			code: "UNKNOWN_SEAT"
		};
		if (seat.state === "released" || seat.state === "expired") return {
			ok: false,
			code: "SEAT_ENDED"
		};
		if (seat.connectionId !== a.connectionId) return {
			ok: false,
			code: "NOT_CURRENT"
		};
		this.#end(seat, "released");
		return { ok: true };
	}
	closeRoomRecord(roomId) {
		const room = this.rooms.get(roomId);
		if (room) room.closed = true;
		for (const seatId of this.#byRoom.get(roomId) ?? []) {
			const seat = this.#current(seatId);
			if (seat.state !== "expired" && seat.state !== "released") this.#end(seat, "released");
		}
	}
	forgetRoom(roomId) {
		this.rooms.delete(roomId);
		for (const seatId of this.#byRoom.get(roomId) ?? []) this.seats.delete(seatId);
		this.#byRoom.delete(roomId);
		for (const [jti, held] of this.#consumedJtis) if (held.roomId === roomId) this.#consumedJtis.delete(jti);
	}
	kickSeatRecord(seatId) {
		const seat = this.#current(seatId);
		if (seat && seat.state !== "released" && seat.state !== "expired") this.#end(seat, "released");
	}
	sweep() {
		const now = this.opts.clock.now();
		const keep = this.opts.keepEndedMs ?? 6e5;
		for (const [seatId, seat] of this.seats) {
			this.#current(seatId);
			if (seat.state === "reserved" && this.#lapsed(seat)) this.#end(seat, "expired");
			if (seat.endedAt !== null && now - seat.endedAt >= keep) {
				this.seats.delete(seatId);
				const ids = this.#byRoom.get(seat.roomId);
				ids?.delete(seatId);
				if (ids?.size === 0) this.#byRoom.delete(seat.roomId);
			}
		}
		for (const [jti, held] of this.#consumedJtis) if (now >= held.until) this.#consumedJtis.delete(jti);
	}
	#end(seat, state) {
		seat.state = state;
		seat.endedAt = this.opts.clock.now();
		if (state === "expired") seat.reservation = null;
	}
	#current(seatId) {
		const seat = this.seats.get(seatId);
		if (seat?.state === "held" && seat.heldAt !== null && this.opts.clock.now() >= seat.heldAt + HELD_MS) this.#end(seat, "expired");
		return seat;
	}
	#lapsed(seat) {
		return seat.reservation !== null && this.opts.clock.now() >= seat.reservation.exp * 1e3 + 5e3;
	}
	withhold(...ops) {
		this.withheldOps.clear();
		for (const op of ops) this.withheldOps.add(op);
	}
	ignore(...ops) {
		this.ignoredOps.clear();
		for (const op of ops) this.ignoredOps.add(op);
	}
	flushWithheld() {
		const pending = this.#withheld;
		this.#withheld = [];
		for (const send of pending) send();
	}
	deferAnswer(send) {
		this.#withheld.push(send);
	}
	helloClaims(overrides = {}) {
		const iat = Math.floor(this.opts.clock.now() / 1e3);
		return {
			iss: "nf-mp-control",
			aud: `nf-mp-hello:${this.opts.environment}`,
			iat,
			exp: iat + 30,
			jti: `h${randomBytes(12).toString("hex")}`,
			machineId: this.opts.machineId,
			...overrides
		};
	}
	signHello(claims = this.helloClaims(), key = this.opts.key) {
		return signJws({
			alg: "EdDSA",
			kid: key.kid
		}, claims, key.privateKey);
	}
	assignmentClaims(challenge, overrides = {}) {
		const iat = Math.floor(this.opts.clock.now() / 1e3);
		return {
			iss: "nf-mp-control",
			aud: `nf-mp-host:${this.opts.environment}`,
			iat,
			exp: iat + 30,
			jti: `a${randomBytes(12).toString("hex")}`,
			challenge,
			appId: this.opts.appId,
			machineId: this.opts.machineId,
			gameId: this.opts.gameId,
			gameVersion: this.opts.gameVersion,
			epoch: 1,
			bundleSha256: null,
			...this.opts.labelClaim ? { label: this.opts.label } : {},
			...overrides
		};
	}
	assignmentClaimsWithLabel(challenge, label, overrides = {}) {
		const claims = this.assignmentClaims(challenge, overrides);
		if (label === null) delete claims.label;
		else claims.label = label;
		return claims;
	}
	signAssignment(claims, key = this.opts.key) {
		return signJws({
			alg: "EdDSA",
			kid: key.kid
		}, claims, key.privateKey);
	}
	flySrcValue(fields = {}) {
		const f = this.opts.flySrc;
		if (!f) throw new Error("FakeControl: no flySrc configured");
		const all = {
			instance: f.instance,
			app: f.app,
			org: f.org,
			ts: Math.floor(this.opts.clock.now() / 1e3),
			...fields
		};
		return Object.entries(all).filter(([, v]) => v !== null).map(([k, v]) => `${k}=${v}`).join(";");
	}
	signFlySrc(value, key = this.opts.flySrc.privateKey) {
		return sign(null, Buffer.from(value, "utf8"), key).toString("base64");
	}
	flySrcHeaders(value = this.opts.flySrc ? this.flySrcValue() : void 0) {
		if (value === void 0) return {};
		return {
			[FLY_SRC_HEADER]: value,
			[FLY_SRC_SIGNATURE_HEADER]: this.signFlySrc(value)
		};
	}
	async connect(port, opts = {}) {
		const hello = opts.hello === void 0 ? this.signHello() : opts.hello;
		const flySrc = opts.flySrc === void 0 ? this.flySrcHeaders() : opts.flySrc ?? {};
		const ws = new wrapper_default(`ws://${opts.address ?? "127.0.0.1"}:${port}${opts.path ?? "/_nf/mgmt"}`, opts.protocol ?? "nf-mp-mgmt-v1", { headers: {
			...hello === null ? {} : { [HELLO_HEADER]: hello },
			...flySrc
		} });
		const session = new ManagementSession(this, ws);
		await session.ready;
		return session;
	}
};
var ManagementSession = class {
	challengeMessage;
	messages = [];
	ready;
	closed;
	isClosed = false;
	#waiters = [];
	#seq = 0;
	control;
	ws;
	constructor(control, ws) {
		this.control = control;
		this.ws = ws;
		this.closed = new Promise((resolve) => {
			ws.on("close", (code, reason) => {
				this.isClosed = true;
				resolve({
					code,
					reason: reason.toString()
				});
			});
		});
		this.ready = new Promise((resolve, reject) => {
			ws.once("error", reject);
			ws.once("unexpected-response", (_req, res) => reject(new Error(`management upgrade refused: HTTP ${res.statusCode}`)));
			ws.on("message", (data, isBinary) => {
				if (isBinary) return;
				const msg = JSON.parse(data.toString());
				this.messages.push(msg);
				const keep = this.control.opts.keepMessages;
				if (keep !== void 0 && this.messages.length > keep) this.messages.splice(0, this.messages.length - keep);
				if (msg.type === "challenge" && !this.challengeMessage) {
					this.challengeMessage = msg;
					resolve();
				}
				if (msg.type === "req") this.#answer(msg);
				for (const w of [...this.#waiters]) if (w.pred(msg)) {
					this.#waiters.splice(this.#waiters.indexOf(w), 1);
					w.resolve(msg);
				}
			});
		});
	}
	get challenge() {
		return this.challengeMessage.challenge;
	}
	next(pred, timeoutMs = 5e3) {
		const seen = this.messages.find(pred);
		if (seen) return Promise.resolve(seen);
		return new Promise((resolve, reject) => {
			const timer = setTimeout(() => reject(new Error("no such management message within the deadline")), timeoutMs);
			this.#waiters.push({
				pred,
				resolve: (m) => (clearTimeout(timer), resolve(m))
			});
		});
	}
	async assign(token, opts = {}) {
		const label = opts.label === void 0 ? this.control.opts.label : opts.label;
		this.ws.send(JSON.stringify({
			type: "assign",
			token: token ?? this.control.signAssignment(this.control.assignmentClaims(this.challenge)),
			...label === null ? {} : { label },
			...opts.extra
		}));
		return Promise.race([this.next((m) => m.type === "assigned").then((assigned) => ({ assigned })), this.closed.then((closed) => ({ closed }))]);
	}
	async request(op, args = {}) {
		const id = `c${++this.#seq}`;
		this.ws.send(JSON.stringify({
			type: "req",
			id,
			op,
			args
		}));
		return (await Promise.race([this.next((m) => m.type === "res" && m.id === id), this.closed.then((c) => {
			throw new Error(`management closed ${c.code} ${c.reason} before answering ${op}`);
		})])).result;
	}
	renewLease(overrides = {}, args = {}) {
		return this.request("lease", {
			token: this.control.signAssignment(this.control.assignmentClaims(this.challenge, overrides)),
			...args
		});
	}
	openRoom(roomId) {
		const room = this.control.rooms.get(roomId);
		if (!room) throw new Error(`placeRoom(${roomId}) first`);
		return this.request("room.open", {
			roomId,
			roomEpoch: room.roomEpoch,
			capacity: room.capacity
		});
	}
	closeRoom(roomId, reason = "room-closed") {
		this.control.closeRoomRecord(roomId);
		return this.request("room.close", {
			roomId,
			reason
		});
	}
	kickSeat(roomId, seatId) {
		this.control.kickSeatRecord(seatId);
		return this.request("seat.kick", {
			roomId,
			seatId
		});
	}
	status() {
		return this.request("status");
	}
	close() {
		if (!this.isClosed) this.ws.close(1e3);
	}
	#answer(msg) {
		const args = msg.args ?? {};
		if (this.control.ignoredOps.has(String(msg.op))) {
			this.control.ignoredRequests.push({
				op: String(msg.op),
				args,
				at: this.control.opts.clock.now()
			});
			return;
		}
		let result;
		if (msg.op === "seat.consume") result = this.control.consumeSeat(args);
		else if (msg.op === "seat.hold") result = this.control.holdSeat(args);
		else if (msg.op === "seat.release") result = this.control.releaseSeat(args);
		else result = {
			ok: false,
			code: "unknown_op"
		};
		this.control.hostRequests.push({
			op: String(msg.op),
			args,
			result
		});
		const send = () => {
			if (this.ws.readyState === wrapper_default.OPEN) this.ws.send(JSON.stringify({
				type: "res",
				id: msg.id,
				result
			}));
		};
		if (this.control.withheldOps.has(String(msg.op))) this.control.deferAnswer(send);
		else send();
	}
};
function writeLeaseFile(path, lease) {
	const tmp = join(dirname(path), `.${basename(path)}.${randomBytes(6).toString("hex")}.tmp`);
	try {
		writeFileSync(tmp, `${JSON.stringify(lease)}\n`, {
			flag: "wx",
			mode: 420
		});
		renameSync(tmp, path);
	} catch (e) {
		rmSync(tmp, { force: true });
		throw e;
	}
}
var DEFAULT_LEASE_FILE;
var init_lease_file = __esmMin((() => {
	DEFAULT_LEASE_FILE = "/run/nf-mp/lease.json";
})), HOST_PORT, MANAGEMENT_SERVICE_PORT, PROXY_HARD_LIMIT, check, HOST_MACHINE_CONFIG;
var init_machine_config = __esmMin((() => {
	HOST_PORT = 8080;
	MANAGEMENT_SERVICE_PORT = 9090;
	PROXY_HARD_LIMIT = 160;
	check = (path) => ({
		type: "http",
		port: HOST_PORT,
		method: "GET",
		path,
		interval: "5s",
		timeout: "2s",
		grace_period: "30s"
	});
	HOST_MACHINE_CONFIG = {
		restart: { policy: "no" },
		services: [{
			protocol: "tcp",
			internal_port: HOST_PORT,
			autostop: "off",
			autostart: true,
			ports: [{
				port: 443,
				handlers: ["tls", "http"]
			}],
			concurrency: {
				type: "connections",
				soft_limit: 128,
				hard_limit: PROXY_HARD_LIMIT
			}
		}, {
			protocol: "tcp",
			internal_port: MANAGEMENT_SERVICE_PORT,
			autostop: "off",
			autostart: true,
			ports: [{
				port: MANAGEMENT_SERVICE_PORT,
				handlers: ["http"]
			}]
		}],
		checks: {
			livez: check("/livez"),
			readyz: check("/readyz")
		}
	};
}));
var host_exports = __exportAll({
	DEFAULT_BYTES_PER_LEASE_HOUR: () => DEFAULT_BYTES_PER_LEASE_HOUR,
	DEFAULT_LEASE_FILE: () => DEFAULT_LEASE_FILE,
	DEFAULT_MIN_BYTES_PER_LEASE: () => DEFAULT_MIN_BYTES_PER_LEASE,
	HELLO_HEADER: () => HELLO_HEADER$1,
	HOST_MACHINE_CONFIG: () => HOST_MACHINE_CONFIG,
	HOST_PORT: () => HOST_PORT,
	ListenError: () => ListenError,
	MANAGEMENT_PATH: () => MANAGEMENT_PATH,
	MANAGEMENT_PORT: () => MANAGEMENT_PORT,
	MANAGEMENT_SUBPROTOCOL: () => MANAGEMENT_SUBPROTOCOL,
	createHost: () => createHost,
	isPlatformOrigin: () => isPlatformOrigin
});
function isPlatformOrigin(entry) {
	const m = typeof entry === "string" ? ORIGIN_RE.exec(entry) : null;
	if (!m) return false;
	if (m[2] === void 0) return true;
	if (m[2].startsWith("0")) return false;
	const port = Number(m[2]);
	return port >= 1 && port <= 65535 && port !== (m[1] === "https" ? 443 : 80);
}
function bump(map, key) {
	map.set(key, (map.get(key) ?? 0) + 1);
}
function isObject(v) {
	return typeof v === "object" && v !== null && !Array.isArray(v);
}
function refill(bucket, now, rate, cap) {
	bucket.tokens = Math.min(cap, bucket.tokens + (now - bucket.at) * rate / 1e3);
	bucket.at = now;
}
function callerToken(args) {
	if (!Object.hasOwn(args, "callerToken")) return void 0;
	return typeof args.callerToken === "string" && CALLER_TOKEN_RE.test(args.callerToken) ? args.callerToken : false;
}
function maxRate(args) {
	if (!Object.hasOwn(args, "maxBytesPerSecond")) return void 0;
	return isInt(args.maxBytesPerSecond, 1, Number.MAX_SAFE_INTEGER) ? args.maxBytesPerSecond : false;
}
function allowance(args) {
	if (!Object.hasOwn(args, "bytesAllowed")) return void 0;
	return isInt(args.bytesAllowed, 0, Number.MAX_SAFE_INTEGER) ? args.bytesAllowed : false;
}
function hostname(host) {
	const h = (host ?? "").trim().toLowerCase();
	if (h.startsWith("[")) return h.slice(0, h.indexOf("]") + 1);
	const colon = h.indexOf(":");
	return colon === -1 ? h : h.slice(0, colon);
}
function decodeSegment(segment) {
	try {
		const s = decodeURIComponent(segment);
		return ID_RE.test(s) ? s : null;
	} catch {
		return null;
	}
}
function parseHead(bytes, socket) {
	const lines = bytes.toString("latin1").split("\r\n");
	const request = REQUEST_LINE_RE.exec(lines[0]);
	if (!request) return null;
	const headers = Object.create(null);
	const repeated = new Set();
	for (const line of lines.slice(1)) {
		const field = HEADER_LINE_RE.exec(line);
		if (!field) return null;
		const name = field[1].toLowerCase();
		if (name in headers) {
			if (name === "host" || name === "content-length") return null;
			repeated.add(name);
			headers[name] += `, ${field[2]}`;
		} else headers[name] = field[2];
	}
	return {
		method: request[1],
		url: request[2],
		httpVersion: request[3],
		headers,
		repeated,
		socket
	};
}
function refuseUpgrade(socket, status, body) {
	if (!socket.writable) return void socket.destroy();
	socket.resume();
	socket.once("finish", () => socket.destroy());
	socket.end(`HTTP/1.1 ${status} ${STATUS_TEXT[status] ?? "Error"}\r\nConnection: close\r\nCache-Control: no-store\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`);
}
function createHost(options) {
	const core = new HostCore(options);
	return {
		start: () => core.start(),
		stop: () => core.stop(),
		callerToken: () => core.callerToken()
	};
}
var MANAGEMENT_PATH, MANAGEMENT_PORT, MANAGEMENT_SUBPROTOCOL, IDLE_EXIT_MS$1, PING_NONCE_BYTES, TICK_MS, CONTROL_REPLY_MS, CLOSE_DEADLINE_MS, REFUSED_DEADLINE_MS, MAX_ADMITTING, ASSIGN_DEADLINE_MS, MAX_UNASSIGNED_ANSWERS, MAX_SPARE_MANAGEMENT, MAX_MANAGEMENT_CONNECTIONS, MAX_MANAGEMENT_HEADS_PER_SOURCE, FLY_SRC_SKEW_S, CALLER_TOKEN_RE, DEFAULT_EGRESS_BYTES_PER_SECOND, SPECTATOR_SHARE_BYTES, SPECTATOR_RESERVE_DIVISOR, MAX_SEAT_METERS, SEAT_METER_KEEP_MS, INBOUND_FRAMES_PER_SECOND, INBOUND_FRAME_BURST, INBOUND_BYTES_PER_SECOND, INBOUND_BYTE_BURST, MANAGEMENT_MAX_PAYLOAD, MANAGEMENT_MAX_BUFFERED, SEAT_CALL_LIFETIME_MS, SEAT_CALL_BACKOFF_MS, SEAT_FLUSH_BUFFERED, HEADERS_DEADLINE_MS, MAX_CONNECTIONS, MAX_HEADER_BYTES, MAX_HEAD_READS, ORIGIN_RE, REQUEST_LINE_RE, HEADER_LINE_RE, DEFAULT_BYTES_PER_LEASE_HOUR, DEFAULT_MIN_BYTES_PER_LEASE, CLOSE_RESERVE_BYTES, HOUR_MS, LABEL_PATH_RE$1, LAUNCH_PATH_RE, LABEL_RE, ID_RE, REASON_RE, CONTROL_CODE_RE, ROOM_PHASES, ListenError, realClock$1, stderrLog, byteLength, frameBytes, isInt, FrameScanner, Player, HostCore, STATUS_TEXT;
var init_host = __esmMin((() => {
	init_wrapper();
	init_protocol();
	init_lease_file();
	init_machine_config();
	MANAGEMENT_PATH = "/_nf/mgmt";
	MANAGEMENT_PORT = 9090;
	MANAGEMENT_SUBPROTOCOL = "nf-mp-mgmt-v1";
	IDLE_EXIT_MS$1 = 6e4;
	PING_NONCE_BYTES = 8;
	TICK_MS = 1e3;
	CONTROL_REPLY_MS = 5e3;
	CLOSE_DEADLINE_MS = 2e3;
	REFUSED_DEADLINE_MS = 200;
	MAX_ADMITTING = 32;
	ASSIGN_DEADLINE_MS = 3e3;
	MAX_UNASSIGNED_ANSWERS = 4;
	MAX_SPARE_MANAGEMENT = 16;
	MAX_MANAGEMENT_CONNECTIONS = 64;
	MAX_MANAGEMENT_HEADS_PER_SOURCE = 8;
	FLY_SRC_SKEW_S = 30;
	CALLER_TOKEN_RE = /^[\x21-\x7e]{1,4096}$/;
	DEFAULT_EGRESS_BYTES_PER_SECOND = 5e6;
	SPECTATOR_SHARE_BYTES = 4096;
	SPECTATOR_RESERVE_DIVISOR = 10;
	MAX_SEAT_METERS = 4096;
	SEAT_METER_KEEP_MS = 12e4;
	INBOUND_FRAMES_PER_SECOND = 200;
	INBOUND_FRAME_BURST = 400;
	INBOUND_BYTES_PER_SECOND = 1048576;
	INBOUND_BYTE_BURST = 2097152;
	MANAGEMENT_MAX_PAYLOAD = 65536;
	MANAGEMENT_MAX_BUFFERED = 262144;
	SEAT_CALL_LIFETIME_MS = 12e4;
	SEAT_CALL_BACKOFF_MS = [
		5e3,
		1e4,
		2e4,
		4e4
	];
	SEAT_FLUSH_BUFFERED = 65536;
	HEADERS_DEADLINE_MS = 5e3;
	MAX_CONNECTIONS = 256;
	MAX_HEADER_BYTES = 8192;
	MAX_HEAD_READS = 64;
	ORIGIN_RE = /^(https?):\/\/[a-z0-9.-]+(?::([0-9]{1,5}))?$/;
	REQUEST_LINE_RE = /^([A-Z]{1,16}) (\S{1,8000}) (HTTP\/1\.[01])$/;
	HEADER_LINE_RE = /^([!#$%&'*+.^_`|~0-9A-Za-z-]+):[ \t]*(.*?)[ \t]*$/;
	DEFAULT_BYTES_PER_LEASE_HOUR = 2 * 1024 ** 3;
	DEFAULT_MIN_BYTES_PER_LEASE = 64 * 1024 ** 2;
	CLOSE_RESERVE_BYTES = 16;
	HOUR_MS = 36e5;
	LABEL_PATH_RE$1 = /^\/g\/([^/]+)\/r\/([^/]+)$/;
	LAUNCH_PATH_RE = /^\/r\/([^/]+)$/;
	LABEL_RE = /^[a-z2-7]{12}$/;
	ID_RE = /^[A-Za-z0-9_:-]{1,64}$/;
	REASON_RE = /^[A-Za-z0-9_.:-]{1,64}$/;
	CONTROL_CODE_RE = /^[A-Za-z_]{1,40}$/;
	ROOM_PHASES = [
		"waiting",
		"match",
		"over"
	];
	ListenError = class extends Error {
		listener;
		code;
		constructor(listener, code) {
			super(`could not listen (${listener}): ${code}`);
			this.listener = listener;
			this.code = code;
		}
	};
	realClock$1 = {
		now: () => Date.now(),
		setTimeout: (fn, ms) => setTimeout(fn, ms),
		clearTimeout: (handle) => clearTimeout(handle)
	};
	stderrLog = (entry) => process.stderr.write(`${JSON.stringify({
		ts: new Date().toISOString(),
		...entry
	})}\n`);
	byteLength = (data) => typeof data === "string" ? Buffer.byteLength(data) : data.byteLength;
	frameBytes = (payload) => payload + (payload < 126 ? 2 : payload < 65536 ? 4 : 10);
	isInt = (v, min, max) => Number.isSafeInteger(v) && v >= min && v <= max;
	FrameScanner = class {
		#head = Buffer.alloc(14);
		#have = 0;
		#need = 2;
		#skip = 0;
		feed(chunk) {
			let frames = 0;
			let i = 0;
			while (i < chunk.length) {
				if (this.#skip > 0) {
					const n = Math.min(this.#skip, chunk.length - i);
					this.#skip -= n;
					i += n;
					continue;
				}
				this.#head[this.#have++] = chunk[i++];
				const b1 = this.#head[1];
				if (this.#have === 2) this.#need = 2 + ((b1 & 127) === 126 ? 2 : (b1 & 127) === 127 ? 8 : 0) + (b1 & 128 ? 4 : 0);
				if (this.#have < 2 || this.#have < this.#need) continue;
				const len7 = b1 & 127;
				this.#skip = len7 === 126 ? this.#head.readUInt16BE(2) : len7 === 127 ? Number(this.#head.readBigUInt64BE(2)) : len7;
				this.#have = 0;
				this.#need = 2;
				frames++;
			}
			return frames;
		}
	};
	Player = class {
		connectionId = `c_${randomBytes(12).toString("hex")}`;
		roomId;
		seatId;
		pid;
		claims;
		ws;
		state = "admitting";
		pingTimer = null;
		pongTimer = null;
		pingAt = null;
		pingNonce = null;
		rttMs = null;
		socket;
		inFrames = {
			tokens: INBOUND_FRAME_BURST,
			at: 0
		};
		inBytes = {
			tokens: INBOUND_BYTE_BURST,
			at: 0
		};
		scanner = new FrameScanner();
		spectator;
		egressTokens = 0;
		egressDebt = 0;
		everLive = false;
		#host;
		constructor(host, ws, socket, claims) {
			this.#host = host;
			this.ws = ws;
			this.socket = socket;
			this.roomId = claims.roomId;
			this.seatId = claims.seatId;
			this.pid = claims.playerId;
			this.claims = Object.freeze({ ...claims });
			this.spectator = claims.role === "spectator";
		}
		get open() {
			return this.state === "live" && this.ws.readyState === wrapper_default.OPEN;
		}
		get queuedBytes() {
			return this.ws.bufferedAmount;
		}
		send(data, cause) {
			const bytes = byteLength(data);
			if (bytes > LIMITS.roomFrameCapBytes) throw new RangeError(`message of ${bytes} bytes is over the ${LIMITS.roomFrameCapBytes}-byte frame cap`);
			if (!this.open) return;
			if (!this.#host.fits(this, frameBytes(bytes))) return;
			this.#host.meterCause(this, cause, () => this.ws.send(data, { binary: typeof data !== "string" }));
			this.#host.meterOut(this, bytes);
		}
		get guaranteedBytesPerSecond() {
			return this.#host.guaranteeOf(this);
		}
		kick(reason) {
			this.#host.endByRoom(this, 4003, reason, "kicked");
		}
		egress(bytes, opts) {
			return this.#host.spend(this, bytes, opts?.as ?? "data");
		}
		end(reason) {
			this.#host.endByRoom(this, 4e3, reason, "match_over");
		}
	};
	HostCore = class {
		#o;
		#clock;
		#server = createServer$1((socket) => this.#connection(socket, "player"));
		#managementServer = createServer$1((socket) => this.#connection(socket, "management"));
		#connections = new Set();
		#managementHeads = new Map();
		#callerToken = null;
		#players = new import_websocket_server.default({
			noServer: true,
			clientTracking: false,
			perMessageDeflate: false,
			autoPong: false,
			maxPayload: LIMITS.roomFrameCapBytes,
			handleProtocols: (_offered, req) => this.#selected.get(req) ?? false
		});
		#management = new import_websocket_server.default({
			noServer: true,
			clientTracking: false,
			perMessageDeflate: false,
			autoPong: false,
			maxPayload: MANAGEMENT_MAX_PAYLOAD,
			handleProtocols: () => MANAGEMENT_SUBPROTOCOL
		});
		#selected = new WeakMap();
		#httpDeadlines = new Map();
		#timers = new Set();
		#rooms = new Map();
		#sockets = new Set();
		#managementSockets = new Set();
		#managements = new Set();
		#helloJtis = new Map();
		#seatQueue = [];
		#seatCalls = new Map();
		#seatGivenUp = 0;
		#seatSeq = 0;
		#hostSeq = 0;
		#current = null;
		#assignment = null;
		#admitting = 0;
		#live = 0;
		#livePlayers = 0;
		#liveSpectators = 0;
		#pool = 0;
		#egressAt = 0;
		#grantedRate = null;
		#seatMeters = new Map();
		#socketMeters = new WeakMap();
		#heldCount = 0;
		#idleTimer = null;
		#ticks = 0;
		#tickAt = 0;
		#started = false;
		#exited = false;
		#closing = null;
		#lapseTimer = null;
		#wireOut = 0;
		#wireInClosed = 0;
		#wireSockets = new Set();
		#bytesAllowed = null;
		#bytesCeiling = 0;
		#budgetStopped = null;
		#firstLease = null;
		#bootId = randomBytes(16).toString("base64url");
		#meter = {
			admitted: 0,
			refused: new Map(),
			closes: new Map(),
			bytesIn: 0,
			bytesOut: 0,
			messagesIn: 0,
			messagesOut: 0
		};
		constructor(options) {
			for (const key of ["appId", "machineId"]) if (typeof options[key] !== "string" || !ID_RE.test(options[key])) throw new TypeError(`createHost: bad ${key}`);
			if (typeof options.room !== "function") throw new TypeError("createHost: room is required");
			const listenOk = (l) => isObject(l) && typeof l.host === "string" && l.host !== "" && isInt(l.port, 0, 65535);
			if (!listenOk(options.listen)) throw new TypeError("createHost: bad listen");
			if (!listenOk(options.managementListen)) throw new TypeError("createHost: managementListen is required (X51)");
			const fly = options.flySrc;
			const isPublicEd25519 = (k) => isObject(k) && k.type === "public" && k.asymmetricKeyType === "ed25519";
			if (!isObject(fly) || !Array.isArray(fly.keys) || fly.keys.length === 0 || !fly.keys.every(isPublicEd25519) || typeof fly.app !== "string" || fly.app === "") throw new TypeError("createHost: flySrc needs Fly's Ed25519 public keys and the caller app (X51)");
			if (options.egressBytesPerSecond !== void 0 && !isInt(options.egressBytesPerSecond, 1, Number.MAX_SAFE_INTEGER)) throw new TypeError("createHost: egressBytesPerSecond must be a positive integer");
			for (const key of ["defaultBytesPerLeaseHour", "defaultMinBytesPerLease"]) if (options[key] !== void 0 && !isInt(options[key], 0, Number.MAX_SAFE_INTEGER)) throw new TypeError(`createHost: bad ${key}`);
			const origins = options.platformOrigins;
			if (origins !== void 0 && (!Array.isArray(origins) || !origins.every(isPlatformOrigin))) throw new TypeError("createHost: platformOrigins must be a list of origins like https://host[:port]");
			this.#o = {
				...options,
				previewNamespace: options.previewNamespace ?? null,
				roomsDomain: options.roomsDomain ? options.roomsDomain.toLowerCase() : null,
				platformOrigins: options.platformOrigins === void 0 ? null : new Set(options.platformOrigins),
				ticketIssuer: options.ticketIssuer ?? "nimblefox-web",
				leaseFile: options.leaseFile ?? "/run/nf-mp/lease.json",
				clock: options.clock ?? realClock$1,
				log: options.log ?? stderrLog,
				exit: options.exit ?? ((code) => process.exit(code)),
				defaultBytesPerLeaseHour: options.defaultBytesPerLeaseHour ?? DEFAULT_BYTES_PER_LEASE_HOUR,
				defaultMinBytesPerLease: options.defaultMinBytesPerLease ?? DEFAULT_MIN_BYTES_PER_LEASE,
				egressBytesPerSecond: options.egressBytesPerSecond ?? null
			};
			this.#clock = this.#o.clock;
			this.#egressAt = this.#clock.now();
			this.#pool = this.#playersPool();
			this.#server.maxConnections = MAX_CONNECTIONS;
			this.#managementServer.maxConnections = MAX_MANAGEMENT_CONNECTIONS;
		}
		callerToken() {
			return this.#callerToken;
		}
		async start() {
			if (this.#started) throw new Error("host already started");
			this.#started = true;
			const listen = (server, at, listener) => new Promise((resolve, reject) => {
				const failed = (e) => reject(new ListenError(listener, e.code ?? "error"));
				server.once("error", failed);
				server.listen({
					host: at.host,
					port: at.port
				}, () => {
					server.off("error", failed);
					const address = server.address();
					resolve(typeof address === "object" && address ? address.port : at.port);
				});
			});
			const port = await listen(this.#server, this.#o.listen, "player");
			let managementPort;
			try {
				managementPort = await listen(this.#managementServer, this.#o.managementListen, "management");
			} catch (e) {
				await new Promise((done) => this.#server.close(() => done()));
				throw e;
			}
			this.#tickAt = this.#clock.now();
			this.#later(() => this.#tick(), TICK_MS);
			this.#updateIdle();
			this.#log({
				event: "host.started",
				port,
				managementPort,
				appId: this.#o.appId,
				machineId: this.#o.machineId
			});
			return {
				port,
				managementPort
			};
		}
		stop() {
			if (this.#exited) return this.#closing ?? Promise.resolve();
			return this.#shutdown();
		}
		#shutdown() {
			if (this.#closing) return this.#closing;
			for (const t of this.#timers) this.#clock.clearTimeout(t);
			this.#timers.clear();
			this.#idleTimer = null;
			for (const m of this.#managements) this.#endManagement(m);
			for (const ws of this.#sockets) ws.terminate();
			const close = (server) => new Promise((resolve) => server.listening ? server.close(() => resolve()) : resolve());
			this.#closing = Promise.all([close(this.#server), close(this.#managementServer)]).then(() => {});
			for (const socket of this.#connections) socket.destroy();
			return this.#closing;
		}
		#tick() {
			this.#ticks++;
			this.#sweepSeatMeters();
			this.#tickAt = this.#clock.now();
			this.#later(() => this.#tick(), TICK_MS);
		}
		#updateIdle() {
			if (this.#exited || !this.#started) return;
			const idle = this.#live === 0 && this.#admitting === 0 && this.#heldCount === 0;
			if (idle && this.#idleTimer === null) this.#idleTimer = this.#later(() => this.#idleExit(), IDLE_EXIT_MS$1);
			else if (!idle && this.#idleTimer !== null) {
				this.#cancel(this.#idleTimer);
				this.#idleTimer = null;
			}
		}
		#idleExit() {
			this.#idleTimer = null;
			this.#exited = true;
			this.#log({ event: "host.idle_exit" });
			this.#shutdown().then(() => this.#o.exit(0));
		}
		#later(fn, ms) {
			const handle = this.#clock.setTimeout(() => {
				this.#timers.delete(handle);
				fn();
			}, ms);
			this.#timers.add(handle);
			return handle;
		}
		#cancel(handle) {
			if (handle === null || handle === void 0) return;
			this.#clock.clearTimeout(handle);
			this.#timers.delete(handle);
		}
		#log(entry) {
			try {
				this.#o.log(entry);
			} catch {}
		}
		#safe(what, roomId, fn) {
			try {
				fn();
			} catch (e) {
				this.#log({
					event: "room.error",
					roomId,
					in: what,
					error: e instanceof Error ? `${e.name}: ${e.message}` : String(e)
				});
			}
			const room = this.#rooms.get(roomId);
			if (room) this.#reportHost(room);
		}
		#reportHost(room) {
			const hostPid = this.#roomHost(room);
			if (hostPid === void 0 || hostPid === room.reportedHost) return;
			room.reportedHost = hostPid;
			room.hostSeq = ++this.#hostSeq;
			this.#controlCall("room.host", {
				roomId: room.info.roomId,
				roomEpoch: room.info.roomEpoch,
				hostPid,
				hostSeq: room.hostSeq
			});
		}
		#leaseLive() {
			return this.#assignment !== null && this.#clock.now() < this.#assignment.leaseExpiresAt;
		}
		#ready() {
			return this.#leaseLive() && Object.keys(this.#o.ticketKeys).length > 0 && Object.keys(this.#o.controlKeys).length > 0;
		}
		#httpDeadline(socket, ms) {
			this.#cancel(this.#httpDeadlines.get(socket));
			this.#httpDeadlines.delete(socket);
			if (ms !== null && !socket.destroyed) this.#httpDeadlines.set(socket, this.#later(() => socket.destroy(), ms));
		}
		#connection(socket, listener) {
			let source = null;
			if (listener === "management") {
				const address = socket.remoteAddress ?? "";
				const waiting = this.#managementHeads.get(address) ?? 0;
				if (waiting >= MAX_MANAGEMENT_HEADS_PER_SOURCE) return void socket.destroy();
				this.#managementHeads.set(address, waiting + 1);
				source = address;
			}
			const headDone = () => {
				if (source === null) return;
				const left = (this.#managementHeads.get(source) ?? 1) - 1;
				if (left <= 0) this.#managementHeads.delete(source);
				else this.#managementHeads.set(source, left);
				source = null;
			};
			this.#connections.add(socket);
			socket.on("error", () => {});
			socket.once("close", () => {
				headDone();
				this.#connections.delete(socket);
				this.#httpDeadline(socket, null);
			});
			this.#httpDeadline(socket, HEADERS_DEADLINE_MS);
			let buffered = Buffer.alloc(0);
			let reads = 0;
			const onData = (chunk) => {
				buffered = buffered.length === 0 ? chunk : Buffer.concat([buffered, chunk]);
				reads++;
				const end = buffered.indexOf("\r\n\r\n");
				if (end === -1 && buffered.length <= MAX_HEADER_BYTES && reads < MAX_HEAD_READS) return;
				socket.off("data", onData);
				socket.pause();
				this.#httpDeadline(socket, null);
				headDone();
				if (end === -1 && reads >= MAX_HEAD_READS && buffered.length <= MAX_HEADER_BYTES) return this.#respond(socket, 400, "GET");
				if (end === -1 || end + 4 > MAX_HEADER_BYTES) return this.#respond(socket, 431, "GET");
				const head = parseHead(buffered.subarray(0, end), socket);
				if (!head) return this.#respond(socket, 400, "GET");
				this.#httpRequest(head, buffered.subarray(end + 4), listener);
			};
			socket.on("data", onData);
		}
		#httpRequest(head, rest, listener) {
			const h = head.headers;
			const hasBody = h["transfer-encoding"] !== void 0 || h["content-length"] !== void 0 && h["content-length"] !== "0";
			const upgrade = head.method === "GET" && /(^|,)\s*websocket\s*(,|$)/i.test(h.upgrade ?? "") && /(^|,)\s*upgrade\s*(,|$)/i.test(h.connection ?? "");
			const path = head.url.split("?")[0];
			if (listener === "management") {
				if (!upgrade || path !== "/_nf/mgmt") return this.#respond(head.socket, 404, head.method);
				if (head.httpVersion !== "HTTP/1.1" || !h.host || hasBody) return refuseUpgrade(head.socket, 400, "");
				return this.#upgradeManagement(head, head.socket, rest, head.url, h["sec-websocket-protocol"] ?? "");
			}
			if (path === "/_nf/mgmt") return this.#respond(head.socket, 404, head.method);
			if (!upgrade) {
				let status = 404;
				if (head.method !== "GET" && head.method !== "HEAD") status = 405;
				else if (hasBody || head.httpVersion === "HTTP/1.1" && !h.host) status = 400;
				else if (path === "/livez") status = 200;
				else if (path === "/readyz") status = this.#ready() ? 200 : 503;
				return this.#respond(head.socket, status, head.method);
			}
			if (head.httpVersion !== "HTTP/1.1" || !h.host || hasBody) return refuseUpgrade(head.socket, 400, "");
			this.#upgrade(head, head.socket, rest);
		}
		#respond(socket, status, method) {
			const body = status === 200 ? "ok\n" : status === 503 ? "not ready\n" : "";
			socket.on("data", () => {});
			socket.resume();
			socket.once("finish", () => socket.destroy());
			socket.end(`HTTP/1.1 ${status} ${STATUS_TEXT[status] ?? "Error"}\r\nContent-Type: text/plain; charset=utf-8\r\nCache-Control: no-store\r\nConnection: close\r\nContent-Length: ${Buffer.byteLength(body)}\r\n\r\n${method === "HEAD" ? "" : body}`);
		}
		#upgrade(req, socket, head) {
			const url = req.url ?? "";
			const path = url.split("?")[0];
			const header = req.headers["sec-websocket-protocol"] ?? "";
			const labelRoute = LABEL_PATH_RE$1.exec(path);
			const launchRoute = labelRoute ? null : LAUNCH_PATH_RE.exec(path);
			const roomId = labelRoute ? decodeSegment(labelRoute[2]) : launchRoute ? decodeSegment(launchRoute[1]) : null;
			if (!roomId) return refuseUpgrade(socket, this.#exited ? 503 : 404, "");
			this.#meterWire(socket);
			if (this.#exited) return refuseUpgrade(socket, 503, "");
			const parsed = parseUpgrade({
				url,
				protocols: header
			}, { supported: [1] });
			if (!parsed.ok) return this.#refusePlayer(socket, parsed.code);
			if (parsed.ticket === "nf-mp-mgmt-v1") return this.#refusePlayer(socket, "BAD_REQUEST");
			const label = this.#assignment?.label;
			if (label !== void 0) {
				if (!(labelRoute ? labelRoute[1] === label : this.#o.roomsDomain !== null && hostname(req.headers.host) === `g-${label}.${this.#o.roomsDomain}`)) return this.#refusePlayer(socket, "wrong_game");
			}
			if (this.#admitting >= MAX_ADMITTING || this.#live + this.#admitting >= 128) return this.#refusePlayer(socket, "BUSY", 503);
			this.#selected.set(req, parsed.subprotocol);
			this.#players.handleUpgrade(req, socket, head, (ws) => {
				this.#track(ws);
				this.#admit(ws, socket, parsed.ticket, parsed.protocol, roomId, req.headers.origin);
			});
		}
		#refusePlayer(socket, code, status = 400) {
			bump(this.#meter.refused, code);
			this.#log({
				event: "player.refused",
				reason: code,
				stage: "upgrade"
			});
			refuseUpgrade(socket, status, code);
		}
		#meterWire(socket) {
			const counted = socket;
			const write = counted.write.bind(socket);
			const end = counted.end.bind(socket);
			const meter = {
				bytes: 0,
				seat: null,
				cause: void 0
			};
			this.#socketMeters.set(socket, meter);
			const count = (chunk, encoding) => {
				if (socket.destroyed || socket.writableEnded) return;
				let bytes = 0;
				if (typeof chunk === "string") bytes = Buffer.byteLength(chunk, typeof encoding === "string" ? encoding : "utf8");
				else if (chunk instanceof Uint8Array) bytes = chunk.byteLength;
				this.#wireOut += bytes;
				meter.bytes += bytes;
				const seat = meter.cause !== void 0 ? meter.cause : meter.seat;
				if (seat) seat.bytes += bytes;
			};
			counted.write = (...args) => {
				count(args[0], args[1]);
				return write(...args);
			};
			counted.end = (...args) => {
				if (typeof args[0] !== "function") count(args[0], args[1]);
				return end(...args);
			};
			this.#wireSockets.add(socket);
			socket.once("close", () => {
				this.#wireSockets.delete(socket);
				this.#wireInClosed += socket.bytesRead;
			});
		}
		#meterSeat(player) {
			const socket = this.#socketMeters.get(player.socket);
			if (!socket || socket.seat) return;
			const seat = this.#seatMeter(player.seatId);
			seat.bytes += socket.bytes;
			socket.seat = seat;
		}
		#seatMeter(seatId) {
			let seat = this.#seatMeters.get(seatId);
			if (!seat) this.#seatMeters.set(seatId, seat = {
				bytes: 0,
				endedAt: null
			});
			return seat;
		}
		meterCause(player, cause, write) {
			const socket = this.#socketMeters.get(player.socket);
			if (!socket || cause === void 0 || cause?.seatId === player.seatId) return write();
			socket.cause = cause === null ? null : this.#seatMeter(cause.seatId);
			try {
				write();
			} finally {
				socket.cause = void 0;
			}
		}
		#sweepSeatMeters() {
			const now = this.#clock.now();
			const current = new Set();
			for (const room of this.#rooms.values()) {
				for (const p of room.players) current.add(p.seatId);
				for (const seatId of room.held.keys()) current.add(seatId);
			}
			for (const [seatId, m] of this.#seatMeters) if (current.has(seatId)) m.endedAt = null;
			else if (m.endedAt === null) m.endedAt = now;
			else if (now - m.endedAt >= SEAT_METER_KEEP_MS) this.#seatMeters.delete(seatId);
		}
		#seatWireBytesOut() {
			this.#sweepSeatMeters();
			const rank = (m) => m.endedAt ?? Number.MAX_SAFE_INTEGER;
			const seats = [...this.#seatMeters].sort(([, a], [, b]) => rank(b) - rank(a));
			return Object.fromEntries(seats.slice(0, MAX_SEAT_METERS).map(([seatId, m]) => [seatId, m.bytes]));
		}
		#wireIn() {
			let bytes = this.#wireInClosed;
			for (const socket of this.#wireSockets) bytes += socket.bytesRead;
			return bytes;
		}
		#track(ws) {
			this.#sockets.add(ws);
			ws.once("close", () => this.#sockets.delete(ws));
		}
		async #admit(ws, socket, token, protocol, pathRoomId, origin) {
			ws.pause();
			ws.on("error", () => {});
			this.#admitting++;
			let player = null;
			try {
				player = await this.#admission(ws, socket, token, protocol, pathRoomId, origin);
			} finally {
				this.#admitting--;
				this.#updateIdle();
			}
			if (player) player.ws.resume();
		}
		async #admission(ws, socket, token, protocol, pathRoomId, origin) {
			if (!this.#leaseLive()) return this.#refuseSocket(ws, 1011, "no_lease");
			const assignment = this.#assignment;
			if (this.#overBudget()) return this.#refuseSocket(ws, 4001, "over_budget");
			const room = this.#rooms.get(pathRoomId);
			const verified = verifyTicket(token, {
				keys: this.#o.ticketKeys,
				now: this.#clock.now() / 1e3,
				audience: `nf-mp:${this.#o.environment}`,
				issuer: this.#o.ticketIssuer,
				expect: {
					roomId: pathRoomId,
					roomEpoch: room?.info.roomEpoch ?? 0,
					previewNamespace: this.#o.previewNamespace,
					environment: this.#o.environment,
					gameId: assignment.gameId,
					gameVersion: assignment.gameVersion
				}
			});
			if (!verified.ok) {
				const code = verified.code;
				if (code === "bad_clock") return this.#refuseSocket(ws, 1011, "server_error");
				if (code === "stale_epoch" && !room) return this.#refuseSocket(ws, 4001, "wrong_room");
				return this.#refuseSocket(ws, 4001, code);
			}
			const claims = verified.claims;
			if (!room) return this.#refuseSocket(ws, 4001, "wrong_room");
			const allowed = this.#o.platformOrigins;
			if (allowed && claims.transport === "bridge" && (origin === void 0 || !allowed.has(origin))) return this.#refuseSocket(ws, 4001, "wrong_origin");
			if (!room.handler.admit && claims.protocol !== protocol) return this.#refuseSocket(ws, 4001, "wrong_protocol");
			let place = null;
			if (room.handler.admit) {
				let verdict;
				try {
					verdict = room.handler.admit({
						seatId: claims.seatId,
						pid: claims.playerId,
						claims: Object.freeze({ ...claims }),
						protocol
					});
				} catch (e) {
					this.#log({
						event: "room.error",
						roomId: room.info.roomId,
						in: "admit",
						error: e instanceof Error ? e.message : String(e)
					});
					verdict = {
						ok: false,
						code: "room_error"
					};
				}
				if (!verdict.ok) return this.#refuseSocket(ws, 4001, CONTROL_CODE_RE.test(verdict.code) ? verdict.code : "refused");
				place = verdict;
			}
			const cancel = () => this.#safe("admit", room.info.roomId, () => place?.cancel());
			if (claims.protocol !== protocol) {
				cancel();
				return this.#refuseSocket(ws, 4001, "wrong_protocol");
			}
			const player = new Player(this, ws, socket, claims);
			ws.on("close", (code) => this.#socketClosed(player, code));
			ws.on("error", (err) => this.#socketError(player, err));
			ws.on("message", (data, isBinary) => this.#message(player, data, isBinary));
			ws.on("ping", (data) => this.#pong(player, data));
			ws.on("pong", (data) => {
				if (player.pingNonce === null || !data.equals(player.pingNonce)) return;
				this.#cancel(player.pongTimer);
				player.pongTimer = null;
				player.rttMs = this.#clock.now() - player.pingAt;
				player.pingAt = null;
				player.pingNonce = null;
			});
			if (!this.#controlConnected()) {
				cancel();
				return this.#refuseAdmitting(player, 1011, "control_unavailable");
			}
			const result = await this.#controlCall("seat.consume", {
				roomId: claims.roomId,
				roomEpoch: claims.roomEpoch,
				machineId: this.#o.machineId,
				seatId: claims.seatId,
				jti: claims.jti,
				connectionId: player.connectionId
			});
			if (this.#admitted(player, room, result)) return player;
			cancel();
			return null;
		}
		#admitted(player, room, result) {
			if (this.#exited) return false;
			if (result === null) {
				this.#seatCall("seat.release", this.#seatArgs(player));
				this.#refuseAdmitting(player, 1011, "control_unavailable");
				return false;
			}
			if (result.ok !== true) {
				const code = typeof result.code === "string" && CONTROL_CODE_RE.test(result.code) ? result.code.toLowerCase() : "refused";
				this.#refuseAdmitting(player, 4001, code);
				return false;
			}
			if (typeof result.superseded === "string") this.#supersede(result.superseded);
			const wasHeld = room.held.has(player.seatId);
			const roomOpen = this.#rooms.get(room.info.roomId) === room;
			if (player.state === "ended") {
				if (wasHeld && roomOpen) this.#hold(room, player);
				else this.#seatCall("seat.release", this.#seatArgs(player));
				return false;
			}
			if (!roomOpen) {
				this.#refuseAdmitting(player, 4e3, "room_closed");
				return false;
			}
			if (room.info.roomEpoch !== player.claims.roomEpoch) {
				this.#seatCall("seat.release", this.#seatArgs(player));
				this.#refuseAdmitting(player, 4001, "stale_epoch");
				return false;
			}
			if (!this.#leaseLive()) {
				this.#hold(room, player);
				this.#refuseAdmitting(player, 1011, "no_lease");
				return false;
			}
			if (this.#overBudget()) {
				this.#seatCall("seat.release", this.#seatArgs(player));
				if (wasHeld) {
					this.#dropHeld(room, player.seatId);
					this.#safe("seatExpired", room.info.roomId, () => room.handler.seatExpired({
						seatId: player.seatId,
						pid: player.pid
					}));
				}
				this.#refuseAdmitting(player, 4001, "over_budget");
				return false;
			}
			const carried = wasHeld ? room.held.get(player.seatId).egress : void 0;
			if (wasHeld) this.#dropHeld(room, player.seatId);
			this.#refillEgress();
			player.state = "live";
			player.everLive = true;
			this.#live++;
			if (player.spectator) this.#liveSpectators++;
			else {
				this.#livePlayers++;
				room.livePlayers++;
			}
			room.players.add(player);
			this.#meterSeat(player);
			this.#meter.admitted++;
			this.#log({
				event: "player.admitted",
				roomId: room.info.roomId,
				seatId: player.seatId,
				connectionId: player.connectionId
			});
			const now = this.#clock.now();
			player.inFrames.at = player.inBytes.at = now;
			player.egressTokens = carried?.tokens ?? (player.spectator ? this.#spectatorShare() : this.#guarantee());
			player.egressDebt = carried?.debt ?? 0;
			this.#clampEgress();
			this.#watchInbound(player);
			this.#heartbeat(player);
			this.#safe("join", room.info.roomId, () => room.handler.join(player));
			return true;
		}
		#refuseSocket(ws, code, reason) {
			bump(this.#meter.refused, reason);
			this.#log({
				event: "player.refused",
				reason,
				code
			});
			ws.resume();
			this.#closeWithDeadline(ws, code, reason, REFUSED_DEADLINE_MS);
			return null;
		}
		#refuseAdmitting(player, code, reason) {
			const wasOpen = player.state === "admitting";
			player.state = "ended";
			if (wasOpen) this.#refuseSocket(player.ws, code, reason);
			return null;
		}
		#seatArgs(player) {
			return {
				roomId: player.roomId,
				seatId: player.seatId,
				connectionId: player.connectionId
			};
		}
		#supersede(connectionId) {
			for (const room of this.#rooms.values()) for (const old of room.players) {
				if (old.connectionId !== connectionId) continue;
				this.#endPlayer(old, 4009, "none");
				this.#closeWithDeadline(old.ws, 4009, "superseded", CLOSE_DEADLINE_MS);
				return;
			}
		}
		fits(player, bytes, cut = "destroy") {
			if (player.ws.bufferedAmount + bytes <= LIMITS.outboundQueueBytes) return this.#withinBudget(bytes);
			this.#log({
				event: "player.slow_reader",
				connectionId: player.connectionId,
				queued: player.ws.bufferedAmount
			});
			this.#endPlayer(player, 4008, "hold");
			if (cut === "destroy") player.ws.terminate();
			else this.#closeWithDeadline(player.ws, 4008, "slow_reader", REFUSED_DEADLINE_MS);
			return false;
		}
		endByRoom(player, code, reason, fallback) {
			if (player.state !== "live") return;
			this.#endPlayer(player, code, "release");
			this.#closeWithDeadline(player.ws, code, REASON_RE.test(reason) ? reason : fallback, CLOSE_DEADLINE_MS);
		}
		#withinBudget(bytes) {
			const reserve = CLOSE_RESERVE_BYTES * (this.#live + this.#admitting);
			if (this.#budgetStopped === null && this.#wireOut + bytes + reserve <= this.#bytesCeiling) return true;
			this.#budgetStop();
			return false;
		}
		#overBudget() {
			return this.#budgetStopped !== null || this.#wireOut >= this.#bytesCeiling;
		}
		#budgetStop() {
			if (this.#budgetStopped === null) {
				this.#budgetStopped = this.#bytesCeiling;
				this.#log({
					event: "budget.stopped",
					wireBytesOut: this.#wireOut,
					bytesCeiling: this.#bytesCeiling,
					bytesAllowed: this.#bytesAllowed
				});
			}
			for (const room of this.#rooms.values()) for (const player of [...room.players]) {
				if (player.state !== "live") continue;
				this.#endPlayer(player, 4e3, "release");
				this.#closeWithDeadline(player.ws, 4e3, "budget", CLOSE_DEADLINE_MS);
			}
		}
		#applyAllowance(granted) {
			this.#firstLease ??= {
				wireOut: this.#wireOut,
				at: this.#clock.now()
			};
			if (granted !== void 0) this.#bytesAllowed = granted;
			if (this.#bytesAllowed !== null) this.#bytesCeiling = this.#bytesAllowed;
			else {
				const leaseTime = Math.max(0, Math.ceil(this.#assignment.leaseExpiresAt - this.#firstLease.at));
				const hour = BigInt(HOUR_MS);
				const accrued = Number((BigInt(this.#o.defaultBytesPerLeaseHour) * BigInt(leaseTime) + hour - 1n) / hour);
				this.#bytesCeiling = Math.max(this.#bytesCeiling, this.#firstLease.wireOut + Math.max(this.#o.defaultMinBytesPerLease, accrued));
			}
			if (this.#budgetStopped !== null && this.#bytesCeiling > this.#budgetStopped) {
				this.#budgetStopped = null;
				this.#log({
					event: "budget.resumed",
					bytesCeiling: this.#bytesCeiling
				});
			}
		}
		#armLapse() {
			this.#cancel(this.#lapseTimer);
			this.#lapseTimer = this.#later(() => {
				this.#lapseTimer = null;
				if (this.#leaseLive()) return this.#armLapse();
				let closed = 0;
				for (const room of this.#rooms.values()) for (const player of [...room.players]) {
					if (player.state !== "live") continue;
					this.#endPlayer(player, 1011, "hold");
					this.#closeWithDeadline(player.ws, 1011, "lease_expired", CLOSE_DEADLINE_MS);
					closed++;
				}
				this.#log({
					event: "lease.expired",
					leaseExpiresAt: this.#assignment?.leaseExpiresAt,
					closed
				});
			}, Math.max(0, this.#assignment.leaseExpiresAt - this.#clock.now()));
		}
		#pong(player, data) {
			if (player.state !== "live" || player.ws.readyState !== wrapper_default.OPEN) return;
			if (!this.spend(player, frameBytes(data.length), "pong").ok) return;
			if (this.fits(player, frameBytes(data.length), "drain")) player.ws.pong(data);
		}
		#egressRate() {
			return this.#o.egressBytesPerSecond ?? this.#grantedRate ?? DEFAULT_EGRESS_BYTES_PER_SECOND;
		}
		#spectatorShare() {
			const s = this.#liveSpectators;
			return s === 0 ? SPECTATOR_SHARE_BYTES : Math.min(SPECTATOR_SHARE_BYTES, Math.floor(this.#egressRate() / (SPECTATOR_RESERVE_DIVISOR * s)));
		}
		#playersPool() {
			return this.#egressRate() - (this.#liveSpectators === 0 ? 0 : this.#liveSpectators * this.#spectatorShare());
		}
		#guarantee() {
			return this.#playersPool() / Math.max(1, this.#livePlayers);
		}
		#setGrantedRate(rate) {
			this.#refillEgress();
			this.#grantedRate = rate;
			this.#clampEgress();
		}
		#clampEgress() {
			const g = this.#guarantee();
			const share = this.#spectatorShare();
			this.#pool = Math.min(this.#pool, this.#playersPool());
			for (const room of this.#rooms.values()) {
				room.egress = Math.min(room.egress, this.#roomCap(room));
				for (const p of room.players) p.egressTokens = Math.min(p.egressTokens, p.spectator ? share : g);
			}
		}
		#roomCap(room) {
			return Math.max(this.#playersPool() / 2, room.livePlayers * this.#guarantee());
		}
		#refillEgress() {
			const now = this.#clock.now();
			const dt = (now - this.#egressAt) / 1e3;
			if (dt <= 0) return;
			this.#egressAt = now;
			const pool = this.#playersPool();
			const g = this.#guarantee();
			const share = this.#spectatorShare();
			let unused = this.#livePlayers === 0 ? pool * dt : 0;
			for (const room of this.#rooms.values()) {
				const cap = this.#roomCap(room);
				room.egress = Math.min(cap, Math.min(room.egress, cap) + cap * dt);
				for (const p of room.players) {
					const rate = p.spectator ? share : g;
					const tokens = Math.min(p.egressTokens, rate) + rate * dt;
					p.egressTokens = Math.min(tokens, rate);
					let spare = Math.max(0, tokens - rate);
					const repaid = Math.min(p.egressDebt, spare);
					p.egressDebt -= repaid;
					if (p.egressDebt < 1e-6) p.egressDebt = 0;
					spare -= repaid;
					if (!p.spectator) unused += spare;
				}
			}
			this.#pool = Math.min(pool, Math.min(this.#pool, pool) + unused);
		}
		spend(player, bytes, kind = "data") {
			if (player.state !== "live") return {
				ok: false,
				retryAfterMs: 1e3
			};
			this.#refillEgress();
			const rate = this.guaranteeOf(player);
			const room = this.#rooms.get(player.roomId);
			const owes = kind === "joined" || kind === "resync" && player.egressDebt === 0 && player.egressTokens >= rate - 1e-6;
			if ((kind === "data" || kind === "resync") && player.egressDebt > 0) {
				if (player.egressTokens - player.egressDebt >= bytes) {
					player.egressTokens -= bytes;
					if (room && !player.spectator) room.egress -= bytes;
					return { ok: true };
				}
				return {
					ok: false,
					retryAfterMs: this.#egressWait(player, player.egressDebt + bytes - player.egressTokens, kind)
				};
			}
			const own = kind === "joined" ? 0 : Math.max(0, Math.min(player.egressTokens, bytes));
			const need = bytes - own;
			let borrow = 0;
			if (need > 0 && !player.spectator && room) {
				const roomLeft = [...this.#rooms.values()].some((r) => r !== room && r.livePlayers > 0) ? Math.max(0, room.egress - own) : Infinity;
				borrow = Math.min(need, this.#pool, roomLeft);
			}
			if (borrow < need && !owes) return {
				ok: false,
				retryAfterMs: this.#egressWait(player, need - borrow, kind)
			};
			player.egressTokens -= own;
			this.#pool -= borrow;
			player.egressDebt += need - borrow;
			if (room && !player.spectator) room.egress -= bytes;
			return { ok: true };
		}
		#egressWait(player, short, kind) {
			const rate = Math.max(1, this.guaranteeOf(player));
			let wait = short / rate;
			if (kind === "resync") wait = Math.min(wait, (rate - player.egressTokens + player.egressDebt) / rate);
			return Math.min(6e4, Math.max(1, Math.ceil(wait * 1e3)));
		}
		guaranteeOf(player) {
			return player.spectator ? this.#spectatorShare() : this.#guarantee();
		}
		#watchInbound(player) {
			const socket = player.socket;
			const onData = (chunk) => {
				if (player.state !== "live") return void socket.off("data", onData);
				const now = this.#clock.now();
				refill(player.inBytes, now, INBOUND_BYTES_PER_SECOND, INBOUND_BYTE_BURST);
				refill(player.inFrames, now, INBOUND_FRAMES_PER_SECOND, INBOUND_FRAME_BURST);
				player.inBytes.tokens -= chunk.length;
				player.inFrames.tokens -= player.scanner.feed(chunk);
				if (player.inBytes.tokens >= 0 && player.inFrames.tokens >= 0) return;
				socket.off("data", onData);
				this.#log({
					event: "player.rate_limited",
					connectionId: player.connectionId
				});
				this.#endPlayer(player, 4008, "hold");
				this.#closeWithDeadline(player.ws, 4008, "rate_limited", REFUSED_DEADLINE_MS);
			};
			socket.prependListener("data", onData);
		}
		#heartbeat(player) {
			player.pingTimer = this.#later(() => {
				if (!this.#ping(player)) return;
				this.#heartbeat(player);
			}, LIMITS.heartbeatIntervalMs);
		}
		#ping(player) {
			if (player.state !== "live" || !this.fits(player, frameBytes(PING_NONCE_BYTES))) return false;
			player.pingNonce = randomBytes(PING_NONCE_BYTES);
			player.ws.ping(player.pingNonce);
			player.pingAt = this.#clock.now();
			this.#cancel(player.pongTimer);
			player.pongTimer = this.#later(() => {
				player.pongTimer = null;
				if (player.state !== "live") return;
				this.#log({
					event: "player.heartbeat_timeout",
					connectionId: player.connectionId
				});
				this.#endPlayer(player, 1006, "hold");
				player.ws.terminate();
			}, LIMITS.pongDeadlineMs);
			return true;
		}
		#message(player, data, isBinary) {
			if (player.state !== "live") return;
			const room = this.#rooms.get(player.roomId);
			if (!room) return;
			const buf = Array.isArray(data) ? Buffer.concat(data) : Buffer.isBuffer(data) ? data : Buffer.from(data);
			this.#meter.messagesIn++;
			this.#meter.bytesIn += buf.byteLength;
			room.bytesIn += buf.byteLength;
			const payload = isBinary ? buf : buf.toString("utf8");
			this.#safe("message", room.info.roomId, () => room.handler.message(player, payload));
		}
		meterOut(player, bytes) {
			this.#meter.messagesOut++;
			this.#meter.bytesOut += bytes;
			const room = this.#rooms.get(player.roomId);
			if (room) room.bytesOut += bytes;
		}
		#socketError(player, err) {
			const code = err.code === "WS_ERR_UNSUPPORTED_MESSAGE_LENGTH" ? 1009 : err.code === "WS_ERR_INVALID_UTF8" ? 1007 : 1002;
			if (player.state === "live") {
				this.#endPlayer(player, code, "hold");
				this.#closeWithDeadline(player.ws, code, "", CLOSE_DEADLINE_MS);
			}
		}
		#socketClosed(player, code) {
			if (player.state === "admitting") {
				player.state = "ended";
				return;
			}
			if (player.state === "live") this.#endPlayer(player, code, code === 1e3 ? "release" : "hold");
		}
		#endPlayer(player, code, seat) {
			if (player.state !== "live") return;
			this.#refillEgress();
			player.state = "ended";
			this.#live--;
			const ending = this.#rooms.get(player.roomId);
			if (player.spectator) this.#liveSpectators--;
			else {
				this.#livePlayers--;
				if (ending) ending.livePlayers--;
			}
			this.#cancel(player.pingTimer);
			this.#cancel(player.pongTimer);
			bump(this.#meter.closes, String(code));
			const room = this.#rooms.get(player.roomId);
			room?.players.delete(player);
			this.#log({
				event: "player.ended",
				connectionId: player.connectionId,
				code,
				seat
			});
			if (room) this.#safe("leave", room.info.roomId, () => room.handler.leave(player, {
				code,
				held: seat === "hold"
			}));
			if (seat === "hold" && room) this.#hold(room, player);
			else if (seat === "release" || seat === "hold" && !room) this.#seatCall("seat.release", this.#seatArgs(player));
			this.#updateIdle();
		}
		#hold(room, player) {
			const seatId = player.seatId;
			this.#dropHeld(room, seatId);
			const expire = () => {
				this.#dropHeld(room, seatId);
				this.#safe("seatExpired", room.info.roomId, () => room.handler.seatExpired({
					seatId,
					pid: player.pid
				}));
				this.#updateIdle();
			};
			const timer = this.#later(() => {
				if (room.held.get(seatId)?.timer === timer) expire();
			}, LIMITS.seatHeldMs);
			room.held.set(seatId, {
				pid: player.pid,
				timer,
				...player.everLive ? { egress: {
					tokens: player.egressTokens,
					debt: player.egressDebt
				} } : {}
			});
			this.#heldCount++;
			this.#updateIdle();
			this.#seatCall("seat.hold", this.#seatArgs(player)).then((result) => {
				if ((result?.code === "SEAT_ENDED" || result?.code === "UNKNOWN_SEAT") && room.held.get(seatId)?.timer === timer) expire();
			});
		}
		#dropHeld(room, seatId) {
			const held = room.held.get(seatId);
			if (!held) return;
			this.#cancel(held.timer);
			room.held.delete(seatId);
			this.#heldCount--;
		}
		#closeWithDeadline(ws, code, reason, deadlineMs) {
			if (ws.readyState === wrapper_default.CLOSED) return;
			const deadline = this.#later(() => ws.terminate(), deadlineMs);
			ws.once("close", () => this.#cancel(deadline));
			if (ws.readyState === wrapper_default.OPEN) ws.close(code, reason);
		}
		#flySrcOk(req) {
			const value = req.headers["fly-src"];
			const signature = req.headers["fly-src-signature"];
			if (value === void 0 || signature === void 0 || req.repeated.has("fly-src") || req.repeated.has("fly-src-signature")) return false;
			if (!/^[A-Za-z0-9+/]{86}==$/.test(signature)) return false;
			const sig = Buffer.from(signature, "base64");
			const data = Buffer.from(value, "utf8");
			if (!this.#o.flySrc.keys.some((key) => {
				try {
					return verify(null, data, key, sig);
				} catch {
					return false;
				}
			})) return false;
			const fields = new Map();
			for (const part of value.split(";")) {
				const eq = part.indexOf("=");
				if (eq <= 0) return false;
				const name = part.slice(0, eq);
				fields.set(name, [...fields.get(name) ?? [], part.slice(eq + 1)]);
			}
			const app = fields.get("app");
			const ts = fields.get("ts");
			if (app?.length !== 1 || app[0] !== this.#o.flySrc.app || ts?.length !== 1 || !/^[0-9]{1,12}$/.test(ts[0])) return false;
			return Math.abs(Number(ts[0]) - this.#clock.now() / 1e3) <= FLY_SRC_SKEW_S;
		}
		#upgradeManagement(req, socket, head, url, header) {
			if (this.#exited) return refuseUpgrade(socket, 503, "");
			if (!this.#flySrcOk(req)) return refuseUpgrade(socket, 400, "BAD_REQUEST");
			const offered = header.split(",").map((p) => p.trim());
			if (url !== "/_nf/mgmt" || offered.length !== 1 || offered[0] !== "nf-mp-mgmt-v1") return refuseUpgrade(socket, 400, "BAD_REQUEST");
			const now = this.#clock.now();
			for (const [jti, until] of this.#helloJtis) if (until < now) this.#helloJtis.delete(jti);
			const hello = verifyHello(req.headers[HELLO_HEADER$1], {
				keys: this.#o.controlKeys,
				now: now / 1e3,
				audience: `nf-mp-hello:${this.#o.environment}`,
				machineId: this.#o.machineId
			});
			if (!hello.ok || this.#helloJtis.has(hello.claims.jti)) {
				this.#log({
					event: "management.refused",
					reason: hello.ok ? "replayed" : hello.code,
					stage: "hello"
				});
				return refuseUpgrade(socket, 400, "BAD_REQUEST");
			}
			let spare = 0;
			for (const ws of this.#managementSockets) if (ws !== this.#current?.ws) spare++;
			if (spare >= MAX_SPARE_MANAGEMENT) return refuseUpgrade(socket, 503, "BUSY");
			this.#helloJtis.set(hello.claims.jti, (hello.claims.exp + LIMITS.clockSkewS) * 1e3);
			this.#management.handleUpgrade(req, socket, head, (ws) => {
				this.#track(ws);
				this.#managementSockets.add(ws);
				ws.once("close", () => this.#managementSockets.delete(ws));
				this.#manage(ws);
			});
			socket.resume();
		}
		#manage(ws) {
			const m = {
				ws,
				challenge: randomBytes(16).toString("hex"),
				assigned: false,
				closing: false,
				unassignedMessages: 0,
				jtis: new Set(),
				pending: new Map(),
				seq: 0,
				pongTimer: null
			};
			this.#managements.add(m);
			ws.on("error", () => {});
			ws.on("close", () => this.#endManagement(m));
			ws.on("message", (data, isBinary) => this.#managementMessage(m, data, isBinary));
			ws.on("ping", (data) => {
				if (m.assigned && !m.closing && ws.readyState === wrapper_default.OPEN && this.#managementFits(m, frameBytes(data.length))) ws.pong(data);
			});
			ws.on("pong", () => {
				this.#cancel(m.pongTimer);
				m.pongTimer = null;
			});
			const deadline = this.#later(() => {
				if (!m.assigned) this.#closeManagement(m, 4001, "assign_timeout");
			}, ASSIGN_DEADLINE_MS);
			ws.once("close", () => this.#cancel(deadline));
			this.#managementSend(m, {
				type: "challenge",
				challenge: m.challenge,
				appId: this.#o.appId,
				machineId: this.#o.machineId,
				protocol: 1,
				bootId: this.#bootId,
				wireBytesOut: this.#wireOut
			});
		}
		#managementFits(m, bytes) {
			if (m.ws.bufferedAmount + bytes <= MANAGEMENT_MAX_BUFFERED) return true;
			this.#log({ event: "management.slow_reader" });
			this.#endManagement(m);
			m.ws.terminate();
			return false;
		}
		#managementSend(m, msg) {
			if (m.ws.readyState !== wrapper_default.OPEN) return;
			const text = JSON.stringify(msg);
			if (!this.#managementFits(m, frameBytes(Buffer.byteLength(text)))) return;
			m.ws.send(text, (err) => {
				if (!err && this.#seatQueue.length > 0) this.#flushSeatCalls();
			});
		}
		#managementHeartbeat(m) {
			this.#later(() => {
				if (m.closing || !this.#managementFits(m, frameBytes(0))) return;
				m.ws.ping();
				this.#cancel(m.pongTimer);
				m.pongTimer = this.#later(() => {
					m.pongTimer = null;
					this.#log({ event: "management.heartbeat_timeout" });
					this.#endManagement(m);
					m.ws.terminate();
				}, LIMITS.pongDeadlineMs);
				this.#managementHeartbeat(m);
			}, LIMITS.heartbeatIntervalMs);
		}
		#closeManagement(m, code, reason) {
			this.#endManagement(m);
			this.#closeWithDeadline(m.ws, code, reason, CLOSE_DEADLINE_MS);
		}
		#endManagement(m) {
			if (m.closing) return;
			m.closing = true;
			this.#managements.delete(m);
			if (this.#current === m) this.#current = null;
			this.#cancel(m.pongTimer);
			for (const p of m.pending.values()) {
				this.#cancel(p.timer);
				if (p.seatCall) {
					p.seatCall.inFlight = null;
					this.#requeue(p.seatCall);
				} else p.resolve(null);
			}
			m.pending.clear();
		}
		#managementMessage(m, data, isBinary) {
			if (m.closing) return;
			let msg;
			try {
				msg = isBinary ? void 0 : JSON.parse(data.toString());
			} catch {
				msg = void 0;
			}
			if (!isObject(msg)) return this.#closeManagement(m, 1008, "bad_message");
			if (!m.assigned) {
				if (msg.type === "assign") return this.#assign(m, msg.token, msg.label, allowance(msg), callerToken(msg), maxRate(msg));
				if (++m.unassignedMessages > MAX_UNASSIGNED_ANSWERS) return this.#closeManagement(m, 1008, "not_assigned");
				if (msg.type === "req" && typeof msg.id === "string" && msg.id.length <= 64) return this.#managementSend(m, {
					type: "res",
					id: msg.id,
					result: {
						ok: false,
						code: "not_assigned"
					}
				});
				return this.#closeManagement(m, 1008, "bad_message");
			}
			if (msg.type === "res" && typeof msg.id === "string") {
				const waiter = m.pending.get(msg.id);
				if (!waiter) return;
				m.pending.delete(msg.id);
				this.#cancel(waiter.timer);
				return waiter.resolve(isObject(msg.result) ? msg.result : null);
			}
			if (msg.type === "req" && typeof msg.id === "string" && msg.id.length <= 64) {
				const result = this.#controlOp(m, msg.op, isObject(msg.args) ? msg.args : {});
				return this.#managementSend(m, {
					type: "res",
					id: msg.id,
					result
				});
			}
			this.#closeManagement(m, 1008, "bad_message");
		}
		#checkAssignment(m, token, label, renewal) {
			if (typeof token !== "string") return {
				ok: false,
				code: "malformed"
			};
			const verified = verifyAssignment(token, {
				keys: this.#o.controlKeys,
				now: this.#clock.now() / 1e3,
				audience: `nf-mp-host:${this.#o.environment}`,
				challenge: m.challenge,
				machineId: this.#o.machineId
			});
			if (!verified.ok) return verified;
			const claims = verified.claims;
			if (claims.appId !== this.#o.appId) return {
				ok: false,
				code: "wrong_app"
			};
			if (typeof label !== "string" || !LABEL_RE.test(label)) return {
				ok: false,
				code: "bad_label"
			};
			const current = this.#assignment;
			if (current && (claims.gameId !== current.gameId || claims.gameVersion !== current.gameVersion || label !== current.label)) return {
				ok: false,
				code: "version_mismatch"
			};
			if (claims.label !== label) return {
				ok: false,
				code: renewal && claims.label !== void 0 ? "version_mismatch" : "bad_label"
			};
			if (current && claims.epoch < current.epoch) return {
				ok: false,
				code: "stale_epoch"
			};
			if (m.jtis.has(claims.jti)) return {
				ok: false,
				code: "replayed"
			};
			return {
				ok: true,
				claims,
				label
			};
		}
		#acceptAssignment(m, claims, label, bytesAllowed) {
			const leaseExpiresAt = claims.exp * 1e3;
			try {
				writeLeaseFile(this.#o.leaseFile, {
					format: 1,
					appId: this.#o.appId,
					machineId: this.#o.machineId,
					gameId: claims.gameId,
					gameVersion: claims.gameVersion,
					epoch: claims.epoch,
					jti: claims.jti,
					expiresAt: leaseExpiresAt,
					writtenAt: this.#clock.now()
				});
			} catch (e) {
				this.#log({
					event: "lease.write_failed",
					error: e.code ?? "error"
				});
				return {
					ok: false,
					code: "lease_write_failed"
				};
			}
			m.jtis.add(claims.jti);
			this.#assignment = {
				gameId: claims.gameId,
				label,
				gameVersion: claims.gameVersion,
				epoch: claims.epoch,
				jti: claims.jti,
				leaseExpiresAt
			};
			this.#applyAllowance(bytesAllowed);
			this.#armLapse();
			return { ok: true };
		}
		#assign(m, token, label, bytesAllowed, caller, rate) {
			const checked = bytesAllowed === false || caller === false || rate === false ? {
				ok: false,
				code: "bad_request"
			} : this.#checkAssignment(m, token, label, false);
			const accepted = checked.ok ? this.#acceptAssignment(m, checked.claims, checked.label, bytesAllowed === false ? void 0 : bytesAllowed) : checked;
			if (!accepted.ok) {
				this.#log({
					event: "management.refused",
					reason: accepted.code
				});
				return this.#closeManagement(m, 4001, accepted.code);
			}
			if (typeof caller === "string") this.#callerToken = caller;
			if (typeof rate === "number") this.#setGrantedRate(rate);
			m.assigned = true;
			const older = this.#current;
			this.#current = m;
			if (older) this.#closeManagement(older, 4009, "superseded");
			this.#managementHeartbeat(m);
			const a = this.#assignment;
			this.#log({
				event: "management.assigned",
				gameId: a.gameId,
				gameVersion: a.gameVersion,
				epoch: a.epoch,
				leaseExpiresAt: a.leaseExpiresAt
			});
			this.#managementSend(m, {
				type: "assigned",
				gameId: a.gameId,
				gameVersion: a.gameVersion,
				epoch: a.epoch,
				leaseExpiresAt: a.leaseExpiresAt
			});
			this.#flushSeatCalls();
		}
		#controlConnected() {
			const m = this.#current;
			return m !== null && !m.closing && m.ws.readyState === wrapper_default.OPEN;
		}
		#request(op, args) {
			const m = this.#current;
			const id = `h${++m.seq}`;
			return new Promise((resolve) => {
				const timer = this.#later(() => {
					m.pending.delete(id);
					resolve(null);
				}, CONTROL_REPLY_MS);
				m.pending.set(id, {
					resolve,
					timer
				});
				this.#managementSend(m, {
					type: "req",
					id,
					op,
					args
				});
			});
		}
		#controlCall(op, args) {
			return this.#controlConnected() ? this.#request(op, args) : Promise.resolve(null);
		}
		#seatCall(op, args) {
			return new Promise((resolve) => {
				const key = String(args.connectionId);
				const older = this.#seatCalls.get(key);
				if (older) this.#endSeatCall(older, null);
				const call = {
					op,
					args,
					key,
					seq: ++this.#seatSeq,
					resolve,
					ended: false,
					queued: false,
					sends: 0,
					lastSentAt: 0,
					giveUp: null,
					retry: null,
					inFlight: null
				};
				call.giveUp = this.#later(() => {
					this.#seatGivenUp++;
					this.#log({
						event: "seat_call.given_up",
						op,
						roomId: args.roomId,
						seatId: args.seatId,
						connectionId: key,
						sends: call.sends
					});
					this.#endSeatCall(call, null);
				}, SEAT_CALL_LIFETIME_MS);
				this.#seatCalls.set(key, call);
				this.#requeue(call);
				this.#flushSeatCalls();
			});
		}
		#endSeatCall(call, result) {
			if (call.ended) return;
			call.ended = true;
			this.#cancel(call.giveUp);
			this.#cancel(call.retry);
			if (call.inFlight) {
				this.#cancel(call.inFlight.timer);
				call.inFlight.m.pending.delete(call.inFlight.id);
				call.inFlight = null;
			}
			if (call.queued) {
				this.#seatQueue.splice(this.#seatQueue.indexOf(call), 1);
				call.queued = false;
			}
			if (this.#seatCalls.get(call.key) === call) this.#seatCalls.delete(call.key);
			call.resolve(result);
		}
		#requeue(call) {
			if (call.ended || call.queued) return;
			call.queued = true;
			const q = this.#seatQueue;
			if (q.length === 0 || q[q.length - 1].seq < call.seq) return void q.push(call);
			q.splice(q.findIndex((c) => c.seq > call.seq), 0, call);
		}
		#flushSeatCalls() {
			const m = this.#current;
			while (this.#seatQueue.length > 0 && this.#controlConnected() && m.ws.bufferedAmount < SEAT_FLUSH_BUFFERED) {
				const call = this.#seatQueue.shift();
				call.queued = false;
				this.#sendSeatCall(call, m);
			}
		}
		#sendSeatCall(call, m) {
			call.sends++;
			call.lastSentAt = this.#clock.now();
			const id = `h${++m.seq}`;
			const timer = this.#later(() => {
				m.pending.delete(id);
				call.inFlight = null;
				const gap = SEAT_CALL_BACKOFF_MS[Math.min(call.sends, SEAT_CALL_BACKOFF_MS.length) - 1];
				const wait = call.lastSentAt + gap - this.#clock.now();
				const again = () => {
					call.retry = null;
					this.#requeue(call);
					this.#flushSeatCalls();
				};
				if (wait <= 0) again();
				else call.retry = this.#later(again, wait);
			}, CONTROL_REPLY_MS);
			call.inFlight = {
				m,
				id,
				timer
			};
			m.pending.set(id, {
				resolve: (r) => this.#endSeatCall(call, r),
				timer,
				seatCall: call
			});
			this.#managementSend(m, {
				type: "req",
				id,
				op: call.op,
				args: call.args
			});
		}
		#controlOp(m, op, args) {
			switch (op) {
				case "lease": {
					const bytesAllowed = allowance(args);
					const caller = callerToken(args);
					const rate = maxRate(args);
					if (bytesAllowed === false || caller === false || rate === false) return {
						ok: false,
						code: "bad_request"
					};
					const checked = this.#checkAssignment(m, args.token, this.#assignment.label, true);
					if (!checked.ok) return {
						ok: false,
						code: checked.code
					};
					const ours = args.bootId === this.#bootId;
					const accepted = this.#acceptAssignment(m, checked.claims, checked.label, ours ? bytesAllowed : void 0);
					if (!accepted.ok) return accepted;
					if (ours && rate !== void 0) this.#setGrantedRate(rate);
					if (typeof caller === "string") this.#callerToken = caller;
					return {
						ok: true,
						leaseExpiresAt: this.#assignment.leaseExpiresAt
					};
				}
				case "room.open": return this.#roomOpen(args);
				case "room.close": return this.#roomClose(args);
				case "seat.kick": return this.#seatKick(args);
				case "status": return this.#status();
				default: return {
					ok: false,
					code: "unknown_op"
				};
			}
		}
		#roomOpen(args) {
			const { roomId, roomEpoch, capacity, hostPid } = args;
			if (typeof roomId !== "string" || !ID_RE.test(roomId) || !isInt(roomEpoch, 0, Number.MAX_SAFE_INTEGER) || !isInt(capacity, 1, 128)) return {
				ok: false,
				code: "bad_request"
			};
			if (hostPid !== void 0 && (typeof hostPid !== "string" || !ID_RE.test(hostPid))) return {
				ok: false,
				code: "bad_request"
			};
			const known = this.#rooms.get(roomId);
			if (known) {
				if (roomEpoch < known.info.roomEpoch) return {
					ok: false,
					code: "stale_epoch"
				};
				known.info.roomEpoch = roomEpoch;
				known.info.capacity = capacity;
				return { ok: true };
			}
			const a = this.#assignment;
			const info = {
				roomId,
				roomEpoch,
				gameId: a.gameId,
				gameVersion: a.gameVersion,
				capacity
			};
			if (args.mode !== void 0) info.mode = args.mode;
			if (typeof hostPid === "string") info.hostPid = hostPid;
			let handler;
			try {
				handler = this.#o.room({ ...info });
			} catch (e) {
				this.#log({
					event: "room.error",
					roomId,
					in: "open",
					error: e instanceof Error ? e.message : String(e)
				});
				return {
					ok: false,
					code: "room_error"
				};
			}
			this.#refillEgress();
			this.#rooms.set(roomId, {
				info,
				handler,
				players: new Set(),
				held: new Map(),
				bytesIn: 0,
				bytesOut: 0,
				livePlayers: 0,
				egress: this.#playersPool() / 2,
				hostSeq: 0
			});
			this.#log({
				event: "room.opened",
				roomId,
				roomEpoch
			});
			return { ok: true };
		}
		#roomClose(args) {
			const { roomId, reason } = args;
			if (typeof roomId !== "string" || typeof reason !== "string" || !REASON_RE.test(reason)) return {
				ok: false,
				code: "bad_request"
			};
			const room = this.#rooms.get(roomId);
			if (!room) return { ok: true };
			for (const player of [...room.players]) {
				this.#endPlayer(player, 4e3, "none");
				this.#closeWithDeadline(player.ws, 4e3, reason, CLOSE_DEADLINE_MS);
			}
			for (const seatId of [...room.held.keys()]) this.#dropHeld(room, seatId);
			this.#rooms.delete(roomId);
			this.#safe("close", roomId, () => room.handler.close?.(reason));
			this.#log({
				event: "room.closed",
				roomId,
				reason
			});
			this.#updateIdle();
			return { ok: true };
		}
		#seatKick(args) {
			const { roomId, seatId } = args;
			if (typeof roomId !== "string" || typeof seatId !== "string") return {
				ok: false,
				code: "bad_request"
			};
			const reason = Object.hasOwn(args, "reason") ? args.reason : "kicked";
			if (typeof reason !== "string" || !REASON_RE.test(reason)) return {
				ok: false,
				code: "bad_request"
			};
			const room = this.#rooms.get(roomId);
			if (!room) return { ok: true };
			for (const player of [...room.players]) {
				if (player.seatId !== seatId) continue;
				this.#endPlayer(player, 4003, "none");
				this.#closeWithDeadline(player.ws, 4003, reason, CLOSE_DEADLINE_MS);
			}
			const held = room.held.get(seatId);
			if (held) {
				this.#dropHeld(room, seatId);
				this.#safe("seatExpired", roomId, () => room.handler.seatExpired({
					seatId,
					pid: held.pid
				}));
			}
			this.#log({
				event: "seat.kicked",
				roomId,
				seatId,
				reason
			});
			this.#updateIdle();
			return { ok: true };
		}
		#roomEnded(room) {
			try {
				return room.handler.ended?.() === "match_over";
			} catch {
				return false;
			}
		}
		#roomPhase(room) {
			try {
				const phase = room.handler.phase?.();
				return ROOM_PHASES.includes(phase) ? phase : void 0;
			} catch {
				return;
			}
		}
		#roomHost(room) {
			try {
				const pid = room.handler.hostPid?.();
				return pid === null || typeof pid === "string" && ID_RE.test(pid) ? pid : void 0;
			} catch {
				return;
			}
		}
		#status() {
			const a = this.#assignment;
			for (const room of this.#rooms.values()) this.#reportHost(room);
			const meter = this.#meter;
			return {
				ok: true,
				appId: this.#o.appId,
				machineId: this.#o.machineId,
				gameId: a.gameId,
				gameVersion: a.gameVersion,
				epoch: a.epoch,
				leaseExpiresAt: a.leaseExpiresAt,
				bytesAllowed: this.#bytesAllowed,
				bytesCeiling: this.#bytesCeiling,
				progress: {
					ticks: this.#ticks,
					at: this.#tickAt
				},
				connections: this.#live,
				rooms: [...this.#rooms.values()].map((r) => ({
					roomId: r.info.roomId,
					roomEpoch: r.info.roomEpoch,
					connections: r.players.size,
					connectionIds: [...r.players].map((p) => p.connectionId),
					heldSeats: r.held.size,
					bytesIn: r.bytesIn,
					bytesOut: r.bytesOut,
					...this.#roomEnded(r) ? { ended: "match_over" } : {},
					...((phase) => phase ? { phase } : {})(this.#roomPhase(r)),
					...r.reportedHost !== void 0 ? {
						hostPid: r.reportedHost,
						hostSeq: r.hostSeq
					} : {}
				})),
				seatCalls: {
					pending: this.#seatCalls.size,
					givenUp: this.#seatGivenUp
				},
				meter: {
					admitted: meter.admitted,
					refused: Object.fromEntries(meter.refused),
					closes: Object.fromEntries(meter.closes),
					bytesIn: meter.bytesIn,
					bytesOut: meter.bytesOut,
					messagesIn: meter.messagesIn,
					messagesOut: meter.messagesOut,
					bootId: this.#bootId,
					wireBytesIn: this.#wireIn(),
					wireBytesOut: this.#wireOut,
					seatWireBytesOut: this.#seatWireBytesOut()
				},
				egressBytesPerSecond: this.#egressRate(),
				rssBytes: process.memoryUsage.rss()
			};
		}
	};
	STATUS_TEXT = {
		200: "OK",
		400: "Bad Request",
		404: "Not Found",
		405: "Method Not Allowed",
		431: "Request Header Fields Too Large",
		503: "Service Unavailable"
	};
}));
const SERVED = [
	"sync",
	"turns-live",
	"lockstep"
];
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const MAX_RELAY_PLAYERS = 16;
const SIGNATURE_SKEW_S = 300;
const NONCE_CACHE_MAX = 1e5;
const IDLE_EXIT_MS = 6e4;
const MAX_BODY_BYTES$1 = 65536;
const REAP_EVERY_MS = 1e3;
const INPUT_LOG_BUDGET_BYTES = 134217728;
const EVICT_IDLE_MS = 1e4;
const HOST_BYTES_ALLOWED = Number.MAX_SAFE_INTEGER;
const MAX_ROOMS_PER_PID = 8;
const STOP_ROOMS_MS = 2e3;
const LABEL_PATH_RE = /^\/g\/([a-z2-7]{12})\/r\/([^/?#]+)/;
const SERVER_TICK_MS = 50;
const MAX_ABSENT_MINES = 512;
const MIGRATE_DECIDE_MS = 1e4;
const WAKES_PER_MINUTE = 6;
const WAKE_WINDOW_MS = 6e4;
const DRAIN_WARNING_MINUTES = 1;
const SEATING = new Set([
	"rooms/open",
	"rooms/next",
	"seats/reserve"
]);
const GUEST_IP_CAP_FACTOR = 4;
const COMMANDS_KEPT = 1e4;
const realClock = {
	now: () => Date.now(),
	setTimeout: (fn, ms) => setTimeout(fn, ms),
	clearTimeout: (handle) => clearTimeout(handle)
};
const neverFires = Symbol("idle exit off");
function holdIdleExit(clock) {
	return {
		now: () => clock.now(),
		setTimeout: (fn, ms) => ms === IDLE_EXIT_MS && /updateIdle/.test(new Error().stack ?? "") ? neverFires : clock.setTimeout(fn, ms),
		clearTimeout: (handle) => handle === neverFires ? void 0 : clock.clearTimeout(handle)
	};
}
const hostClock = holdIdleExit(realClock);
const hostModule = await Promise.resolve().then(() => (init_host(), host_exports));
const live = (room, watchers = false) => [...room.seats].filter(([pid, seatId]) => {
	const state = room.host.control.seat(seatId)?.state;
	return room.watchers.has(pid) === watchers && (state === "reserved" || state === "consumed" || state === "held");
}).length;
var Refusal = class extends Error {
	status;
	body;
	constructor(status, body) {
		super(String(body.code));
		this.status = status;
		this.body = body;
	}
};
const refuse = (status, code, error) => {
	throw new Refusal(status, {
		code,
		...error ? { error } : {}
	});
};
const admitted = (room) => [...room.seats.values()].some((seatId) => {
	const state = room.host.control.seat(seatId)?.state;
	return state === "consumed" || state === "held";
});
const playing = (room) => room.sockets > 0 && admitted(room);
const isText = (v, max = 128) => typeof v === "string" && v.length > 0 && v.length <= max;
const liveSeat = (room, pid) => {
	const seatId = room.seats.get(pid);
	const state = seatId === void 0 ? void 0 : room.host.control.seat(seatId)?.state;
	return state === "reserved" || state === "consumed" || state === "held";
};
function createDevRooms(o) {
	const serverSpecs = new Map();
	const relayRooms = createRelayRooms({
		clock: realClock,
		region: o.region,
		log: () => {},
		inputLogBudgetBytes: o.inputLogBudgetBytes ?? INPUT_LOG_BUDGET_BYTES,
		server: (info) => {
			const spec = serverSpecs.get(info.roomId);
			serverSpecs.delete(info.roomId);
			return spec;
		}
	});
	const written = new Map();
	const gameText = /^\{"type":"nf:room:(state|message)"/;
	const upGameText = /"type"\s*:\s*"nf:room:(state|send)"/;
	const matchText = /^\{"type":"nf:room:match","protocol":\d+,"phase":"([a-z]+)"/;
	const joinedText = /^\{"type":"nf:room:joined"/;
	const countedRooms = (info) => {
		const handler = relayRooms(info);
		const pids = new Map();
		const seen = new Map();
		written.set(info.roomId, seen);
		const of = (pid) => seen.get(pid) ?? seen.set(pid, {
			got: new Map(),
			match: new Map(),
			took: 0,
			crossings: new Map(),
			firstTaken: new Map()
		}).get(pid);
		const counted = (conn) => {
			const send = (data, cause) => {
				const mine = of(conn.pid);
				const from = cause ? pids.get(cause.seatId) : void 0;
				if (from !== void 0 && from !== conn.pid && (typeof data !== "string" || gameText.test(data))) {
					mine.got.set(from, (mine.got.get(from) ?? 0) + 1);
					const now = Date.now();
					of(from).relayedFirst ??= now;
					const crossing = mine.crossings.get(from);
					if (!crossing) {
						const taken = mine.firstTaken.get(from);
						mine.firstTaken.delete(from);
						mine.crossings.set(from, {
							first: now,
							latest: now,
							firstWaitMs: taken === void 0 ? 0 : now - taken,
							maxWaitMs: 0
						});
					} else {
						if (crossing.waitingSince !== void 0) crossing.maxWaitMs = Math.max(crossing.maxWaitMs, now - crossing.waitingSince);
						crossing.waitingSince = void 0;
						crossing.latest = now;
					}
				}
				if (typeof data === "string") {
					const phase = matchText.exec(data)?.[1];
					if (phase) mine.match.set(phase, (mine.match.get(phase) ?? 0) + 1);
					else if (joinedText.test(data)) mine.joined = { shared: JSON.parse(data).shared ?? {} };
				}
				conn.send(data, cause);
			};
			return new Proxy(conn, { get(target, key) {
				if (key === "send") return send;
				const value = Reflect.get(target, key, target);
				return typeof value === "function" ? value.bind(target) : value;
			} });
		};
		const room = {
			join(conn) {
				pids.set(conn.seatId, conn.pid);
				of(conn.pid).joinedAt ??= Date.now();
				handler.join(counted(conn));
			},
			message(conn, data) {
				if (typeof data !== "string" || upGameText.test(data)) {
					const now = Date.now();
					of(conn.pid).took++;
					for (const pid of new Set(pids.values())) {
						if (pid === conn.pid) continue;
						const other = of(pid);
						const crossing = other.crossings.get(conn.pid);
						if (!crossing) {
							if (!other.firstTaken.has(conn.pid)) other.firstTaken.set(conn.pid, now);
						} else if (crossing.waitingSince === void 0) crossing.waitingSince = now;
					}
				}
				handler.message(conn, data);
			},
			leave: (conn, left) => handler.leave(conn, left),
			seatExpired: (seat) => handler.seatExpired(seat),
			close(reason) {
				written.delete(info.roomId);
				handler.close?.(reason);
			}
		};
		if (handler.admit) room.admit = (ticket) => handler.admit(ticket);
		if (handler.ended) room.ended = () => handler.ended();
		if (handler.phase) room.phase = () => handler.phase();
		if (handler.hostPid) room.hostPid = () => handler.hostPid();
		return room;
	};
	const servers = new Map();
	const minuteMs = o.minuteMs ?? 6e4;
	const saveEveryMs = o.saveEveryMs ?? 3e4;
	let ownData;
	let usage;
	const storeUsage = () => o.storeQuota ? usage ??= new StoreUsage(dataDir(), {
		...o.storeQuota,
		say: o.say
	}) : void 0;
	const dataDir = () => {
		if (o.data) return o.data;
		ownData ??= mkdtempSync(join(o.scratchDir ?? tmpdir(), "nf-mp-devrooms-servers-"));
		return ownData;
	};
	if (o.data) mkdirSync(o.data, { recursive: true });
	const hosts = new Map();
	const opening = new Map();
	const rooms = new Map();
	const next = new Map();
	const piped = new Set();
	const elsewhere = o.elsewhere ? `, which ${o.elsewhere}` : "";
	let stopping = false;
	async function startHost(key, namespace, gameId, gameVersion) {
		const label = gameLabel(o.labelKey, gameId);
		const controlKey = keyPair();
		const flySrcKey = keyPair();
		const machineId = randomBytes(7).toString("hex");
		const leaseDir = mkdtempSync(join(o.scratchDir ?? tmpdir(), "nf-mp-devrooms-"));
		const control = new FakeControl({
			clock: realClock,
			environment: o.environment,
			appId: o.appId,
			machineId,
			gameId,
			gameVersion,
			label,
			key: {
				kid: "devrooms-c1",
				privateKey: controlKey.privateKey
			},
			flySrc: {
				privateKey: flySrcKey.privateKey,
				app: "nf-mp-dev-control",
				org: "nimble-fox",
				instance: randomBytes(7).toString("hex")
			},
			labelClaim: true,
			keepMessages: 0
		});
		const host = hostModule.createHost({
			environment: o.environment,
			previewNamespace: namespace,
			appId: o.appId,
			machineId,
			listen: {
				host: "127.0.0.1",
				port: 0
			},
			managementListen: {
				host: "127.0.0.1",
				port: 0
			},
			flySrc: {
				keys: [flySrcKey.publicKey],
				app: "nf-mp-dev-control"
			},
			ticketKeys: o.ticketKeys,
			controlKeys: { "devrooms-c1": controlKey.publicKey },
			leaseFile: join(leaseDir, "lease.json"),
			room: countedRooms,
			clock: hostClock,
			log: () => {},
			exit: () => {},
			platformOrigins: o.platformOrigins
		});
		const { port, managementPort } = await host.start();
		let session;
		try {
			session = await control.connect(managementPort);
		} catch (error) {
			await closeUnassigned(host, leaseDir);
			throw error;
		}
		try {
			const assigned = await session.assign(void 0, { extra: { bytesAllowed: HOST_BYTES_ALLOWED } });
			if (!assigned.assigned) throw new Error(`the host refused its assignment: ${JSON.stringify(assigned.closed)}`);
		} catch (error) {
			session.close();
			await closeUnassigned(host, leaseDir);
			throw error;
		}
		const renew = setInterval(() => {
			control.hostRequests.length = 0;
			control.sweep();
			session.renewLease({}, { bytesAllowed: HOST_BYTES_ALLOWED }).catch(() => {});
		}, 15e3);
		o.say(`started a host for game ${gameId} version ${gameVersion} (label ${label}) on 127.0.0.1:${port}`);
		return {
			key,
			gameId,
			gameVersion,
			label,
			port,
			control,
			session,
			async stop() {
				clearInterval(renew);
				session.close();
				await host.stop();
				rmSync(leaseDir, {
					recursive: true,
					force: true
				});
			}
		};
	}
	async function closeUnassigned(host, leaseDir) {
		await host.stop().catch(() => {});
		rmSync(leaseDir, {
			recursive: true,
			force: true
		});
	}
	const maxHostsPerGame = o.maxHostsPerGame ?? Math.max(2, Math.ceil(o.maxHosts / 4));
	const maxRoomsPerGame = o.maxRoomsPerGame ?? (o.maxRooms === void 0 ? void 0 : Math.max(4, Math.ceil(o.maxRooms / 4)));
	const gameOf = (key) => key.slice(0, key.lastIndexOf("\n"));
	async function evictOne(keys) {
		const now = Date.now();
		for (const key of keys) {
			if (opening.has(key)) continue;
			const started = hosts.get(key);
			const host = await started?.catch(() => void 0);
			if (!host || hosts.get(key) !== started) continue;
			const its = [...rooms.values()].filter((r) => r.host === host);
			if (its.some((r) => r.server || playing(r) || now - r.idleSince < EVICT_IDLE_MS)) continue;
			hosts.delete(key);
			for (const room of its) await closeRoom(room, "idle");
			o.say(`gave up the host for ${key.split("\n").slice(1).join(" version ")}: nobody played in it, and every host was taken`);
			await host.stop().catch(() => {});
			return true;
		}
		return false;
	}
	async function hostFor(key, namespace, gameId, gameVersion) {
		let started = hosts.get(key);
		if (started) return started;
		const sameGame = [...hosts.keys()].filter((k) => gameOf(k) === gameOf(key));
		if (sameGame.length >= maxHostsPerGame && !await evictOne(sameGame)) {
			const error = `${o.name} runs at most ${maxHostsPerGame} hosts for one game (one per version); game ${gameId} has them`;
			o.say(error);
			return refuse(503, "HOSTS_FULL", error);
		}
		if (hosts.size >= o.maxHosts && !await evictOne([...hosts.keys()])) {
			const error = `${o.name} runs at most ${o.maxHosts} hosts (one per game and version); restart it for game ${gameId} version ${gameVersion}`;
			o.say(error);
			return refuse(503, "HOSTS_FULL", error);
		}
		started = hosts.get(key);
		if (started) return started;
		started = startHost(key, namespace, gameId, gameVersion);
		hosts.set(key, started);
		started.catch(() => hosts.delete(key));
		return started;
	}
	function relayMode(body, capacity) {
		const spec = body.modeSpec;
		if (typeof spec !== "object" || spec === null || Array.isArray(spec)) return refuse(400, "BAD_REQUEST", "modeSpec is required");
		const architecture = String(spec.architecture ?? "");
		if (!SERVED.includes(architecture)) {
			const error = `${o.name} serves relay rooms only (${SERVED.join(", ")}); mode ${String(spec.id)} is ${architecture || "of no architecture"}${elsewhere}`;
			o.say(error);
			return refuse(409, "RELAY_ONLY", error);
		}
		if (spec.validator === true) {
			const error = `${o.name} runs relay rooms without a validator; mode ${String(spec.id)} asks for one${elsewhere}`;
			o.say(error);
			return refuse(409, "RELAY_ONLY", error);
		}
		const mode = {
			id: String(spec.id ?? body.mode),
			architecture,
			spectators: architecture === "lockstep" ? 0 : Number(spec.spectators ?? 0),
			transport: spec.transport === "direct" ? "direct" : "bridge",
			validator: false
		};
		const min = spec.minPlayers;
		if (Number.isSafeInteger(min) && min >= 1) mode.minPlayers = Math.min(min, capacity);
		for (const name of [
			"maxMessageBytes",
			"maxMessagesPerSecond",
			"maxInputHz",
			"maxInputBytes"
		]) if (spec[name] !== void 0) mode[name] = spec[name];
		return mode;
	}
	function capacityOf(body) {
		const spec = body.modeSpec ?? {};
		const capacity = body.capacity ?? spec.maxPlayers ?? 2;
		if (!Number.isSafeInteger(capacity) || capacity < 1 || capacity > MAX_RELAY_PLAYERS) return refuse(400, "BAD_REQUEST", `capacity must be 1–${MAX_RELAY_PLAYERS}`);
		return capacity;
	}
	function newCode() {
		for (;;) {
			const code = Array.from(randomBytes(6), (b) => CODE_ALPHABET[b % 32]).join("");
			if (![...rooms.values()].some((r) => r.code === code)) return code;
		}
	}
	function roomIn(namespace, by) {
		if (by.code !== void 0) return [...rooms.values()].find((r) => r.namespace === namespace && r.code === by.code);
		const room = rooms.get(String(by.roomId));
		return room?.namespace === namespace ? room : void 0;
	}
	function metaOf(value) {
		if (value === void 0) return {};
		const checked = checkMeta(value);
		if (!checked.ok) throw new Refusal(409, {
			code: "BAD_META",
			field: checked.field
		});
		return checked.meta;
	}
	async function relayOf(of) {
		const found = new Map();
		for (const host of new Set(of.map((room) => room.host))) {
			const status = await host.session.status().catch(() => ({}));
			for (const r of status.rooms ?? []) if (typeof r.roomId === "string") found.set(r.roomId, {
				phase: r.phase,
				hostPid: r.hostPid
			});
		}
		return found;
	}
	async function currentHosts(of) {
		const relay = await relayOf(of);
		return new Map(of.map((room) => {
			const pid = relay.get(room.roomId)?.hostPid;
			return [room.roomId, typeof pid === "string" ? pid : null];
		}));
	}
	const currentHost = async (room) => (await currentHosts([room])).get(room.roomId) ?? null;
	async function oneOpenRoom(namespace, gameId, hostPid, except) {
		const candidates = [...rooms.values()].filter((r) => r !== except && r.namespace === namespace && r.gameId === gameId && !r.private && !r.test && !r.server && liveSeat(r, hostPid));
		const hosts = await currentHosts(candidates);
		const hosted = candidates.filter((r) => hosts.get(r.roomId) === hostPid);
		if (hosted.some((r) => [...r.seats.keys()].some((pid) => pid !== hostPid && liveSeat(r, pid)))) return [409, {
			code: "NOT_ALLOWED",
			reason: "one-open-room"
		}];
		for (const r of hosted) await closeRoom(r, "room-closed");
	}
	async function publicRooms(namespace, body, where) {
		const found = [...rooms.values()].filter((r) => r.namespace === namespace && !r.private && !r.test && !r.server && r.gameId === body.gameId && r.gameVersion === body.gameVersion && (body.mode === void 0 || r.mode.id === body.mode) && metaMatches(r.meta, where));
		const relay = await relayOf(found);
		return found.filter((r) => [void 0, "waiting"].includes(relay.get(r.roomId)?.phase)).map((room) => {
			const hostPid = relay.get(room.roomId)?.hostPid;
			return {
				room,
				roomId: room.roomId,
				players: live(room),
				capacity: room.capacity,
				createdAt: room.createdAt,
				hostPid: typeof hostPid === "string" ? hostPid : null
			};
		}).sort(listingOrder);
	}
	async function closeRoom(room, reason) {
		rooms.delete(room.roomId);
		next.delete(room.roomId);
		await room.host.session.closeRoom(room.roomId, reason).catch(() => {});
		room.host.control.forgetRoom(room.roomId);
	}
	async function openRoom(namespace, body, how) {
		if (!isText(body.gameId) || !isText(body.gameVersion)) return refuse(400, "BAD_REQUEST", "gameId and gameVersion are required");
		const capacity = capacityOf(body);
		const mode = relayMode(body, capacity);
		const declared = body.modeSpec.start;
		if (declared !== void 0 && declared !== "host" && declared !== "auto") return refuse(400, "BAD_REQUEST", "modeSpec.start must be host or auto");
		const start = declared === "auto" ? "auto" : "host";
		if (how.server || start === "auto" || mode.architecture === "lockstep") mode.autoStart = true;
		const pending = [...opening.values()].reduce((a, b) => a + b, 0);
		if (o.maxRooms !== void 0 && rooms.size + pending >= o.maxRooms) {
			o.say(`${o.name} holds at most ${o.maxRooms} rooms`);
			return refuse(503, "ROOMS_FULL", `at most ${o.maxRooms} rooms`);
		}
		if (maxRoomsPerGame !== void 0 && [...rooms.values()].filter((r) => r.namespace === namespace && r.gameId === body.gameId).length >= maxRoomsPerGame) {
			o.say(`${o.name} holds at most ${maxRoomsPerGame} rooms of one game`);
			return refuse(503, "ROOMS_FULL", `at most ${maxRoomsPerGame} rooms of one game`);
		}
		const key = `${namespace ?? ""}\n${body.gameId}\n${body.gameVersion}`;
		opening.set(key, (opening.get(key) ?? 0) + 1);
		try {
			const host = await hostFor(key, namespace, body.gameId, body.gameVersion);
			const roomId = `r_${randomBytes(8).toString("hex")}`;
			const placed = host.control.placeRoom(roomId, { capacity });
			if (how.server) serverSpecs.set(roomId, how.server);
			const opened = await host.session.request("room.open", {
				roomId,
				roomEpoch: placed.roomEpoch,
				capacity,
				mode,
				...how.hostPid ? { hostPid: how.hostPid } : {}
			});
			serverSpecs.delete(roomId);
			if (opened.ok !== true) return refuse(409, "ROOM_ERROR", `the host didn't open the room: ${String(opened.code)}`);
			const room = {
				roomId,
				roomEpoch: placed.roomEpoch,
				code: how.server ? void 0 : newCode(),
				namespace,
				gameId: body.gameId,
				gameVersion: body.gameVersion,
				mode,
				capacity,
				private: how.private,
				test: how.test,
				hostPid: how.hostPid,
				meta: how.meta ?? {},
				start,
				createdAt: Date.now(),
				seats: new Map(),
				watchers: new Set(),
				kicked: new Set(),
				host,
				sockets: 0,
				idleSince: Date.now(),
				egress: new Map()
			};
			rooms.set(roomId, room);
			return room;
		} finally {
			const left = (opening.get(key) ?? 1) - 1;
			if (left > 0) opening.set(key, left);
			else opening.delete(key);
		}
	}
	async function reserve(namespace, body) {
		relayMode(body, capacityOf(body));
		if (!isText(body.pid, 64) || !isText(body.jti) || !Number.isSafeInteger(body.exp)) return refuse(400, "BAD_REQUEST", "pid, jti and exp are required");
		if (body.intent === "server") return reserveServer(namespace, body);
		let room;
		if (typeof body.roomId === "string") room = roomIn(namespace, { roomId: body.roomId });
		else if (typeof body.code === "string") room = roomIn(namespace, { code: body.code });
		else if (body.intent === "quick") {
			const where = metaOf(body.where);
			room = (await publicRooms(namespace, body, where)).find((r) => r.players < r.capacity)?.room;
			if (!room) room = await openRoom(namespace, body, {
				private: false,
				test: body.test === true,
				hostPid: null,
				meta: where
			});
		}
		if (!room || room.gameId !== body.gameId) return [409, { code: "ROOM_NOT_FOUND" }];
		if (room.gameVersion !== body.gameVersion) return [409, {
			code: "VERSION_MISMATCH",
			gameVersion: room.gameVersion
		}];
		if (room.kicked.has(body.pid)) return [409, { code: "KICKED" }];
		const watching = room.seats.has(body.pid) ? room.watchers.has(body.pid) : body.intent === "spectate";
		if (!room.seats.has(body.pid) && live(room, watching) >= (watching ? room.mode.spectators : room.capacity)) return [409, { code: "ROOM_FULL" }];
		if (room.server) return [409, { code: "ROOM_NOT_FOUND" }];
		return seat(room, body, {}, watching);
	}
	function seat(room, body, extra = {}, watching = false) {
		const seat = room.host.control.reserve({
			roomId: room.roomId,
			pid: body.pid,
			jti: body.jti,
			exp: body.exp
		});
		room.seats.set(body.pid, seat.seatId);
		room.idleSince = Date.now();
		if (isText(body.principal)) {
			const ipKey = body.guest === true && isText(body.ipKey) ? body.ipKey : null;
			room.egress.set(seat.seatId, {
				principal: body.principal,
				ipKey,
				bytes: room.egress.get(seat.seatId)?.bytes ?? 0
			});
		}
		if (watching) room.watchers.add(body.pid);
		else room.watchers.delete(body.pid);
		return [200, {
			roomId: room.roomId,
			roomEpoch: room.roomEpoch,
			seatId: seat.seatId,
			policyEpoch: 1,
			rejoin: seat.rejoin,
			...extra
		}];
	}
	function serversOf(body) {
		const spec = body.servers;
		if (!(typeof spec === "object" && spec !== null && Array.isArray(spec.list) && Number.isSafeInteger(spec.stateVersion) && isText(spec.mode) && spec.list.every((s) => typeof s === "object" && s !== null && isText(s.id, 32) && Number.isSafeInteger(s.maxPlayers)))) return refuse(400, "BAD_REQUEST", "servers (the manifest's) is required");
		return spec;
	}
	function serverState(namespace, gameId, id, spec) {
		const key = `${namespace ?? ""}\n${gameId}\n${id}`;
		let state = servers.get(key);
		if (!state) {
			state = {
				key,
				namespace,
				gameId,
				id,
				store: new ServerStore(dataDir(), namespace, gameId, id, storeUsage()),
				epoch: 0,
				dirty: false,
				lastSaveAt: 0,
				emptySince: void 0,
				sleepAfterMs: 0,
				drainMs: 0,
				wakes: [],
				kicked: new Set()
			};
			servers.set(key, state);
		}
		state.sleepAfterMs = o.sleepAfterMs ?? (spec.sleepAfterMinutes ?? 10) * minuteMs;
		state.drainMs = (spec.drainMinutes ?? 30) * minuteMs;
		return state;
	}
	function serverStatus(state) {
		return !state?.room ? "asleep" : state.updating ? "updating" : "awake";
	}
	async function reserveServer(namespace, body) {
		if (!isText(body.gameId) || !isText(body.gameVersion)) return refuse(400, "BAD_REQUEST", "gameId and gameVersion are required");
		const spec = serversOf(body);
		const entry = spec.list.find((s) => s.id === body.serverId);
		if (!entry) return [409, { code: "ROOM_NOT_FOUND" }];
		const state = serverState(namespace, body.gameId, entry.id, spec);
		if (state.kicked.has(body.pid)) return [409, { code: "KICKED" }];
		if (state.updating) return [409, {
			code: "SERVER_ASLEEP_RETRY",
			reason: "updating",
			retryAfterMs: Math.max(1, state.updating.drainAt - Date.now())
		}];
		if (state.room && state.room.gameVersion !== body.gameVersion) return [409, {
			code: "VERSION_MISMATCH",
			gameVersion: state.room.gameVersion
		}];
		let room = state.room;
		if (!room) {
			if (!state.waking) {
				const now = Date.now();
				state.wakes = state.wakes.filter((t) => now - t < WAKE_WINDOW_MS);
				if (state.wakes.length >= WAKES_PER_MINUTE) return [429, {
					code: "RATE_LIMITED",
					retryAfterMs: Math.max(1, state.wakes[0] + WAKE_WINDOW_MS - now)
				}];
				const full = storeUsage()?.full(namespace, body.gameId);
				if (full && state.store.read() === void 0) {
					o.say(JSON.stringify({
						event: "mp_store_full",
						scope: full,
						gameId: body.gameId
					}));
					return [409, {
						code: "NO_REGION",
						reason: "storage",
						retryAfterMs: 36e5
					}];
				}
				state.wakes.push(now);
				state.waking = wake(state, namespace, body, spec, entry.maxPlayers);
				state.waking.then(() => state.waking = void 0, () => state.waking = void 0);
			}
			room = await state.waking;
		}
		if (!room.seats.has(body.pid) && live(room) >= room.capacity) return [409, { code: "ROOM_FULL" }];
		return seat(room, body, { server: state.id });
	}
	async function wake(state, namespace, body, spec, capacity) {
		const { snapshot, epoch } = state.store.claim();
		let migrate;
		if (snapshot && snapshot.stateVersion !== spec.stateVersion) {
			state.store.backup(snapshot);
			migrate = {
				from: snapshot.stateVersion,
				shared: snapshot.shared
			};
		}
		const mines = new Map();
		for (const [pid, mine] of Object.entries(snapshot?.mine ?? {})) mines.set(pid, {
			v: snapshot.mineVersions?.[pid] ?? snapshot.stateVersion,
			mine
		});
		const relay = {
			id: state.id,
			stateVersion: spec.stateVersion,
			shared: migrate ? {} : snapshot?.shared ?? {},
			mines,
			maxAbsentMines: MAX_ABSENT_MINES,
			...migrate ? { migrate } : {},
			decideMs: MIGRATE_DECIDE_MS,
			changed: () => {
				state.dirty = true;
			},
			attach: (handle) => {
				state.handle = handle;
			}
		};
		const room = await openRoom(namespace, {
			...body,
			capacity
		}, {
			private: false,
			test: false,
			hostPid: null,
			server: relay
		});
		room.server = state;
		state.room = room;
		state.relay = relay;
		state.epoch = epoch;
		state.dirty = false;
		state.lastSaveAt = Date.now();
		state.emptySince = Date.now();
		state.updating = void 0;
		o.say(`woke server ${state.id} of game ${state.gameId} on version ${room.gameVersion}`);
		return room;
	}
	function snapshotOf(state) {
		if (!state.handle || !state.relay) return void 0;
		const now = state.handle.snapshot();
		if (now.migrating) return void 0;
		const mine = {};
		const mineVersions = {};
		for (const [pid, kept] of state.relay.mines) {
			mine[pid] = kept.mine;
			mineVersions[pid] = kept.v;
		}
		return {
			stateVersion: state.relay.stateVersion,
			shared: now.shared,
			mine,
			mineVersions,
			epoch: state.epoch
		};
	}
	function save(state) {
		const snapshot = snapshotOf(state);
		state.lastSaveAt = Date.now();
		if (!snapshot) return true;
		let saved;
		try {
			saved = state.store.save(snapshot);
		} catch (error) {
			o.say(`saving server ${state.id}: ${error instanceof Error ? error.message : String(error)}`);
			return true;
		}
		if (!saved) {
			o.say(`server ${state.id} of game ${state.gameId} was woken elsewhere; closing its room here`);
			sleep(state, "stale_epoch", false);
			return false;
		}
		state.dirty = false;
		state.handle?.tell({
			event: "saved",
			at: Date.now()
		});
		return true;
	}
	async function sleep(state, reason, saveFirst = true) {
		const room = state.room;
		if (!room) return;
		if (saveFirst && !save(state)) return;
		if (reason === "updated") state.handle?.left("updated");
		state.room = void 0;
		state.handle = void 0;
		state.relay = void 0;
		state.updating = void 0;
		await closeRoom(room, reason);
	}
	async function startUpdating(state) {
		if (!state.room) return;
		if (!state.updating) {
			state.updating = {
				drainAt: Date.now() + state.drainMs,
				warned: false
			};
			state.handle?.tell({
				event: "updating",
				inMs: state.drainMs
			});
		}
		if (!playing(state.room)) await sleep(state, "updated");
	}
	let ticking = false;
	async function tickServers() {
		if (ticking || stopping) return;
		ticking = true;
		try {
			const now = Date.now();
			for (const state of servers.values()) {
				const room = state.room;
				if (!room) continue;
				if (playing(room)) state.emptySince = void 0;
				else state.emptySince ??= now;
				if (state.updating) {
					if (!playing(room) || now >= state.updating.drainAt) await sleep(state, "updated");
					else if (!state.updating.warned && now >= state.updating.drainAt - DRAIN_WARNING_MINUTES * minuteMs) {
						state.updating.warned = true;
						state.handle?.tell({
							event: "updating",
							inMs: Math.max(0, state.updating.drainAt - now)
						});
					}
				} else if (state.emptySince !== void 0 && now - state.emptySince >= state.sleepAfterMs) await sleep(state, "asleep");
				else if (state.dirty && now - state.lastSaveAt >= saveEveryMs) save(state);
			}
		} finally {
			ticking = false;
		}
	}
	const serverTicker = setInterval(() => void tickServers(), SERVER_TICK_MS);
	serverTicker.unref();
	async function answer(op, namespace, body) {
		if (SEATING.has(op)) {
			const refused = gate(op, body, namespace);
			if (refused) return refused;
		}
		switch (op) {
			case "rooms/open": {
				const isPrivate = body.private !== false;
				const hostPid = isText(body.hostPid, 64) ? body.hostPid : null;
				const meta = isPrivate ? {} : metaOf(body.meta);
				if (!isPrivate && hostPid !== null && body.test !== true) {
					const refused = await oneOpenRoom(namespace, body.gameId, hostPid);
					if (refused) return refused;
				}
				const room = await openRoom(namespace, body, {
					private: isPrivate,
					test: body.test === true,
					hostPid,
					meta
				});
				return [200, {
					roomId: room.roomId,
					roomEpoch: room.roomEpoch,
					code: room.code
				}];
			}
			case "rooms/list": {
				const limit = body.limit ?? 50;
				if (!Number.isSafeInteger(limit) || limit < 1 || limit > 50) return refuse(400, "BAD_REQUEST", "limit must be 1–50");
				const where = checkMeta(body.where ?? {});
				if (!where.ok) return refuse(400, "BAD_REQUEST", "where follows meta's rules");
				return [200, { rooms: (await publicRooms(namespace, body, where.meta)).filter((r) => r.players >= 1).slice(0, limit).map(({ room, players, hostPid }) => ({
					code: room.code,
					mode: room.mode.id,
					players,
					maxPlayers: room.capacity,
					meta: room.meta,
					region: o.region,
					phase: "waiting",
					full: players >= room.capacity,
					start: room.start,
					hostPid
				})) }];
			}
			case "rooms/meta":
			case "rooms/access": {
				const room = roomIn(namespace, { roomId: body.roomId });
				if (!room) return [409, { code: "ROOM_NOT_FOUND" }];
				if (op === "rooms/access" && body.access !== "public" && body.access !== "private") return refuse(400, "BAD_REQUEST", "access must be public or private");
				const meta = op === "rooms/meta" ? metaOf(body.meta ?? null) : void 0;
				const host = await currentHost(room);
				if (host === null || body.byPid !== host) return [409, { code: "HOST_ONLY" }];
				if (op === "rooms/access" && body.access === "public" && room.private && !room.test) {
					const refused = await oneOpenRoom(namespace, room.gameId, host, room);
					if (refused) return refused;
				}
				if (meta) room.meta = meta;
				else room.private = body.access === "private";
				return [200, meta ? { meta } : { access: body.access }];
			}
			case "rooms/next": {
				const old = roomIn(namespace, { roomId: body.oldRoomId });
				if (!old?.private || old.gameId !== body.gameId || !isText(body.pid, 64) || !old.seats.has(body.pid)) return [403, { code: "NOT_ALLOWED" }];
				let placed = next.get(old.roomId);
				if (!placed) {
					placed = openRoom(namespace, {
						gameId: old.gameId,
						gameVersion: body.gameVersion,
						mode: body.mode,
						capacity: old.capacity,
						modeSpec: body.modeSpec ?? old.mode
					}, {
						private: true,
						test: old.test,
						hostPid: body.pid
					});
					next.set(old.roomId, placed);
					placed.catch(() => next.delete(old.roomId));
				}
				const room = await placed;
				return [200, {
					roomId: room.roomId,
					roomEpoch: room.roomEpoch,
					code: room.code
				}];
			}
			case "rooms/lookup": {
				const room = roomIn(namespace, body.code !== void 0 ? { code: body.code } : { roomId: body.roomId });
				if (!room) return [409, { code: "ROOM_NOT_FOUND" }];
				return [200, {
					roomId: room.roomId,
					roomEpoch: room.roomEpoch,
					gameId: room.gameId,
					gameVersion: room.gameVersion,
					mode: room.mode.id,
					capacity: room.capacity,
					players: live(room),
					joinable: live(room) < room.capacity,
					test: room.test,
					hostPid: await currentHost(room),
					code: room.code,
					access: room.private ? "private" : "public",
					meta: room.meta,
					start: room.start
				}];
			}
			case "seats/reserve": return reserve(namespace, body);
			case "rooms/kick": {
				const room = roomIn(namespace, { roomId: body.roomId });
				if (!room) return [409, { code: "ROOM_NOT_FOUND" }];
				const seatId = room.seats.get(String(body.pid));
				if (room.server) {
					if (body.byOwner !== true || !seatId) return [409, { code: "NOT_ALLOWED" }];
					await room.host.session.kickSeat(room.roomId, seatId);
					if (body.ban === "server" || body.ban === "game") room.server.kicked.add(String(body.pid));
					room.seats.delete(String(body.pid));
					return [200, { kicked: true }];
				}
				if (body.ban !== void 0 && body.ban !== "room") return refuse(400, "BAD_REQUEST", "ban must be room");
				const host = await currentHost(room);
				if (host === null || body.byPid !== host) return [409, { code: "HOST_ONLY" }];
				if (body.pid === host || !seatId) return [409, { code: "NOT_ALLOWED" }];
				await room.host.session.kickSeat(room.roomId, seatId);
				if (body.ban === "room") room.kicked.add(String(body.pid));
				room.seats.delete(String(body.pid));
				return [200, { kicked: true }];
			}
			case "versions/publish":
				for (const state of servers.values()) {
					if (state.namespace !== namespace || state.gameId !== body.gameId || !state.room || state.room.gameVersion === body.gameVersion) continue;
					if (body.servers !== void 0) {
						const spec = serversOf(body);
						if (spec.list.some((s) => s.id === state.id)) serverState(namespace, state.gameId, state.id, spec);
					}
					await startUpdating(state);
				}
				return [200, { gameVersion: body.gameVersion }];
			case "servers/list":
				if (!isText(body.gameId)) return refuse(400, "BAD_REQUEST", "gameId is required");
				return [200, { servers: serversOf(body).list.map((entry) => {
					const state = servers.get(`${namespace ?? ""}\n${body.gameId}\n${entry.id}`);
					return {
						id: entry.id,
						name: entry.name,
						players: state?.room ? live(state.room) : 0,
						maxPlayers: entry.maxPlayers,
						region: entry.region ?? o.region,
						status: serverStatus(state),
						meta: {}
					};
				}) }];
			case "servers/backups":
				if (!isText(body.gameId) || !isText(body.serverId, 32)) return refuse(400, "BAD_REQUEST", "gameId and serverId are required");
				return [200, { backups: (servers.get(`${namespace ?? ""}\n${body.gameId}\n${body.serverId}`)?.store ?? new ServerStore(dataDir(), namespace, body.gameId, body.serverId, storeUsage())).backups().map((at) => ({ at })) }];
			case "servers/restore": {
				if (!isText(body.gameId) || !isText(body.serverId, 32) || !Number.isSafeInteger(body.at)) return refuse(400, "BAD_REQUEST", "gameId, serverId and at are required");
				const key = `${namespace ?? ""}\n${body.gameId}\n${body.serverId}`;
				const state = servers.get(key);
				const store = state?.store ?? new ServerStore(dataDir(), namespace, body.gameId, body.serverId, storeUsage());
				if (!store.backups().includes(body.at)) return [409, { code: "ROOM_NOT_FOUND" }];
				if (state?.room) {
					await sleep(state, "restored");
					let now;
					try {
						now = store.read();
					} catch {}
					if (now) store.backup(now);
				}
				store.restore(body.at);
				return [200, { restored: true }];
			}
			default: return [404, {
				code: "BAD_REQUEST",
				error: `${o.name} doesn't serve ${op}`
			}];
		}
	}
	const admin = {
		killed: new Set(),
		frozen: false
	};
	const purged = new Map();
	if (o.adminFile) {
		let saved;
		try {
			saved = JSON.parse(readFileSync(o.adminFile, "utf8"));
		} catch (error) {
			if (error.code !== "ENOENT") throw new Error("the operator's kills and freeze can't be read");
		}
		if (saved !== void 0) {
			if (!Array.isArray(saved.killed) || !saved.killed.every((id) => isText(id)) || typeof saved.frozen !== "boolean") throw new Error("the operator's kills and freeze have the wrong shape");
			for (const id of saved.killed) admin.killed.add(id);
			admin.frozen = saved.frozen;
		}
	}
	const saveAdmin = () => {
		if (o.adminFile) saveJson(o.adminFile, {
			killed: [...admin.killed],
			frozen: admin.frozen
		});
	};
	function gate(op, body, namespace) {
		if (admin.frozen) return [409, { code: "FROZEN" }];
		if (admin.killed.has(String(body.gameId))) return [409, { code: "MULTIPLAYER_OFF" }];
		if ((purged.get(String(body.gameId)) ?? 0) > Date.now()) return [409, { code: "MULTIPLAYER_OFF" }];
		const limited = o.admit?.();
		if (limited) return [409, {
			code: limited.code,
			retryAfterMs: limited.retryAfterMs,
			...limited.reason ? { reason: limited.reason } : {}
		}];
		if (o.gameEgressBytesPerDay !== void 0 && dayOf(`g:${namespace ?? ""}\n${String(body.gameId)}`) >= o.gameEgressBytesPerDay) return [409, {
			code: "NO_REGION",
			reason: "game-egress",
			retryAfterMs: Math.min(msToNextDay(), 36e5)
		}];
		if (op === "seats/reserve" && isText(body.principal) && accountPerDay !== void 0 && dayOf(`p:${body.principal}`) >= accountPerDay) return [429, {
			code: "ACCOUNT_EGRESS",
			retryAfterMs: msToNextDay()
		}];
		if (op === "seats/reserve" && isText(body.pid)) {
			const its = [...rooms.values()].filter((r) => liveSeat(r, body.pid));
			if (its.length >= MAX_ROOMS_PER_PID && !its.some((r) => r.roomId === body.roomId || r.code !== void 0 && r.code === body.code)) return [429, {
				code: "RATE_LIMITED",
				reason: "rooms-per-player"
			}];
		}
		if (op !== "seats/reserve" || !isText(body.principal)) return void 0;
		const waits = [overFor(`p:${body.principal}`, accountCap)];
		if (body.guest === true && isText(body.ipKey)) waits.push(overFor(`i:${body.ipKey}`, accountCap * GUEST_IP_CAP_FACTOR));
		const wait = Math.max(...waits);
		return wait > 0 ? [429, {
			code: "ACCOUNT_EGRESS",
			retryAfterMs: wait
		}] : void 0;
	}
	async function closeAll(reason, which = () => true) {
		for (const room of [...rooms.values()].filter(which)) if (room.server) await sleep(room.server, reason);
		else await closeRoom(room, reason);
	}
	const accountCap = o.accountEgress?.bytesPerWindow ?? 3e7;
	const accountWindowMs = o.accountEgress?.windowMs ?? 6e4;
	const charged = new Map();
	const accountPerDay = o.accountEgress?.bytesPerDay;
	let today = new Date().toISOString().slice(0, 10);
	let daily = new Map();
	const dayOf = (key) => {
		const now = new Date().toISOString().slice(0, 10);
		if (now !== today) {
			today = now;
			daily = new Map();
			gamesOver.clear();
		}
		return daily.get(key) ?? 0;
	};
	const gamesOver = new Set();
	const msToNextDay = () => {
		const d = new Date();
		return Math.max(1, Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1) - d.getTime());
	};
	const windowOf = (key, now = Date.now()) => {
		const entries = (charged.get(key) ?? []).filter((e) => e.at > now - accountWindowMs);
		if (entries.length) charged.set(key, entries);
		else charged.delete(key);
		return entries;
	};
	const sumOf = (key) => windowOf(key).reduce((n, e) => n + e.bytes, 0);
	function overFor(key, cap) {
		const entries = windowOf(key);
		let left = entries.reduce((n, e) => n + e.bytes, 0);
		if (left <= cap) return 0;
		for (const e of entries) {
			left -= e.bytes;
			if (left <= cap) return Math.max(1, e.at + accountWindowMs - Date.now());
		}
		return accountWindowMs;
	}
	let metering = false;
	async function meterAccounts() {
		if (metering || stopping) return;
		metering = true;
		try {
			const now = Date.now();
			for (const host of new Set([...rooms.values()].map((room) => room.host))) {
				const counts = (await host.session.status().catch(() => void 0))?.meter?.seatWireBytesOut ?? {};
				for (const room of rooms.values()) {
					if (room.host !== host) continue;
					for (const [seatId, seat] of room.egress) {
						const count = counts[seatId];
						if (!Number.isSafeInteger(count) || count <= seat.bytes) continue;
						const bytes = count - seat.bytes;
						seat.bytes = count;
						for (const key of [`p:${seat.principal}`, ...seat.ipKey ? [`i:${seat.ipKey}`] : []]) charged.set(key, [...windowOf(key, now), {
							at: now,
							bytes
						}]);
						for (const key of [`p:${seat.principal}`, `g:${room.namespace ?? ""}\n${room.gameId}`]) daily.set(key, dayOf(key) + bytes);
					}
				}
			}
			const liveSeats = () => [...rooms.values()].flatMap((room) => [...room.egress].filter(([seatId]) => {
				const state = room.host.control.seat(seatId)?.state;
				return state === "reserved" || state === "consumed" || state === "held";
			}).map(([seatId, seat]) => ({
				room,
				seatId,
				...seat
			})));
			const ending = new Set();
			if (accountPerDay !== void 0) {
				for (const [key, bytes] of daily) if (key.startsWith("p:") && bytes >= accountPerDay) ending.add(key.slice(2));
			}
			if (o.gameEgressBytesPerDay !== void 0) for (const [key, bytes] of daily) {
				if (!key.startsWith("g:") || bytes < o.gameEgressBytesPerDay || gamesOver.has(key)) continue;
				gamesOver.add(key);
				const [namespace, gameId] = key.slice(2).split("\n");
				o.say(JSON.stringify({
					event: "mp_game_egress",
					gameId,
					bytes
				}));
				await closeAll("budget", (r) => (r.namespace ?? "") === namespace && r.gameId === gameId);
			}
			for (const key of [...charged.keys()]) {
				if (key.startsWith("p:") && sumOf(key) > accountCap) ending.add(key.slice(2));
				if (key.startsWith("i:") && sumOf(key) > accountCap * GUEST_IP_CAP_FACTOR) {
					const guests = liveSeats().filter((s) => s.ipKey === key.slice(2)).map((s) => s.principal);
					const top = [...new Set(guests)].sort((a, b) => sumOf(`p:${b}`) - sumOf(`p:${a}`) || (a < b ? -1 : 1))[0];
					if (top !== void 0) ending.add(top);
				}
			}
			for (const { room, seatId, principal } of liveSeats()) {
				if (!ending.has(principal)) continue;
				room.host.control.kickSeatRecord(seatId);
				await room.host.session.request("seat.kick", {
					roomId: room.roomId,
					seatId,
					reason: "egress_limit"
				}).catch(() => {});
			}
			if (ending.size) o.say(JSON.stringify({
				event: "mp_account_egress",
				accounts: ending.size
			}));
		} finally {
			metering = false;
		}
	}
	const meter = setInterval(() => void meterAccounts(), o.accountEgress?.checkEveryMs ?? 5e3);
	meter.unref();
	const commands = new Map();
	async function adminAnswer(op, namespace, body) {
		const target = String(body.roomId ?? body.gameId ?? "") + (body.pid !== void 0 ? `/${String(body.pid)}` : "");
		const reads = op === "admin/rooms" || op === "admin/egress";
		if (!reads && !isText(body.commandId)) return refuse(400, "BAD_REQUEST", "commandId is required");
		const before = reads ? void 0 : commands.get(body.commandId);
		if (before) return before.op === op && before.target === target ? before.answer : [409, { code: "COMMAND_REUSED" }];
		const answer = await adminOp(op, namespace, body);
		o.say(JSON.stringify({
			event: "mp_admin",
			op,
			...reads ? {} : { commandId: body.commandId },
			target,
			status: answer[0],
			code: answer[1].code
		}));
		if (!reads && answer[0] !== 404) {
			commands.set(body.commandId, {
				op,
				target,
				answer
			});
			if (commands.size > COMMANDS_KEPT) commands.delete(commands.keys().next().value);
		}
		return answer;
	}
	async function adminOp(op, namespace, body) {
		const listing = (room) => ({
			roomId: room.roomId,
			gameId: room.gameId,
			gameVersion: room.gameVersion,
			mode: room.mode.id,
			region: o.region,
			startedAt: room.createdAt,
			players: live(room) + live(room, true),
			...room.server ? { server: room.server.id } : {}
		});
		switch (op) {
			case "admin/rooms":
				if (body.gameId !== void 0 && !isText(body.gameId)) return refuse(400, "BAD_REQUEST", "gameId");
				return [200, { rooms: [...rooms.values()].filter((r) => r.namespace === namespace && (body.gameId === void 0 || r.gameId === body.gameId)).map(listing) }];
			case "admin/rooms/inspect": {
				const room = roomIn(namespace, { roomId: body.roomId });
				if (!room) return [409, { code: "ROOM_NOT_FOUND" }];
				const seats = [...room.seats].filter(([pid]) => liveSeat(room, pid)).map(([pid, seatId]) => ({
					seatId,
					pid,
					role: room.watchers.has(pid) ? "spectator" : "player"
				}));
				return [200, { room: {
					...listing(room),
					seats
				} }];
			}
			case "admin/rooms/close": {
				const room = roomIn(namespace, { roomId: body.roomId });
				if (!room) return [409, { code: "ROOM_NOT_FOUND" }];
				await closeAll("room-closed", (r) => r === room);
				return [200, {}];
			}
			case "admin/rooms/kick": {
				const room = roomIn(namespace, { roomId: body.roomId });
				if (!room) return [409, { code: "ROOM_NOT_FOUND" }];
				const pid = String(body.pid);
				const seatId = room.seats.get(pid);
				if (!seatId || !liveSeat(room, pid)) return [409, { code: "UNKNOWN_SEAT" }];
				await room.host.session.kickSeat(room.roomId, seatId);
				(room.server?.kicked ?? room.kicked).add(pid);
				room.seats.delete(pid);
				return [200, {}];
			}
			case "admin/games/kill":
			case "admin/games/unkill":
				if (!isText(body.gameId)) return refuse(400, "BAD_REQUEST", "gameId is required");
				if (op === "admin/games/kill") admin.killed.add(body.gameId);
				else admin.killed.delete(body.gameId);
				saveAdmin();
				if (op === "admin/games/kill") await closeAll("disabled", (r) => r.gameId === body.gameId);
				return [200, {}];
			case "admin/games/purge": {
				if (!isText(body.gameId)) return refuse(400, "BAD_REQUEST", "gameId is required");
				const gameId = body.gameId;
				const now = Date.now();
				for (const [id, until] of purged) if (until <= now) purged.delete(id);
				purged.set(gameId, now + 36e5);
				const ours = [...servers.values()].filter((state) => state.gameId === gameId);
				await Promise.allSettled(ours.map((state) => state.waking));
				await closeAll("disabled", (r) => r.gameId === gameId);
				for (const [key, state] of servers) if (state.gameId === gameId && !state.room) servers.delete(key);
				return [200, { namespaces: o.data || ownData ? removeGame(dataDir(), gameId, storeUsage()) : 0 }];
			}
			case "admin/freeze":
			case "admin/unfreeze":
				admin.frozen = op === "admin/freeze";
				saveAdmin();
				if (admin.frozen) await closeAll("disabled");
				return [200, {}];
			case "admin/egress": return [200, {
				egress: o.egress?.() ?? null,
				accounts: {
					capBytes: accountCap,
					windowMs: accountWindowMs,
					guestAddressFactor: GUEST_IP_CAP_FACTOR
				}
			}];
			default: return [404, {
				code: "BAD_REQUEST",
				error: `${o.name} doesn't serve ${op}`
			}];
		}
	}
	const seen = new Map();
	function signed(raw, headers, auth) {
		const timestamp = String(headers["x-nf-mp-timestamp"] ?? "");
		const keyId = String(headers["x-nf-mp-key-id"] ?? "");
		const operator = auth.operatorKeys?.get(keyId);
		const key = operator ?? auth.keys.get(keyId);
		const as = operator !== void 0 ? "operator" : "platform";
		if (key === void 0 || !/^\d{1,12}$/.test(timestamp)) return false;
		const nowS = Math.floor(Date.now() / 1e3);
		if (Math.abs(nowS - Number(timestamp)) > SIGNATURE_SKEW_S) return false;
		const expected = Buffer.from(`v1=${createHmac("sha256", key).update(`${timestamp}.`).update(raw).digest("hex")}`);
		const given = Buffer.from(String(headers["x-nf-mp-signature"] ?? ""));
		if (given.length !== expected.length || !timingSafeEqual(given, expected)) return false;
		if (!auth.nonces) return as;
		const nonce = `${keyId}:${timestamp}:${given.toString("latin1")}`;
		if ((seen.get(nonce) ?? 0) >= nowS) return false;
		if (seen.size >= NONCE_CACHE_MAX) {
			for (const [k, until] of seen) if (until < nowS) seen.delete(k);
		}
		if (seen.size >= NONCE_CACHE_MAX) return "busy";
		seen.set(nonce, Number(timestamp) + SIGNATURE_SKEW_S);
		return as;
	}
	function serveControl(req, res, auth) {
		const body = [];
		let size = 0;
		req.on("data", (c) => {
			size += c.length;
			if (size <= MAX_BODY_BYTES$1) body.push(c);
		});
		req.on("end", async () => {
			const send = (status, value) => {
				res.writeHead(status, {
					"content-type": "application/json",
					"cache-control": "no-store"
				});
				res.end(JSON.stringify(value));
			};
			if (req.method !== "POST" || !String(req.url).startsWith("/v1/")) return send(404, { code: "BAD_REQUEST" });
			if (size > MAX_BODY_BYTES$1) return send(413, {
				code: "BAD_REQUEST",
				error: `the body is over ${MAX_BODY_BYTES$1} bytes`
			});
			const op = String(req.url).slice(4);
			const isAdmin = op.startsWith("admin/");
			if (isAdmin && !auth.operatorKeys) return send(404, { code: "BAD_REQUEST" });
			const raw = Buffer.concat(body);
			const verdict = signed(raw, req.headers, auth);
			if (verdict === "busy") return send(503, { code: "SERVER_ERROR" });
			if (!verdict) return req.headers["x-nf-mp-signature"] !== void 0 && auth.unauthorized?.(req, String(req.headers["x-nf-mp-key-id"] ?? "")) === true ? send(429, { code: "RATE_LIMITED" }) : send(401, { code: "NOT_ALLOWED" });
			if (verdict === "operator" !== isAdmin) return send(403, { code: "NOT_ALLOWED" });
			let parsed;
			try {
				parsed = JSON.parse(raw.toString("utf8"));
			} catch {
				return send(400, { code: "BAD_REQUEST" });
			}
			if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return send(400, { code: "BAD_REQUEST" });
			if (parsed.op !== op) return send(400, {
				code: "BAD_REQUEST",
				error: "op"
			});
			const namespace = auth.namespaceOf(parsed);
			if (namespace === void 0) return send(400, { code: "namespace" });
			if (stopping) return send(503, {
				code: "SERVER_ERROR",
				error: `${o.name} is stopping`
			});
			try {
				send(...await (isAdmin ? adminAnswer : answer)(op, namespace, parsed));
			} catch (error) {
				if (error instanceof Refusal) return send(error.status, error.body);
				o.say(`${op}: ${error instanceof Error ? error.message : String(error)}`);
				send(503, { code: "SERVER_ERROR" });
			}
		});
	}
	async function inspect(roomId, namespace = null) {
		const room = roomIn(namespace, { roomId });
		if (!room) return void 0;
		const live = (await room.host.session.status().catch(() => void 0))?.rooms?.find((each) => each.roomId === room.roomId);
		const seen = written.get(room.roomId);
		const world = room.server?.room === room ? room.server.handle?.snapshot().shared : void 0;
		return {
			roomId: room.roomId,
			code: room.code,
			mode: room.mode.id,
			...live?.phase ? { phase: live.phase } : {},
			...room.server ? {
				server: room.server.id,
				...world ? { world: structuredClone(world) } : {}
			} : {},
			seats: [...room.seats].map(([pid, seatId]) => {
				const mine = seen?.get(pid);
				return {
					pid,
					seatId,
					state: room.host.control.seat(seatId)?.state ?? "gone",
					got: Object.fromEntries(mine?.got ?? []),
					match: Object.fromEntries(mine?.match ?? []),
					...mine?.joined ? { joined: structuredClone(mine.joined) } : {},
					took: mine?.took ?? 0,
					...mine?.joinedAt !== void 0 ? { joinedAt: mine.joinedAt } : {},
					...mine?.relayedFirst !== void 0 ? { relayedFirst: mine.relayedFirst } : {},
					crossings: Object.fromEntries([...mine?.crossings ?? []].map(([from, crossing]) => [from, { ...crossing }]))
				};
			}),
			connections: live?.connections ?? 0,
			at: Date.now()
		};
	}
	async function ask(op, body, namespace = null) {
		if (stopping) return [503, {
			code: "SERVER_ERROR",
			error: `${o.name} is stopping`
		}];
		try {
			return await answer(op, namespace, {
				...body,
				op
			});
		} catch (error) {
			if (error instanceof Refusal) return [error.status, error.body];
			o.say(`${op}: ${error instanceof Error ? error.message : String(error)}`);
			return [503, { code: "SERVER_ERROR" }];
		}
	}
	async function route(path) {
		const match = LABEL_PATH_RE.exec(path);
		if (!match) return void 0;
		let roomId;
		try {
			roomId = decodeURIComponent(match[2]);
		} catch {
			return;
		}
		const room = rooms.get(roomId);
		if (room && room.host.label === match[1]) return {
			port: room.host.port,
			room
		};
		for (const started of hosts.values()) {
			const host = await started.catch(() => void 0);
			if (host?.label === match[1]) return { port: host.port };
		}
	}
	async function connect(path, socket, head, closed) {
		const target = await route(path);
		if (!target || stopping || socket.destroyed) return false;
		const { port, room } = target;
		if (room) room.sockets++;
		let ended = false;
		const upstream = createConnection(port, "127.0.0.1");
		piped.add(socket);
		piped.add(upstream);
		const both = () => {
			socket.destroy();
			upstream.destroy();
			if (ended) return;
			ended = true;
			piped.delete(socket);
			piped.delete(upstream);
			if (room) {
				room.sockets--;
				if (admitted(room)) room.idleSince = Date.now();
			}
			closed?.();
		};
		upstream.on("close", both);
		upstream.on("error", both);
		socket.on("close", both);
		socket.on("error", both);
		upstream.write(head);
		socket.pipe(upstream);
		upstream.pipe(socket);
		socket.resume();
		return true;
	}
	let reaping = false;
	async function reap() {
		if (reaping || stopping || o.roomIdleMs === void 0) return;
		reaping = true;
		try {
			const now = Date.now();
			for (const room of rooms.values()) {
				if (room.server) continue;
				if (playing(room)) room.idleSince = now;
				else if (now - room.idleSince >= o.roomIdleMs) await closeRoom(room, "idle");
			}
			const used = new Set([...rooms.values()].map((r) => r.host.key));
			for (const [key, started] of hosts) {
				if (used.has(key) || opening.has(key)) continue;
				const host = await started.catch(() => void 0);
				if (!host || hosts.get(key) !== started || opening.has(key) || [...rooms.values()].some((r) => r.host === host)) continue;
				hosts.delete(key);
				await host.stop().catch((error) => o.say(`stopping an idle host: ${error instanceof Error ? error.message : error}`));
			}
			const nowS = Math.floor(now / 1e3);
			for (const [k, until] of seen) if (until < nowS) seen.delete(k);
		} finally {
			reaping = false;
		}
	}
	const reaper = o.roomIdleMs === void 0 ? void 0 : setInterval(() => void reap(), REAP_EVERY_MS);
	reaper?.unref();
	async function stop() {
		if (stopping) return;
		stopping = true;
		if (reaper) clearInterval(reaper);
		clearInterval(serverTicker);
		clearInterval(meter);
		for (const state of servers.values()) if (state.room) save(state);
		const closing = Promise.all([...rooms.values()].map((room) => room.host.session.closeRoom(room.roomId, "room-closed").catch(() => {})));
		await Promise.race([closing, new Promise((done) => setTimeout(done, STOP_ROOMS_MS).unref())]);
		rooms.clear();
		for (const socket of piped) socket.destroy();
		await Promise.all([...hosts.values()].map((started) => started.then((host) => host.stop()).catch((error) => o.say(`stopping a host: ${error instanceof Error ? error.message : error}`))));
		if (ownData) rmSync(ownData, {
			recursive: true,
			force: true
		});
	}
	return {
		serveControl,
		ask,
		inspect,
		connect,
		closeAll,
		stop,
		get stopping() {
			return stopping;
		}
	};
}
function webEntryAt(bytes) {
	const text = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString("latin1");
	if (text.startsWith("þÿ") || text.startsWith("ÿþ")) return void 0;
	let at = text.startsWith("ï»¿") ? 3 : 0;
	for (;;) {
		at = after(space, text, at);
		const passed = text.startsWith("<!--", at) ? after(comment, text, at) : after(declaration, text, at);
		if (passed !== void 0) {
			at = passed;
			continue;
		}
		const tag = after(openTag, text, at);
		const end = tag === void 0 ? void 0 : tagEnd(text, tag);
		if (end === void 0) return at;
		if (text.slice(at + 1, at + 5).toLowerCase() === "head") return end;
		at = end;
	}
}
const space = /[\t\n\f\r ]*/y;
const comment = /<!--(?:-?>|[^]*?--!?>)/y;
const declaration = /<(?:[!?]|\/(?![a-z]))[^>]*>/iy;
const openTag = /<(?:html|head)(?=[\t\n\f\r />])/iy;
const between = /[\t\n\f\r /]*/y;
const attributeName = /=?[^\t\n\f\r />=]*/y;
const unquoted = /[^\t\n\f\r >]*/y;
function after(pattern, text, at) {
	pattern.lastIndex = at;
	return pattern.test(text) ? pattern.lastIndex : void 0;
}
function tagEnd(text, at) {
	for (;;) {
		at = after(between, text, at);
		if (at >= text.length) return void 0;
		if (text[at] === ">") return at + 1;
		at = after(space, text, after(attributeName, text, at));
		if (text[at] !== "=") continue;
		at = after(space, text, at + 1);
		if (text[at] === "\"" || text[at] === "'") {
			const end = text.indexOf(text[at], at + 1);
			if (end < 0) return void 0;
			at = end + 1;
		} else at = after(unquoted, text, at);
	}
}
const site = {
	roomScript: "(()=>{const hex=()=>{const r=new Uint8Array(16);crypto.getRandomValues(r);let s=\"\";for(const b of r)s+=(b<16?\"0\":\"\")+b.toString(16);return s};const nonce=hex();let id=hex();while(id===nonce)id=hex();const p=parent;let done;const ready=new Promise(resolve=>{done=resolve});globalThis.__nfRoom={ready};const take=e=>{const d=e.data;if(!e.isTrusted||e.source!==p||!d||typeof d!==\"object\"||d.type!==\"nf:room:port\"||d.nonce!==undefined||d.id!==id||!e.ports||!e.ports[0])return;removeEventListener(\"message\",take);done({port:e.ports[0],protocol:d.protocol,nonce})};addEventListener(\"message\",take);p.postMessage({type:\"nf:room:hello\",protocols:[1],path:location.pathname,nonce,id},\"*\")})()",
	csp: "sandbox allow-scripts allow-pointer-lock; default-src 'none'; script-src {base} 'unsafe-inline'; style-src {base} 'unsafe-inline'; connect-src {base}; img-src {base} data: blob:; media-src {base} blob:; font-src {base}; worker-src blob:; frame-src 'none'; object-src 'none'; manifest-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'",
	playerFrame: {
		"sandbox": "allow-scripts allow-pointer-lock",
		"allow": "fullscreen; autoplay; gamepad *",
		"name": "nimble-library"
	},
	pageScript: "(function() {\n	//#region app/lib/room-protocol.gen.ts\n	const ID_RE = /^[A-Za-z0-9_:-]{1,64}$/;\n	const PID_RE = /^[A-Z2-7]{1,22}$/;\n	const PROTO_KEYS = [\n		\"__proto__\",\n		\"constructor\",\n		\"prototype\"\n	];\n	function isObject$1(v) {\n		return typeof v === \"object\" && v !== null && !Array.isArray(v);\n	}\n	function isPlainObject(v) {\n		if (!isObject$1(v)) return false;\n		const proto = Object.getPrototypeOf(v);\n		return proto === Object.prototype || proto === null;\n	}\n	function isId(v) {\n		return typeof v === \"string\" && ID_RE.test(v);\n	}\n	function isPid(v) {\n		return typeof v === \"string\" && PID_RE.test(v);\n	}\n	function isInt(v, min = -Infinity, max = Infinity) {\n		return typeof v === \"number\" && Number.isInteger(v) && v >= min && v <= max;\n	}\n	function isFiniteNumber(v) {\n		return typeof v === \"number\" && Number.isFinite(v);\n	}\n	function charLength(s) {\n		let n = 0;\n		for (const _ of s) n++;\n		return n;\n	}\n	const encoder$1 = new TextEncoder();\n	function utf8Length(s) {\n		return encoder$1.encode(s).length;\n	}\n	function isArrayBuffer(v) {\n		return v instanceof ArrayBuffer || Object.prototype.toString.call(v) === \"[object ArrayBuffer]\";\n	}\n	const SUPPORTED_PROTOCOLS = [1];\n	const LIMITS = {\n		roomFrameCapBytes: 65536,\n		maxMessageBytes: 16384,\n		socialChunkBytes: 16384,\n		ghostMaxBytes: 65536,\n		snapshotMaxBytes: 262144,\n		maxMessagesPerSecond: 60,\n		maxInputHz: 60,\n		backpressureUnreliableBytes: 65536,\n		backpressureReliableBytes: 262144,\n		outboundQueueBytes: 262144,\n		heartbeatIntervalMs: 2e4,\n		pongDeadlineMs: 1e4,\n		reconnectMinMs: 250,\n		reconnectMaxMs: 1e4,\n		seatHeldMs: 12e4,\n		ticketLifetimeS: 60,\n		clockSkewS: 5,\n		reservationGraceS: 5,\n		maxReservationsPerPrincipal: 3,\n		paletteSize: 12,\n		requestTimeoutMs: 1e4\n	};\n	const ERROR_CODES = {\n		UNSUPPORTED_PROTOCOL: { retryable: false },\n		BAD_REQUEST: { retryable: false },\n		NOT_IN_ROOM: { retryable: false },\n		TOO_LARGE: { retryable: false },\n		RATE_LIMITED: { retryable: true },\n		BACKPRESSURE: { retryable: true },\n		HOST_ONLY: { retryable: false },\n		ROOM_NOT_FOUND: { retryable: false },\n		ROOM_FULL: { retryable: false },\n		ROOM_STARTED: { retryable: false },\n		VERSION_MISMATCH: { retryable: false },\n		MODE_UNKNOWN: { retryable: false },\n		SIGN_IN_REQUIRED: { retryable: false },\n		NOT_ALLOWED: { retryable: false },\n		MULTIPLAYER_OFF: { retryable: false },\n		GAME_BUDGET: { retryable: false },\n		NO_REGION: { retryable: true },\n		NETWORK: { retryable: true },\n		SERVER_ERROR: { retryable: true },\n		SCRIPT_ERROR: { retryable: false },\n		KICKED: { retryable: false },\n		TIMEOUT: { retryable: true },\n		ACCOUNT_EGRESS: { retryable: true },\n		BAD_META: { retryable: false },\n		SERVER_ASLEEP_RETRY: { retryable: true },\n		ALREADY_IN_ROOM: { retryable: false },\n		UNSUPPORTED: { retryable: false },\n		STATE_FULL: { retryable: false }\n	};\n	const CLOSE_CODES = {\n		1e3: {\n			reason: \"normal\",\n			reconnect: false,\n			backoff: false\n		},\n		1001: {\n			reason: \"going_away\",\n			reconnect: true,\n			backoff: false\n		},\n		1005: {\n			reason: \"no_status\",\n			reconnect: true,\n			backoff: false\n		},\n		1006: {\n			reason: \"abnormal\",\n			reconnect: true,\n			backoff: false\n		},\n		1009: {\n			reason: \"too_large\",\n			reconnect: false,\n			backoff: false\n		},\n		1011: {\n			reason: \"server_error\",\n			reconnect: true,\n			backoff: false\n		},\n		1012: {\n			reason: \"service_restart\",\n			reconnect: true,\n			backoff: false\n		},\n		1013: {\n			reason: \"try_again_later\",\n			reconnect: true,\n			backoff: true\n		},\n		4e3: {\n			reason: \"room_closed\",\n			reconnect: false,\n			backoff: false\n		},\n		4001: {\n			reason: \"ticket_refused\",\n			reconnect: false,\n			backoff: false\n		},\n		4003: {\n			reason: \"kicked\",\n			reconnect: false,\n			backoff: false\n		},\n		4008: {\n			reason: \"slow_reader\",\n			reconnect: true,\n			backoff: false\n		},\n		4009: {\n			reason: \"superseded\",\n			reconnect: false,\n			backoff: false\n		}\n	};\n	const FRAME_KIND = {\n		input: 1,\n		message: 2,\n		statePatch: 3,\n		snapshot: 4,\n		ack: 5\n	};\n	const FLAG_RELIABLE = 1;\n	const FLAG_LATEST_WINS = 2;\n	const FLAG_COMPRESSED = 4;\n	const FLAG_JSON = 8;\n	function bad(detail) {\n		return {\n			ok: false,\n			code: \"BAD_REQUEST\",\n			detail\n		};\n	}\n	function tooLarge(detail) {\n		return {\n			ok: false,\n			code: \"TOO_LARGE\",\n			detail\n		};\n	}\n	function view(bytes) {\n		return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);\n	}\n	function decodeFrame(bytes, options) {\n		const down = options.direction === \"down\";\n		const headerBytes = down ? 10 : 8;\n		if (bytes.length < headerBytes) return bad(\"shorter than the header\");\n		const dv = view(bytes);\n		const kind = bytes[0];\n		const flags = bytes[1];\n		const channel = dv.getUint16(2, true);\n		const seq = dv.getUint32(4, true);\n		if (kind < 1 || kind > 5) return bad(\"unknown kind\");\n		if (flags & ~(7 | (down ? FLAG_JSON : 0))) return bad(\"unknown flag bit\");\n		const json = (flags & FLAG_JSON) !== 0;\n		if (json && kind !== FRAME_KIND.message && kind !== FRAME_KIND.snapshot) return bad(\"only down kinds 2 and 4 carry JSON\");\n		const reliable = (flags & FLAG_RELIABLE) !== 0;\n		const latestWins = (flags & FLAG_LATEST_WINS) !== 0;\n		if (reliable && latestWins) return bad(\"reliable and latest-wins together\");\n		if (reliable && seq === 0) return bad(\"reliable frames start at seq 1\");\n		if (!reliable && seq !== 0) return bad(\"unreliable frames carry seq 0\");\n		if (!down && kind === FRAME_KIND.snapshot) return bad(\"snapshots only travel down\");\n		if (!down && kind !== FRAME_KIND.ack && channel === 0) return bad(\"channel 0 is reserved\");\n		if (kind === FRAME_KIND.ack && channel !== 0) return bad(\"acks travel on channel 0\");\n		if (bytes.length > LIMITS.roomFrameCapBytes) return tooLarge(\"over the 64 KiB frame cap\");\n		const payloadLength = bytes.length - headerBytes;\n		if (!down && payloadLength > (options.maxMessageBytes ?? LIMITS.maxMessageBytes)) return tooLarge(\"over maxMessageBytes\");\n		const frame = {\n			kind,\n			reliable,\n			latestWins,\n			compressed: (flags & FLAG_COMPRESSED) !== 0,\n			json,\n			channel,\n			seq,\n			payload: bytes.subarray(headerBytes)\n		};\n		if (down) frame.from = dv.getUint16(8, true);\n		return {\n			ok: true,\n			frame\n		};\n	}\n	function encodeBatch(frames, options) {\n		const cap = options?.cap ?? LIMITS.roomFrameCapBytes;\n		const groups = [];\n		let current = [];\n		let size = 0;\n		for (const f of frames) {\n			const record = 4 + f.length;\n			if (record > cap) return tooLarge(\"one frame is over the cap\");\n			if (size + record > cap) {\n				groups.push(current);\n				current = [];\n				size = 0;\n			}\n			current.push(f);\n			size += record;\n		}\n		if (current.length) groups.push(current);\n		return {\n			ok: true,\n			messages: groups.map((group) => {\n				const out = new Uint8Array(group.reduce((n, f) => n + 4 + f.length, 0));\n				const dv = view(out);\n				let at = 0;\n				for (const f of group) {\n					dv.setUint32(at, f.length, true);\n					out.set(f, at + 4);\n					at += 4 + f.length;\n				}\n				return out;\n			})\n		};\n	}\n	function decodeBatch(message, options) {\n		const cap = options?.cap ?? LIMITS.roomFrameCapBytes;\n		if (message.length > cap) return tooLarge(\"message over the cap\");\n		if (message.length === 0) return bad(\"empty message\");\n		const dv = view(message);\n		const frames = [];\n		let at = 0;\n		while (at < message.length) {\n			if (at + 4 > message.length) return bad(\"truncated length\");\n			const length = dv.getUint32(at, true);\n			if (length === 0) return bad(\"zero-length record\");\n			if (at + 4 + length > message.length) return bad(\"truncated record\");\n			frames.push(message.subarray(at + 4, at + 4 + length));\n			at += 4 + length;\n		}\n		return {\n			ok: true,\n			frames\n		};\n	}\n	function decodeText(text, options) {\n		const cap = options?.cap ?? LIMITS.roomFrameCapBytes;\n		if (text.length * 3 > cap && utf8Length(text) > cap) return tooLarge(\"text message over the cap\");\n		let msg;\n		try {\n			msg = JSON.parse(text);\n		} catch {\n			return bad(\"not JSON\");\n		}\n		if (!isObject$1(msg)) return bad(\"not a JSON object\");\n		return {\n			ok: true,\n			msg\n		};\n	}\n	function closeReason(code) {\n		const known = Number.isInteger(code) && Object.hasOwn(CLOSE_CODES, code) ? CLOSE_CODES[code] : void 0;\n		return known ? { ...known } : {\n			reason: \"unknown\",\n			reconnect: false,\n			backoff: false\n		};\n	}\n	const NONCE_RE = /^[0-9a-f]{32}$/;\n	const REQUEST_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;\n	const EVENT_RE = /^[A-Za-z0-9_:-]{1,32}$/;\n	const SDK_RE = /^[A-Za-z0-9_.-]{1,32}\\/[0-9]{1,6}\\.[0-9]{1,6}\\.[0-9]{1,6}$/;\n	const MAX_HELLO_PROTOCOLS = 16;\n	function acceptHello(msg, options) {\n		const supported = options?.supported ?? SUPPORTED_PROTOCOLS;\n		if (!isObject$1(msg) || msg.type !== \"nf:room:hello\" || !Array.isArray(msg.protocols) || msg.protocols.length === 0 || msg.protocols.length > MAX_HELLO_PROTOCOLS || !msg.protocols.every((p) => isInt(p, 1)) || typeof msg.path !== \"string\" || typeof msg.nonce !== \"string\" || !NONCE_RE.test(msg.nonce) || typeof msg.id !== \"string\" || !NONCE_RE.test(msg.id) || msg.id === msg.nonce) return {\n			ok: false,\n			code: \"BAD_REQUEST\",\n			detail: \"malformed hello\"\n		};\n		const common = msg.protocols.filter((p) => supported.includes(p));\n		if (common.length === 0) return {\n			ok: false,\n			code: \"UNSUPPORTED_PROTOCOL\"\n		};\n		return {\n			ok: true,\n			protocol: Math.max(...common)\n		};\n	}\n	const req = (check) => [check];\n	const opt = (check) => [check, true];\n	const oneOf = (...values) => (v) => values.includes(v);\n	const bool = (v) => typeof v === \"boolean\";\n	const finite = isFiniteNumber;\n	const int = (min = -Infinity, max = Infinity) => (v) => isInt(v, min, max);\n	const id = isId;\n	const pid = isPid;\n	const string = (v) => typeof v === \"string\";\n	const any = (v) => v !== void 0;\n	const plainObject = isObject$1;\n	const arrayOf = (check) => (v) => Array.isArray(v) && v.every(check);\n	const shape = (fields) => (v) => isObject$1(v) && fieldsOk(v, fields);\n	function fieldsOk(msg, fields) {\n		for (const [name, [check, optional]] of Object.entries(fields)) {\n			const v = msg[name];\n			if (v === void 0) {\n				if (!optional) return false;\n			} else if (!check(v)) return false;\n		}\n		return true;\n	}\n	const scope = oneOf(\"global\", \"friends\", \"week\", \"around\", \"today\");\n	const count = int(1, 100);\n	const playerCard = shape({\n		pid: req(pid),\n		slot: req(int(0, 65534)),\n		name: req((v) => typeof v === \"string\" && charLength(v) >= 1 && charLength(v) <= 32),\n		color: req(int(0, LIMITS.paletteSize - 1)),\n		you: req(bool),\n		guest: req(bool),\n		host: opt(bool),\n		spectator: opt(bool),\n		avatar: opt(string),\n		ready: opt(bool),\n		rttMs: opt(int(0, 1e4))\n	});\n	const positive = int(1);\n	const u32 = int(0, 4294967295);\n	const roomTime = int(0, Number.MAX_SAFE_INTEGER);\n	const players = int(1, 1e4);\n	const timerName = (v) => typeof v === \"string\" && EVENT_RE.test(v);\n	const spectatorCount = int(0, 50);\n	const MAX_RESULTS = 64;\n	const matchResult = shape({\n		pid: req(pid),\n		rank: req(players),\n		score: opt(finite),\n		team: opt((v) => isInt(v, 0, 63) || isId(v))\n	});\n	const safeKeys = (v) => isPlainObject(v) && !Object.keys(v).some((k) => PROTO_KEYS.includes(k));\n	const revs = (v) => safeKeys(v) && Object.values(v).every((r) => isInt(r, 0, Number.MAX_SAFE_INTEGER));\n	const SERVER_ID_RE$1 = /^[a-z0-9-]{1,32}$/;\n	const isServerId = (v) => typeof v === \"string\" && SERVER_ID_RE$1.test(v);\n	const stateVersion = int(0, Number.MAX_SAFE_INTEGER);\n	const serverInfo = shape({\n		id: req(isServerId),\n		stateVersion: req(stateVersion),\n		mineVersion: opt(shape({\n			from: req(stateVersion),\n			to: req(stateVersion)\n		}))\n	});\n	const DOWN_SERVER = {\n		saved: { at: req(roomTime) },\n		updating: { inMs: req(int(0)) },\n		migrate: {\n			from: req(stateVersion),\n			to: req(stateVersion),\n			shared: req(safeKeys),\n			mine: req(safeKeys)\n		}\n	};\n	const SERVER_DECIDE_MAX_BYTES = 32768;\n	const UP = {\n		\"nf:room:init\": {\n			sdk: req((v) => typeof v === \"string\" && SDK_RE.test(v)),\n			nonce: opt((v) => typeof v === \"string\" && NONCE_RE.test(v)),\n			wants: opt(shape({\n				chatBubbles: opt(bool),\n				results: opt(bool)\n			}))\n		},\n		\"nf:room:lobby\": {\n			mode: opt(id),\n			view: opt(oneOf(\"home\", \"quick\", \"create\", \"join\"))\n		},\n		\"nf:room:quickplay\": { mode: req(id) },\n		\"nf:room:ready\": { ready: req(bool) },\n		\"nf:room:start\": { cancel: opt(bool) },\n		\"nf:room:readyCheck\": {},\n		\"nf:room:leave\": {},\n		\"nf:room:resync\": {},\n		\"nf:room:state\": {\n			scope: req(oneOf(\"shared\", \"mine\")),\n			patch: req(safeKeys),\n			hostOnly: opt(bool),\n			ifRev: opt(revs)\n		},\n		\"nf:room:timer\": {\n			name: req(timerName),\n			seconds: req((v) => isFiniteNumber(v) && v > 0 && v <= 86400)\n		},\n		\"nf:room:checksum\": {\n			frame: req(u32),\n			value: req(u32)\n		},\n		\"nf:room:send\": {\n			event: req((v) => typeof v === \"string\" && EVENT_RE.test(v)),\n			data: req(any),\n			to: opt(arrayOf(pid))\n		},\n		\"nf:room:emote\": { id: req(id) },\n		\"nf:room:result\": { standings: req(arrayOf(shape({\n			pid: req(pid),\n			rank: req(int(1)),\n			score: opt(finite)\n		}))) },\n		\"nf:room:ticket\": {},\n		\"nf:room:ping\": { t: req(finite) },\n		\"nf:room:server\": {\n			decision: req(oneOf(\"keep\", \"reset\")),\n			shared: opt(safeKeys)\n		},\n		\"nf:room:log\": {\n			level: req(oneOf(\"debug\", \"info\", \"warn\", \"error\")),\n			text: req((v) => typeof v === \"string\" && v.length <= 2048 && charLength(v) <= 1024)\n		},\n		\"nf:social:submit\": {\n			board: req(id),\n			score: req(finite),\n			meta: opt(any)\n		},\n		\"nf:social:leaderboard\": {\n			board: req(id),\n			scope: req(scope),\n			count: req(count)\n		},\n		\"nf:social:show\": { board: req(id) },\n		\"nf:social:ghost:save\": {\n			track: req(id),\n			score: req(finite),\n			size: req(positive)\n		},\n		\"nf:social:ghosts\": {\n			track: req(id),\n			scope: req(scope),\n			count: req(count)\n		},\n		\"nf:social:counter:add\": {\n			counter: req(id),\n			delta: req(int())\n		},\n		\"nf:social:counter\": { counter: req(id) },\n		\"nf:social:gift:send\": {\n			to: req(pid),\n			kind: req(id),\n			amount: req(positive)\n		},\n		\"nf:social:gifts\": {},\n		\"nf:social:gift:claim\": { id: req(id) },\n		\"nf:social:snapshot:publish\": {\n			slot: req(id),\n			size: req(positive)\n		},\n		\"nf:social:snapshot\": {\n			pid: req(pid),\n			slot: req(id)\n		},\n		\"nf:social:friends\": {},\n		\"nf:social:chunk\": {\n			index: req(int(0)),\n			last: req(bool),\n			bytes: req(isArrayBuffer)\n		}\n	};\n	const DOWN = {\n		\"nf:room:welcome\": {\n			you: req(playerCard),\n			limits: req(shape({\n				maxMessageBytes: req(positive),\n				maxMessagesPerSecond: req(positive),\n				maxInputHz: req(positive),\n				tickHz: req(positive),\n				maxPlayers: req(positive)\n			})),\n			features: req(shape({\n				chatBubbles: req(bool),\n				emotes: req(arrayOf(string)),\n				spectating: req(bool)\n			})),\n			transport: req(oneOf(\"bridge\", \"direct\"))\n		},\n		\"nf:room:status\": {\n			state: req(oneOf(\"idle\", \"lobby\", \"matching\", \"waiting\", \"connecting\", \"joined\", \"reconnecting\", \"ended\")),\n			detail: opt(plainObject)\n		},\n		\"nf:room:joined\": {\n			room: req(shape({\n				id: req(id),\n				mode: req(id),\n				region: req(id),\n				spectator: req(bool),\n				tier: opt(int(0)),\n				hostPid: opt(pid)\n			})),\n			you: req(shape({\n				pid: req(pid),\n				seat: req(int(0)),\n				team: opt((v) => isInt(v, 0) || isId(v))\n			})),\n			players: req(arrayOf(playerCard)),\n			serverTime: req(finite),\n			shared: opt(safeKeys),\n			revs: opt(revs),\n			states: opt((v) => isPlainObject(v) && Object.entries(v).every(([k, s]) => isPid(k) && safeKeys(s))),\n			private: opt(any),\n			server: opt(serverInfo)\n		},\n		\"nf:room:server\": { event: req(oneOf(\"saved\", \"updating\", \"migrate\")) },\n		\"nf:room:state\": { scope: req(oneOf(\"shared\", \"player\", \"private\")) },\n		\"nf:room:applied\": {\n			ok: req(bool),\n			code: opt(id),\n			revs: opt(revs)\n		},\n		\"nf:room:timer\": { name: req(timerName) },\n		\"nf:room:desync\": { frame: req(u32) },\n		\"nf:room:spectators\": { count: req(spectatorCount) },\n		\"nf:room:player\": {\n			event: req(oneOf(\"join\", \"leave\", \"update\")),\n			player: req(playerCard),\n			reason: opt(oneOf(\"left\", \"disconnected\", \"kicked\", \"timeout\"))\n		},\n		\"nf:room:host\": { pid: req(pid) },\n		\"nf:room:readyCheck\": {\n			from: req(pid),\n			endsAt: req(roomTime)\n		},\n		\"nf:room:match\": {\n			phase: req(oneOf(\"waiting\", \"countdown\", \"started\", \"over\")),\n			startsAt: opt(roomTime),\n			minPlayers: req(players),\n			maxPlayers: req(players),\n			results: opt(arrayOf(matchResult)),\n			watching: opt(spectatorCount)\n		},\n		\"nf:room:message\": {\n			from: req((v) => v === \"server\" || isPid(v)),\n			event: req((v) => typeof v === \"string\" && EVENT_RE.test(v)),\n			data: req(any)\n		},\n		\"nf:room:chat\": {\n			from: req(pid),\n			kind: req(oneOf(\"emote\", \"phrase\", \"text\")),\n			id: opt(id),\n			text: opt(string)\n		},\n		\"nf:room:visibility\": { visible: req(bool) },\n		\"nf:room:overlay\": { open: req(bool) },\n		\"nf:room:solo\": {\n			mode: req(id),\n			kind: req(oneOf(\"bots\", \"practice\", \"solo\"))\n		},\n		\"nf:room:left\": { reason: req(oneOf(...[\n			\"left\",\n			\"kicked\",\n			\"room-closed\",\n			\"host-left\",\n			\"banned\",\n			\"disabled\",\n			\"budget\",\n			\"maintenance\",\n			\"version-mismatch\",\n			\"error\",\n			\"updated\"\n		])) },\n		\"nf:room:error\": {\n			code: req((v) => typeof v === \"string\" && Object.hasOwn(ERROR_CODES, v)),\n			retryable: req(bool),\n			retryAfterMs: opt(int(0)),\n			message: opt(string)\n		},\n		\"nf:room:pong\": {\n			t: req(finite),\n			serverTime: req(finite),\n			rttMs: req((v) => isFiniteNumber(v) && v >= 0)\n		},\n		\"nf:room:ticket\": {\n			url: req((v) => typeof v === \"string\" && v.startsWith(\"wss://\")),\n			protocols: req((v) => Array.isArray(v) && v.length === 2 && typeof v[0] === \"string\" && /^nf-mp-v[1-9][0-9]*$/.test(v[0]) && typeof v[1] === \"string\" && v[1] !== \"\" && !v[1].startsWith(\"nf-mp-v\")),\n			expiresAt: req(finite)\n		},\n		\"nf:social:result\": {\n			ok: req(bool),\n			data: opt(any),\n			code: opt(string),\n			retryAfterMs: opt(int(0))\n		},\n		\"nf:social:counter:changed\": {\n			counter: req(id),\n			value: req(int())\n		}\n	};\n	const DOWN_STATE = {\n		shared: {\n			from: req((v) => v === \"server\" || isPid(v)),\n			patch: req(safeKeys),\n			revs: req(revs)\n		},\n		player: {\n			pid: req(pid),\n			patch: req(safeKeys)\n		},\n		private: { value: req(any) }\n	};\n	const MP_OPS = [\n		\"init\",\n		\"createRoom\",\n		\"joinRoom\",\n		\"listRooms\",\n		\"quickPlay\",\n		\"listServers\",\n		\"joinServer\",\n		\"setMeta\",\n		\"setAccess\",\n		\"copyInvite\",\n		\"shareInvite\",\n		\"setReady\",\n		\"start\",\n		\"playAgain\",\n		\"kick\",\n		\"report\",\n		\"block\",\n		\"unblock\",\n		\"count\",\n		\"serverDecide\"\n	];\n	const ROOM_CODE_ALPHABET = \"ABCDEFGHJKLMNPQRSTUVWXYZ23456789\";\n	const ROOM_CODE_RE$1 = new RegExp(`^[${ROOM_CODE_ALPHABET}]{4,6}$`, \"i\");\n	const REPORT_REASONS = [\n		\"harassment\",\n		\"hateful\",\n		\"sexual\",\n		\"violent\",\n		\"cheating\",\n		\"inappropriate-name\",\n		\"underage\",\n		\"spam\",\n		\"other\"\n	];\n	const KICK_BANS = [\n		\"room\",\n		\"server\",\n		\"game\"\n	];\n	const MAX_BAN_HOURS = 8760;\n	const MAX_SHARE_TEXT = 200;\n	const MAX_LIST = 50;\n	const MAX_PLAYERS = 1e4;\n	const flatMeta = (v) => safeKeys(v) && Object.values(v).every((x) => typeof x === \"string\" || typeof x === \"boolean\" || isFiniteNumber(x));\n	const access = oneOf(\"private\", \"public\");\n	const MP_ARGS = {\n		init: {},\n		createRoom: {\n			mode: req(id),\n			access: opt(access),\n			maxPlayers: opt(int(1, MAX_PLAYERS)),\n			meta: opt(flatMeta)\n		},\n		joinRoom: { code: req((v) => typeof v === \"string\" && ROOM_CODE_RE$1.test(v)) },\n		listRooms: {\n			mode: opt(id),\n			where: opt(flatMeta),\n			limit: opt(int(1, MAX_LIST))\n		},\n		quickPlay: {\n			mode: req(id),\n			where: opt(flatMeta)\n		},\n		listServers: {},\n		joinServer: { id: req((v) => typeof v === \"string\" && SERVER_ID_RE$1.test(v)) },\n		setMeta: { meta: req(flatMeta) },\n		setAccess: { access: req(access) },\n		copyInvite: {},\n		shareInvite: { text: opt((v) => typeof v === \"string\" && charLength(v) <= MAX_SHARE_TEXT) },\n		setReady: { ready: req(bool) },\n		start: {},\n		playAgain: {},\n		kick: {\n			pid: req(pid),\n			ban: opt(oneOf(...KICK_BANS)),\n			hours: opt(int(1, MAX_BAN_HOURS))\n		},\n		report: {\n			pid: req(pid),\n			reason: req(oneOf(...REPORT_REASONS))\n		},\n		block: { pid: req(pid) },\n		unblock: { pid: req(pid) },\n		count: { mode: opt(id) },\n		serverDecide: {\n			decision: req(oneOf(\"keep\", \"reset\")),\n			shared: opt(safeKeys)\n		}\n	};\n	const REQ_KEYS = [\n		\"type\",\n		\"protocol\",\n		\"id\",\n		\"op\",\n		\"args\"\n	];\n	const presentKeys = (v) => Object.keys(v).filter((k) => v[k] !== void 0);\n	const onlyKeys = (v, allowed) => presentKeys(v).every((k) => allowed.includes(k));\n	function parseMpRequest(data, options = {}) {\n		try {\n			if (!isPlainObject(data) || data.type !== \"nf:mp:req\") return void 0;\n			const reqId = data.id;\n			if (typeof reqId !== \"string\" || !REQUEST_ID_RE.test(reqId)) return void 0;\n			const bad = {\n				id: reqId,\n				bad: true\n			};\n			if (data.protocol !== (options.protocol ?? 1) || !onlyKeys(data, REQ_KEYS)) return bad;\n			const op = data.op;\n			if (typeof op !== \"string\" || !MP_OPS.includes(op)) return bad;\n			const raw = data.args === void 0 ? {} : data.args;\n			if (!isPlainObject(raw)) return bad;\n			const fields = MP_ARGS[op];\n			if (!onlyKeys(raw, Object.keys(fields)) || !fieldsOk(raw, fields)) return bad;\n			if (op === \"kick\" && raw.hours !== void 0 && raw.ban === void 0) return bad;\n			if (op === \"serverDecide\" && raw.shared !== void 0 && raw.decision !== \"keep\") return bad;\n			const args = {};\n			for (const k of presentKeys(raw)) args[k] = raw[k];\n			if (op === \"joinRoom\") args.code = args.code.toUpperCase();\n			return {\n				id: reqId,\n				op,\n				args\n			};\n		} catch {\n			return;\n		}\n	}\n	const mpError = shape({\n		code: req((v) => typeof v === \"string\" && Object.hasOwn(ERROR_CODES, v)),\n		retryable: req(bool),\n		message: opt(string),\n		retryAfterMs: opt(int(0)),\n		allowed: opt(arrayOf(string)),\n		field: opt(string),\n		reason: opt(id)\n	});\n	const mpPlayer = shape({\n		id: req(pid),\n		name: req((v) => typeof v === \"string\" && charLength(v) >= 1 && charLength(v) <= 32),\n		guest: req(bool),\n		signedIn: req(bool),\n		isOwner: req(bool)\n	});\n	function checkMp(msg, type, direction, protocol, maxBytes) {\n		if (msg.protocol !== protocol) return badRequest(\"protocol is not the negotiated one\");\n		if (type === \"nf:mp:req\") {\n			if (direction !== \"up\") return badRequest(\"nf:mp:req goes up only\");\n			const parsed = parseMpRequest(msg, { protocol });\n			if (!parsed || \"bad\" in parsed) return badRequest(parsed ? `bad request for ${String(msg.op)}` : \"no usable id\");\n			const cap = parsed.op === \"serverDecide\" ? Math.max(maxBytes, SERVER_DECIDE_MAX_BYTES) : maxBytes;\n			if ((plainJsonBytes(parsed.args, cap) ?? Infinity) > cap) return {\n				action: \"error\",\n				code: \"TOO_LARGE\",\n				detail: `args over ${cap} bytes`\n			};\n			return { action: \"accept\" };\n		}\n		if (type === \"nf:mp:res\") {\n			if (direction !== \"down\") return badRequest(\"nf:mp:res comes down only\");\n			if (typeof msg.id !== \"string\" || !REQUEST_ID_RE.test(msg.id)) return badRequest(\"bad id\");\n			if (typeof msg.ok !== \"boolean\") return badRequest(\"ok is not a boolean\");\n			if (msg.ok) return msg.error === void 0 ? { action: \"accept\" } : badRequest(\"an answer with ok carries no error\");\n			if (msg.value !== void 0) return badRequest(\"a refusal carries no value\");\n			if (!mpError(msg.error)) return badRequest(\"bad error\");\n			const error = msg.error;\n			if (error.retryable !== ERROR_CODES[error.code].retryable) return badRequest(\"retryable differs from the error table\");\n			return { action: \"accept\" };\n		}\n		if (type === \"nf:mp:player\") {\n			if (direction !== \"down\") return badRequest(\"nf:mp:player comes down only\");\n			return mpPlayer(msg.player) ? { action: \"accept\" } : badRequest(\"bad player\");\n		}\n		return { action: \"ignore\" };\n	}\n	const WINDOW_ONLY = new Set([\"nf:room:hello\", \"nf:room:port\"]);\n	const NEEDS_REQUEST_ID = new Set([\n		...Object.keys(UP).filter((t) => t.startsWith(\"nf:social:\") && t !== \"nf:social:show\"),\n		\"nf:social:result\",\n		\"nf:room:applied\",\n		\"nf:room:resync\"\n	]);\n	function badRequest(detail) {\n		return {\n			action: \"error\",\n			code: \"BAD_REQUEST\",\n			detail\n		};\n	}\n	const MAX_JSON_DEPTH = 32;\n	const META_MAX_BYTES = 1024;\n	const NEEDS_RETRY_AFTER = new Set([\"RATE_LIMITED\", \"ACCOUNT_EGRESS\"]);\n	function jsonStringBytes(s, budget) {\n		if (s.length + 2 > budget) return budget + 1;\n		let n = 2;\n		for (let i = 0; i < s.length && n <= budget; i++) {\n			const c = s.charCodeAt(i);\n			if (c === 34 || c === 92) n += 2;\n			else if (c < 32) n += c === 8 || c === 9 || c === 10 || c === 12 || c === 13 ? 2 : 6;\n			else if (c < 128) n += 1;\n			else if (c < 2048) n += 2;\n			else if (c >= 55296 && c <= 56319 && i + 1 < s.length && (s.charCodeAt(i + 1) & 64512) === 56320) {\n				n += 4;\n				i++;\n			} else if (c >= 55296 && c <= 57343) n += 6;\n			else n += 3;\n		}\n		return n;\n	}\n	function plainJsonBytes(v, cap, depth = 1, seen = new Set()) {\n		if (v === null) return 4;\n		switch (typeof v) {\n			case \"boolean\": return v ? 4 : 5;\n			case \"number\": return Number.isFinite(v) ? String(v).length : void 0;\n			case \"string\": return jsonStringBytes(v, cap);\n			case \"object\": break;\n			default: return;\n		}\n		if (depth > MAX_JSON_DEPTH || seen.has(v)) return void 0;\n		seen.add(v);\n		let n = 2;\n		const add = (x) => {\n			const b = plainJsonBytes(x, n > cap ? 0 : cap - n, depth + 1, seen);\n			if (b === void 0) return false;\n			n = Math.min(n + b, cap + 1);\n			return true;\n		};\n		if (Array.isArray(v)) {\n			if (Object.getPrototypeOf(v) !== Array.prototype) return void 0;\n			for (let i = 0; i < v.length; i++) {\n				if (i > 0) n = Math.min(n + 1, cap + 1);\n				if (!add(v[i])) return void 0;\n			}\n			return n;\n		}\n		if (!isPlainObject(v)) return void 0;\n		let first = true;\n		for (const key of Object.keys(v)) {\n			n = Math.min(n + (first ? 0 : 1) + jsonStringBytes(key, n > cap ? 0 : cap - n) + 1, cap + 1);\n			first = false;\n			if (!add(v[key])) return void 0;\n		}\n		return n;\n	}\n	function pickKnownFields(msg, direction) {\n		const table = direction === \"up\" ? UP : DOWN;\n		const type = msg.type;\n		if (typeof type !== \"string\" || !Object.hasOwn(table, type)) return void 0;\n		const names = Object.keys(table[type]);\n		if (direction === \"down\" && type === \"nf:room:state\" && typeof msg.scope === \"string\" && Object.hasOwn(DOWN_STATE, msg.scope)) names.push(...Object.keys(DOWN_STATE[msg.scope]));\n		if (direction === \"down\" && type === \"nf:room:server\" && typeof msg.event === \"string\" && Object.hasOwn(DOWN_SERVER, msg.event)) names.push(...Object.keys(DOWN_SERVER[msg.event]));\n		const out = {\n			type,\n			protocol: msg.protocol\n		};\n		if (msg.requestId !== void 0) out.requestId = msg.requestId;\n		for (const name of names) if (msg[name] !== void 0) out[name] = msg[name];\n		return out;\n	}\n	function validateControl(msg, options) {\n		try {\n			return checkControl(msg, options);\n		} catch {\n			return badRequest(\"unreadable message\");\n		}\n	}\n	function checkControl(msg, options) {\n		const protocol = options.protocol ?? 1;\n		if (!isObject$1(msg)) return badRequest(\"not an object\");\n		const type = msg.type;\n		if (typeof type !== \"string\") return badRequest(\"no type\");\n		if (type.startsWith(\"nf:mp:\")) return checkMp(msg, type, options.direction, protocol, options.maxMessageBytes ?? LIMITS.maxMessageBytes);\n		if (!type.startsWith(\"nf:room:\") && !type.startsWith(\"nf:social:\")) return badRequest(\"not an nf:room:, nf:social: or nf:mp: type\");\n		if (msg.protocol !== protocol) return badRequest(\"protocol is not the negotiated one\");\n		if (msg.requestId !== void 0 && (typeof msg.requestId !== \"string\" || !REQUEST_ID_RE.test(msg.requestId))) return badRequest(\"bad requestId\");\n		if (WINDOW_ONLY.has(type)) return badRequest(`${type} belongs on window`);\n		const table = options.direction === \"up\" ? UP : DOWN;\n		if (!Object.hasOwn(table, type)) return { action: \"ignore\" };\n		const rules = table[type];\n		if (NEEDS_REQUEST_ID.has(type) && msg.requestId === void 0) return badRequest(\"requestId required\");\n		if (options.direction === \"down\" && type === \"nf:room:match\") {\n			const problem = matchProblem(msg);\n			if (problem) return badRequest(problem);\n		}\n		if (!fieldsOk(msg, rules)) return badRequest(`bad fields for ${type}`);\n		if (type === \"nf:room:server\") {\n			if (options.direction === \"down\" && !fieldsOk(msg, DOWN_SERVER[msg.event])) return badRequest(`bad fields for ${type} ${msg.event}`);\n			if (options.direction === \"up\" && msg.shared !== void 0 && msg.decision !== \"keep\") return badRequest(\"shared goes with keep only\");\n		}\n		if (type === \"nf:room:state\") {\n			if (options.direction === \"down\" && !fieldsOk(msg, DOWN_STATE[msg.scope])) return badRequest(`bad fields for ${type} ${msg.scope}`);\n			if (options.direction === \"up\" && msg.scope === \"mine\" && (msg.hostOnly !== void 0 || msg.ifRev !== void 0)) return badRequest(\"hostOnly and ifRev go only with scope shared\");\n		}\n		if (options.direction === \"down\" && type === \"nf:room:match\") {\n			if (msg.phase === \"countdown\" !== (msg.startsAt !== void 0)) return badRequest(\"startsAt goes with countdown and only there\");\n			if (msg.minPlayers > msg.maxPlayers) return badRequest(\"minPlayers over maxPlayers\");\n		}\n		const max = options.maxMessageBytes ?? LIMITS.maxMessageBytes;\n		const json = options.direction !== \"up\" ? void 0 : type === \"nf:room:send\" ? {\n			value: msg.data,\n			cap: max,\n			what: \"data\"\n		} : type === \"nf:room:state\" ? {\n			value: msg.patch,\n			cap: max,\n			what: \"patch\"\n		} : type === \"nf:room:server\" && msg.shared !== void 0 ? {\n			value: msg.shared,\n			cap: Math.max(max, SERVER_DECIDE_MAX_BYTES),\n			what: \"shared\"\n		} : type === \"nf:social:submit\" && msg.meta !== void 0 ? {\n			value: msg.meta,\n			cap: META_MAX_BYTES,\n			what: \"meta\"\n		} : void 0;\n		const jsonSize = json && plainJsonBytes(json.value, json.cap);\n		if (json && jsonSize === void 0) return badRequest(`${json.what} is not plain JSON`);\n		if (type === \"nf:room:error\") {\n			const code = msg.code;\n			if (msg.retryable !== ERROR_CODES[code].retryable) return badRequest(\"retryable differs from the error table\");\n			if (NEEDS_RETRY_AFTER.has(code) && msg.retryAfterMs === void 0) return badRequest(`${code} needs retryAfterMs`);\n		}\n		if (options.direction === \"up\") {\n			if (json && jsonSize > json.cap) return {\n				action: \"error\",\n				code: \"TOO_LARGE\",\n				detail: `${json.what} over ${json.cap} bytes`\n			};\n			if (type === \"nf:social:ghost:save\" && msg.size > LIMITS.ghostMaxBytes) return {\n				action: \"error\",\n				code: \"TOO_LARGE\",\n				detail: \"ghost over 64 KiB\"\n			};\n			if (type === \"nf:social:snapshot:publish\" && msg.size > LIMITS.snapshotMaxBytes) return {\n				action: \"error\",\n				code: \"TOO_LARGE\",\n				detail: \"snapshot over 256 KiB\"\n			};\n			if (type === \"nf:social:chunk\" && msg.bytes.byteLength > LIMITS.socialChunkBytes) return {\n				action: \"error\",\n				code: \"TOO_LARGE\",\n				detail: \"chunk over 16 KiB\"\n			};\n		}\n		return { action: \"accept\" };\n	}\n	function matchProblem(msg) {\n		if (msg.watching !== void 0 && !spectatorCount(msg.watching)) return \"watching is not 0 to 50\";\n		const results = msg.results;\n		if (results === void 0) return void 0;\n		if (msg.phase !== \"over\") return \"results go with over and only there\";\n		if (!Array.isArray(results) || results.length === 0 || results.length > MAX_RESULTS) return `results is not 1 to ${MAX_RESULTS} entries`;\n		if (!results.every(matchResult)) return \"bad results entry\";\n		const pids = new Set();\n		const teamRanks = new Map();\n		for (const r of results) {\n			if (pids.has(r.pid)) return \"results name a pid twice\";\n			pids.add(r.pid);\n			if (r.team === void 0 !== (results[0].team === void 0)) return \"results have team on some entries only\";\n			if (r.team === void 0) continue;\n			if (teamRanks.has(r.team) && teamRanks.get(r.team) !== r.rank) return \"results give teammates different ranks\";\n			teamRanks.set(r.team, r.rank);\n		}\n	}\n	function errorMessage(code, options = {}) {\n		if (!Object.hasOwn(ERROR_CODES, code)) throw new RangeError(`unknown error code ${code}`);\n		if (NEEDS_RETRY_AFTER.has(code) && options.retryAfterMs === void 0) throw new RangeError(`a ${code} error message must carry retryAfterMs`);\n		const msg = {\n			type: \"nf:room:error\",\n			protocol: 1,\n			code,\n			retryable: ERROR_CODES[code].retryable\n		};\n		if (options.retryAfterMs !== void 0) msg.retryAfterMs = options.retryAfterMs;\n		if (options.requestId !== void 0) msg.requestId = options.requestId;\n		if (options.message !== void 0) msg.message = options.message;\n		return msg;\n	}\n	//#endregion\n	//#region app/browse/room-bridge.ts\n	const ROOM_SESSION_KEY = \"nf:mp:room\";\n	const HELD_SESSION_KEY = \"nf:mp:room:held\";\n	const NETWORK_PROFILES = {\n		good: {\n			delayMs: 0,\n			loss: 0\n		},\n		slow: {\n			delayMs: 100,\n			loss: 0\n		},\n		bad: {\n			delayMs: 250,\n			loss: .02\n		}\n	};\n	const FORWARDED = new Set([\n		\"nf:room:state\",\n		\"nf:room:send\",\n		\"nf:room:timer\",\n		\"nf:room:checksum\",\n		\"nf:room:ping\",\n		\"nf:room:ready\",\n		\"nf:room:emote\",\n		\"nf:room:result\"\n	]);\n	const UPLOAD_CAPS = {\n		\"nf:social:ghost:save\": LIMITS.ghostMaxBytes,\n		\"nf:social:snapshot:publish\": LIMITS.snapshotMaxBytes\n	};\n	const UNRELIABLE_HIGH = LIMITS.backpressureUnreliableBytes;\n	const RELIABLE_HIGH = LIMITS.backpressureReliableBytes;\n	const DRAIN_POLL_MS = 50;\n	const QUEUE_LIMIT = 256;\n	const HIDDEN_CAP_ENTRIES = 1024;\n	const HIDDEN_CAP_BYTES = 4194304;\n	const HIDDEN_CAP_CLOSE = 4008;\n	const SUPERSEDED_CLOSE = 4009;\n	const STALE_HOLD_MS = 1e4;\n	const UPLOADS_WAITING = 16;\n	const RATE_LIMITED_WAIT_MS = 1e4;\n	const RATE_LIMITED_REJOINS = 4;\n	const ACCOUNT_EGRESS_WAIT_MS = 6e4;\n	const ROOM_NOTICE_MS = 4e3;\n	const MATCH_END_GRACE_MS = 2e3;\n	const MATCH_HEARTBEAT_MS = 1750;\n	const RECENT_PROBES = 4;\n	const NEXT_TEMPORARY = new Set([\n		\"PREPARING\",\n		\"SERVER_ERROR\",\n		\"NO_REGION\",\n		\"TIMEOUT\",\n		\"NETWORK\"\n	]);\n	const NEXT_WAIT_MS = [250, 5e3];\n	const NEXT_BACKOFF_MS = 500;\n	const NEXT_TRY_MS = 45e3;\n	const NEXT_ASKS = 20;\n	const encoder = new TextEncoder();\n	const jsonBytes = (v) => v === void 0 ? 0 : encoder.encode(JSON.stringify(v)).length;\n	const isObject = (v) => typeof v === \"object\" && v !== null && !Array.isArray(v);\n	var Bucket = class {\n		#tokens;\n		#at;\n		#rate;\n		#capacity;\n		constructor(rate, now) {\n			this.#rate = rate;\n			this.#capacity = 1.5 * rate;\n			this.#tokens = this.#capacity;\n			this.#at = now;\n		}\n		take(now) {\n			this.#tokens = Math.min(this.#capacity, this.#tokens + (now - this.#at) * this.#rate / 1e3);\n			this.#at = now;\n			if (this.#tokens < 1) return false;\n			this.#tokens -= 1;\n			return true;\n		}\n		retryAfterMs() {\n			return Math.max(1, Math.ceil((1 - this.#tokens) * 1e3 / this.#rate));\n		}\n	};\n	function ticketExp(ticket) {\n		try {\n			const part = ticket.split(\".\")[1].replace(/-/g, \"+\").replace(/_/g, \"/\");\n			const claims = JSON.parse(atob(part + \"=\".repeat((4 - part.length % 4) % 4)));\n			return typeof claims?.exp === \"number\" && Number.isFinite(claims.exp) ? claims.exp : void 0;\n		} catch {\n			return;\n		}\n	}\n	function base64(bytes) {\n		let s = \"\";\n		for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));\n		return btoa(s);\n	}\n	function createRoomBridge(options) {\n		const env = options.env ?? {};\n		const WS = env.WebSocket ?? globalThis.WebSocket;\n		const fetchFn = env.fetch ?? ((input, init) => globalThis.fetch(input, init));\n		const now = env.now ?? (() => globalThis.performance.now());\n		const setT = env.setTimeout ?? ((fn, ms) => globalThis.setTimeout(fn, ms));\n		const clearT = env.clearTimeout ?? ((h) => globalThis.clearTimeout(h));\n		const random = env.random ?? Math.random;\n		const storage = env.sessionStorage ?? globalThis.sessionStorage;\n		const doc = env.document ?? globalThis.document;\n		const Channel = env.MessageChannel ?? globalThis.MessageChannel;\n		const wallNow = env.now ?? (() => Date.now());\n		const later = (fn, ms) => setT(fn, Math.max(0, ms));\n		const cancel = (h) => {\n			if (h !== void 0) clearT(h);\n		};\n		const limits = {\n			maxMessageBytes: LIMITS.maxMessageBytes,\n			maxMessagesPerSecond: LIMITS.maxMessagesPerSecond,\n			maxInputHz: LIMITS.maxInputHz,\n			tickHz: 20,\n			maxPlayers: 8,\n			...options.limits ?? {}\n		};\n		const features = options.features ?? {\n			chatBubbles: false,\n			emotes: [],\n			spectating: false\n		};\n		const stats = {\n			ignored: 0,\n			dropped: 0\n		};\n		let stopped = false;\n		const shaping = {\n			profile: \"good\",\n			delayMs: 0,\n			loss: 0\n		};\n		const lanes = {\n			up: [],\n			down: []\n		};\n		const laneTimers = {\n			up: void 0,\n			down: void 0\n		};\n		const traffic = {\n			sent: 0,\n			bytes: 0,\n			received: 0\n		};\n		const v = {\n			status: \"idle\",\n			backInMatch: false,\n			leftNotice: void 0,\n			seatLost: false,\n			updateNeeded: false,\n			refused: void 0,\n			ended: void 0\n		};\n		let lastView = \"\";\n		let backInMatchTimer;\n		let leftNoticeTimer;\n		let heldSeat;\n		let heldTimer;\n		let lastEnded;\n		let nextWait;\n		function view() {\n			const out = {\n				status: v.status,\n				microphoneAllowed: !(room.inRoom && room.others.size > 0),\n				backInMatch: v.backInMatch,\n				seatLost: v.seatLost,\n				updateNeeded: v.updateNeeded,\n				linked: Boolean(current?.echoed)\n			};\n			if (room.roomId) out.roomId = room.roomId;\n			if (room.seatId) out.seatId = room.seatId;\n			if (seats.live && seats.id) {\n				const r = {\n					id: seats.id,\n					players: seats.players.map((p) => ({ ...p })),\n					match: seats.match,\n					emotes: seats.emotes.map((e) => ({ ...e }))\n				};\n				if (seats.code) r.code = seats.code;\n				if (room.mode) r.mode = room.mode;\n				if (seats.you) r.you = seats.you;\n				if (seats.hostPid) r.hostPid = seats.hostPid;\n				if (seats.startsAt !== void 0) r.startsAt = seats.startsAt;\n				if (seats.minPlayers !== void 0) r.minPlayers = seats.minPlayers;\n				if (seats.maxPlayers !== void 0) r.maxPlayers = seats.maxPlayers;\n				if (seats.results) r.results = seats.results.map((e) => ({ ...e }));\n				if (seats.watching > 0) r.watching = seats.watching;\n				if (seats.spectator) r.spectator = true;\n				if (seats.readyCheck) r.readyCheck = { ...seats.readyCheck };\n				out.room = r;\n			}\n			if (v.refused) out.refused = { ...v.refused };\n			if (v.ended) out.ended = {\n				...v.ended,\n				...v.ended.error ? { error: { ...v.ended.error } } : {}\n			};\n			if (v.leftNotice) out.leftNotice = v.leftNotice;\n			if (heldSeat) out.held = { ...heldSeat.view };\n			if (seats.live && leaveHolds()) out.leaveHolds = true;\n			if (shaping.profile !== \"good\") out.network = shaping.profile;\n			return out;\n		}\n		function changed() {\n			const next = view();\n			const text = JSON.stringify(next);\n			if (text === lastView) return;\n			lastView = text;\n			options.onChange?.(next);\n		}\n		function clearBackInMatch() {\n			cancel(backInMatchTimer);\n			backInMatchTimer = void 0;\n			v.backInMatch = false;\n		}\n		function clearLeftNotice() {\n			cancel(leftNoticeTimer);\n			leftNoticeTimer = void 0;\n			v.leftNotice = void 0;\n		}\n		function showLeftNotice() {\n			clearLeftNotice();\n			v.leftNotice = true;\n			leftNoticeTimer = later(() => {\n				clearLeftNotice();\n				changed();\n			}, ROOM_NOTICE_MS);\n		}\n		let current;\n		let loads = 0;\n		let generations = 0;\n		let freshWaiters = [];\n		let freshExpected = false;\n		function releaseFresh() {\n			freshExpected = false;\n			const waiting = freshWaiters;\n			freshWaiters = [];\n			for (const go of waiting) go();\n		}\n		const freshDocument = () => freshExpected && current?.spent ? new Promise((go) => freshWaiters.push(go)) : Promise.resolve();\n		function tellLeft(reason) {\n			post({\n				type: \"nf:room:left\",\n				protocol: current?.protocol ?? 1,\n				reason\n			});\n			if (current) current.spent = true;\n		}\n		function closeDoc(d) {\n			if (!d) return;\n			d.port.onmessage = null;\n			try {\n				d.port.close();\n			} catch {}\n			if (current === d) current = void 0;\n		}\n		function onWindowMessage(e) {\n			const data = e.data;\n			if (!isObject(data) || typeof data.type !== \"string\" || !data.type.startsWith(\"nf:room:\")) return;\n			if (stopped || data.type !== \"nf:room:hello\" || e.source !== options.frame() || e.origin !== \"null\") {\n				stats.ignored++;\n				return;\n			}\n			const hello = acceptHello(data);\n			if (data.path !== options.playerPath || !hello.ok && hello.code !== \"UNSUPPORTED_PROTOCOL\") {\n				stats.ignored++;\n				return;\n			}\n			const target = \"*\";\n			const source = e.source;\n			if (!hello.ok) {\n				source.postMessage(errorMessage(\"UNSUPPORTED_PROTOCOL\", { message: \"This game needs a newer page.\" }), target);\n				v.updateNeeded = true;\n				changed();\n				return;\n			}\n			closeDoc(current);\n			const channel = new Channel();\n			const d = {\n				port: channel.port1,\n				nonce: data.nonce,\n				protocol: hello.protocol,\n				echoed: false,\n				epoch: loads,\n				generation: ++generations\n			};\n			current = d;\n			d.port.onmessage = (ev) => onPortMessage(d, ev.data);\n			source.postMessage({\n				type: \"nf:room:port\",\n				protocol: hello.protocol,\n				id: data.id\n			}, target, [channel.port2]);\n			options.onDocument?.(d.generation);\n		}\n		function post(msg) {\n			current?.port.postMessage(msg);\n		}\n		function postError(code, requestId, extra = {}) {\n			const known = Object.hasOwn(ERROR_CODES, code) ? code : \"SERVER_ERROR\";\n			const options2 = {};\n			if (typeof requestId === \"string\") options2.requestId = requestId;\n			if (known === \"RATE_LIMITED\") options2.retryAfterMs = extra.retryAfterMs ?? 1e3;\n			else if (known === \"ACCOUNT_EGRESS\") options2.retryAfterMs = extra.retryAfterMs ?? ACCOUNT_EGRESS_WAIT_MS;\n			else if (extra.retryAfterMs !== void 0) options2.retryAfterMs = extra.retryAfterMs;\n			post({ ...errorMessage(known, options2) });\n		}\n		function postStatus(state, detail) {\n			post({\n				type: \"nf:room:status\",\n				protocol: current?.protocol ?? 1,\n				state,\n				...detail ? { detail } : {}\n			});\n		}\n		function onPortMessage(d, data) {\n			if (stopped || current !== d) return;\n			if (!d.echoed) {\n				if (!isObject(data) || data.type !== \"nf:room:init\") return;\n				if (data.nonce !== d.nonce) return closeDoc(d);\n				d.echoed = true;\n				d.sdk2 = typeof data.sdk === \"string\" && Number(/\\/(\\d+)\\./.exec(data.sdk)?.[1] ?? 0) >= 2;\n				post({\n					type: \"nf:room:welcome\",\n					protocol: d.protocol,\n					you: options.you,\n					limits: { ...limits },\n					features,\n					transport: \"bridge\"\n				});\n				afterEcho();\n				changed();\n				return;\n			}\n			if (data instanceof ArrayBuffer || ArrayBuffer.isView(data)) return onGameFrame(data instanceof ArrayBuffer ? new Uint8Array(data) : new Uint8Array(data.buffer, data.byteOffset, data.byteLength));\n			if (isObject(data) && typeof data.type === \"string\" && data.type.startsWith(\"nf:mp:\")) return void options.onRequest?.(data, d.generation);\n			onGameControl(d, data);\n		}\n		function onGameControl(d, data) {\n			const verdict = validateControl(data, {\n				direction: \"up\",\n				protocol: d.protocol,\n				maxMessageBytes: limits.maxMessageBytes\n			});\n			if (verdict.action === \"ignore\") return;\n			const msg = data;\n			const social = typeof msg.type === \"string\" && msg.type.startsWith(\"nf:social:\");\n			if (verdict.action === \"error\") {\n				if (social && typeof msg.requestId === \"string\") return socialFailed(msg.requestId, verdict.code);\n				return postError(verdict.code, msg.requestId);\n			}\n			if (social) return onSocial(msg);\n			if (d.departed && (msg.type === \"nf:room:leave\" || msg.type === \"nf:room:quickplay\" || msg.type === \"nf:room:ticket\")) return;\n			switch (msg.type) {\n				case \"nf:room:init\":\n				case \"nf:room:log\": return;\n				case \"nf:room:lobby\": return onLobby(d, msg.mode);\n				case \"nf:room:quickplay\": return quickplay(msg.mode);\n				case \"nf:room:ticket\": return postError(\"NOT_ALLOWED\", msg.requestId);\n				case \"nf:room:leave\": return leaveRoom(true);\n				case \"nf:room:resync\": return onResync(msg.requestId);\n			}\n			if (!FORWARDED.has(msg.type)) return;\n			if (msg.type === \"nf:room:state\" && jsonBytes(msg.patch) + jsonBytes(msg.ifRev) > limits.maxMessageBytes) return postError(\"TOO_LARGE\", msg.requestId);\n			forwardControl(pickKnownFields(msg, \"up\"));\n		}\n		function onGameFrame(bytes) {\n			const r = decodeFrame(bytes, {\n				direction: \"up\",\n				maxMessageBytes: limits.maxMessageBytes\n			});\n			if (!r.ok) return postError(r.code);\n			if (!room.inRoom) return;\n			const copy = bytes.slice();\n			if (!room.connected) {\n				if (r.frame.reliable && room.queue.length < QUEUE_LIMIT) room.queue.push({\n					frame: copy,\n					info: r.frame\n				});\n				return;\n			}\n			sendFrame(copy, r.frame);\n		}\n		const room = {\n			mode: void 0,\n			roomId: void 0,\n			seatId: void 0,\n			socket: void 0,\n			opening: false,\n			inRoom: false,\n			connected: false,\n			leaving: false,\n			leftPosted: false,\n			leftReason: void 0,\n			wantReady: void 0,\n			rejoinFromRecord: false,\n			superseded: void 0,\n			requestGen: 0,\n			others: new Set(),\n			lastError: void 0,\n			seqs: new Map(),\n			queue: [],\n			control: void 0,\n			input: void 0,\n			limitedAt: {\n				control: -Infinity,\n				input: -Infinity,\n				backpressure: -Infinity\n			},\n			pending: [],\n			flushTimer: void 0,\n			unreliable: [],\n			unreliableBytes: 0,\n			drainTimer: void 0,\n			blocked: false,\n			heartbeat: void 0,\n			ownPings: new Set(),\n			outage: void 0\n		};\n		const seats = {\n			live: false,\n			id: void 0,\n			code: void 0,\n			server: void 0,\n			you: void 0,\n			hostPid: void 0,\n			players: [],\n			match: \"waiting\",\n			startsAt: void 0,\n			minPlayers: void 0,\n			maxPlayers: void 0,\n			emotes: [],\n			readyCheck: void 0,\n			results: void 0,\n			overAt: -Infinity,\n			watching: 0,\n			desync: false,\n			spectator: false\n		};\n		let clockOffset;\n		const RECENT_EMOTES = 8;\n		function newRoom(code) {\n			Object.assign(seats, {\n				live: true,\n				id: void 0,\n				code,\n				server: void 0,\n				you: void 0,\n				hostPid: void 0,\n				players: [],\n				match: \"waiting\",\n				emotes: [],\n				watching: 0,\n				desync: false,\n				spectator: false,\n				overAt: -Infinity\n			});\n			seats.startsAt = seats.minPlayers = seats.maxPlayers = seats.readyCheck = seats.results = void 0;\n			v.refused = void 0;\n			v.ended = void 0;\n			clearBackInMatch();\n			clearLeftNotice();\n			room.lastError = void 0;\n			room.wantReady = void 0;\n		}\n		function seatOf(card) {\n			const p = {\n				pid: card.pid,\n				name: card.name,\n				color: card.color,\n				guest: card.guest === true,\n				host: card.pid === seats.hostPid,\n				you: card.pid === seats.you,\n				ready: card.ready === true\n			};\n			if (typeof card.rttMs === \"number\" && Number.isFinite(card.rttMs)) p.rttMs = card.rttMs;\n			return p;\n		}\n		function setHost(pid) {\n			if (pid && seats.hostPid && pid !== seats.hostPid) clearBackInMatch();\n			seats.hostPid = pid;\n		}\n		function onRoster(msg) {\n			switch (msg.type) {\n				case \"nf:room:player\": {\n					if (msg.player.spectator) return;\n					const at = seats.players.findIndex((p) => p.pid === msg.player.pid);\n					if (msg.event === \"leave\") {\n						if (at >= 0) seats.players.splice(at, 1);\n					} else if (at >= 0) seats.players[at] = seatOf(msg.player);\n					else seats.players.push(seatOf(msg.player));\n					return;\n				}\n				case \"nf:room:host\":\n					setHost(msg.pid);\n					for (const p of seats.players) p.host = p.pid === msg.pid;\n					return;\n				case \"nf:room:match\": {\n					const wasStarted = seats.match === \"started\";\n					seats.match = msg.phase;\n					seats.overAt = msg.phase === \"over\" ? now() : -Infinity;\n					if (wasStarted !== (seats.match === \"started\")) armHeartbeat();\n					if (msg.phase === \"started\") seats.readyCheck = void 0;\n					seats.startsAt = typeof msg.startsAt === \"number\" ? msg.startsAt : void 0;\n					if (typeof msg.minPlayers === \"number\") seats.minPlayers = msg.minPlayers;\n					if (typeof msg.maxPlayers === \"number\") seats.maxPlayers = msg.maxPlayers;\n					seats.results = msg.phase === \"over\" && Array.isArray(msg.results) ? msg.results : void 0;\n					seats.watching = typeof msg.watching === \"number\" ? msg.watching : 0;\n					return;\n				}\n				case \"nf:room:spectators\":\n					seats.watching = msg.count;\n					return;\n				case \"nf:room:chat\":\n					if (msg.kind !== \"emote\" || typeof msg.id !== \"string\") return;\n					seats.emotes.push({\n						from: msg.from,\n						id: msg.id,\n						at: now()\n					});\n					if (seats.emotes.length > RECENT_EMOTES) seats.emotes.shift();\n					return;\n				case \"nf:room:readyCheck\":\n					seats.readyCheck = {\n						from: msg.from,\n						endsAt: msg.endsAt\n					};\n					return;\n				case \"nf:room:desync\":\n					seats.desync = true;\n					return;\n			}\n		}\n		function record() {\n			if (room.roomId && room.seatId && !seats.spectator) storage?.setItem(ROOM_SESSION_KEY, JSON.stringify({\n				gameId: options.gameId,\n				roomId: room.roomId,\n				seatId: room.seatId,\n				...seats.code ? { code: seats.code } : {},\n				...seats.server ? { server: seats.server } : {}\n			}));\n		}\n		function recordHeld(seat) {\n			const { roomId, code, mode, until } = seat.view;\n			storage?.setItem(HELD_SESSION_KEY, JSON.stringify({\n				gameId: options.gameId,\n				roomId,\n				seatId: seat.seatId,\n				until,\n				...code ? { code } : {},\n				...mode ? { mode } : {}\n			}));\n		}\n		function stored(key) {\n			try {\n				const raw = storage?.getItem(key);\n				const r = raw ? JSON.parse(raw) : void 0;\n				if (isObject(r) && r.gameId === options.gameId && typeof r.roomId === \"string\" && typeof r.seatId === \"string\") return r;\n			} catch {}\n		}\n		function storedHold() {\n			const seat = stored(ROOM_SESSION_KEY);\n			const hold = stored(HELD_SESSION_KEY);\n			return seat && hold && hold.roomId === seat.roomId && hold.seatId === seat.seatId ? hold : void 0;\n		}\n		function forget() {\n			storage?.removeItem(ROOM_SESSION_KEY);\n			storage?.removeItem(HELD_SESSION_KEY);\n		}\n		function storedSeat() {\n			const r = stored(ROOM_SESSION_KEY);\n			if (!r || storedHold()) return void 0;\n			return {\n				roomId: r.roomId,\n				seatId: r.seatId,\n				...typeof r.code === \"string\" && /^[A-Za-z0-9]{4,16}$/.test(r.code) ? { code: r.code } : {},\n				...typeof r.server === \"string\" && /^[a-z0-9-]{1,32}$/.test(r.server) ? { server: r.server } : {}\n			};\n		}\n		function forgetSeat(seat) {\n			const r = stored(ROOM_SESSION_KEY);\n			if (r && r.roomId === seat.roomId && r.seatId === seat.seatId) forget();\n		}\n		function settleReturn(a, result) {\n			if (!a || a.settled) return;\n			a.settled = true;\n			a.abort = void 0;\n			if (heldSeat?.attempt === a) heldSeat.attempt = void 0;\n			a.done(result);\n		}\n		function finishHeldOpen(refusalCode) {\n			const a = heldSeat?.attempt;\n			if (!a?.started) return;\n			settleReturn(a, refusalCode ? {\n				ok: false,\n				code: refusalCode\n			} : seats.code ? {\n				ok: true,\n				code: seats.code\n			} : { ok: true });\n		}\n		function cancelHeldRejoin() {\n			const a = heldSeat?.attempt;\n			if (!a) return;\n			if (a.started && !room.inRoom) {\n				a.abort?.abort();\n				room.requestGen++;\n				if (room.outage) {\n					cancel(room.outage.timer);\n					cancel(room.outage.deadline);\n					room.outage = void 0;\n				}\n				detachSocket(\"release\");\n				room.opening = false;\n				room.roomId = room.seatId = void 0;\n				room.queue = [];\n				seats.live = false;\n				if (v.status === \"connecting\" || v.status === \"reconnecting\") v.status = \"idle\";\n			}\n			settleReturn(a, {\n				ok: false,\n				code: \"NOT_IN_ROOM\"\n			});\n		}\n		function clearHeldSeat(forgetRecord = false) {\n			if (!heldSeat) return;\n			cancelHeldRejoin();\n			cancel(heldTimer);\n			heldTimer = void 0;\n			heldSeat = void 0;\n			storage?.removeItem(HELD_SESSION_KEY);\n			if (forgetRecord) forget();\n		}\n		function holdSeat(seat) {\n			clearHeldSeat();\n			heldSeat = seat;\n			heldTimer = later(() => {\n				clearHeldSeat(true);\n				changed();\n			}, seat.view.until - wallNow());\n		}\n		const leaveHolds = () => Boolean(seats.you) && !seats.spectator && seats.hostPid !== seats.you && seats.match === \"started\";\n		function holdSeatAfterLeave() {\n			if (!room.inRoom || !room.roomId || !room.seatId) return;\n			const elapsed = room.outage ? now() - room.outage.startedAt : 0;\n			const remaining = LIMITS.seatHeldMs - elapsed;\n			if (remaining <= 0) return;\n			if (current) current.departed = true;\n			holdSeat({\n				view: {\n					roomId: room.roomId,\n					code: seats.code,\n					mode: room.mode,\n					until: wallNow() + remaining\n				},\n				seatId: room.seatId,\n				leftDocument: current\n			});\n			recordHeld(heldSeat);\n		}\n		function restoreHold() {\n			const hold = storedHold();\n			if (!hold) return storage?.removeItem(HELD_SESSION_KEY);\n			const { roomId, seatId, until, code, mode } = hold;\n			if (typeof until !== \"number\" || !Number.isFinite(until) || until <= wallNow()) return forget();\n			holdSeat({\n				view: {\n					roomId,\n					...typeof code === \"string\" ? { code } : {},\n					...typeof mode === \"string\" ? { mode } : {},\n					until\n				},\n				seatId\n			});\n			recordHeld(heldSeat);\n		}\n		function afterEcho() {\n			if (current && !current.spent) releaseFresh();\n			if (!options.enabled) return;\n			if (room.inRoom && room.roomId && room.seatId) {\n				if (current?.sdk2) return holdLiveSeat();\n				const ws = room.socket;\n				detachSocket();\n				if (ws && !room.superseded) room.superseded = ws;\n				else if (ws) closeQuietly(ws, SUPERSEDED_CLOSE);\n				if (room.outage) cancel(room.outage.timer);\n				return rejoin();\n			}\n			if (nextWait?.waitingDoc && current !== nextWait.notDoc) return nextWait.go();\n			if (heldSeat) {\n				const seat = heldSeat;\n				if (seat.attempt && !seat.attempt.started && current !== seat.leftDocument) startReturn(seat, seat.attempt);\n				return;\n			}\n			const stored = storedSeat();\n			if (stored && stale?.roomId === stored.roomId && stale.seatId === stored.seatId) return;\n			if (stored && !room.opening && !room.socket && current?.sdk2) {\n				releaseStale();\n				const { roomId, seatId, code, server } = stored;\n				stale = {\n					roomId,\n					seatId,\n					...code ? { code } : {},\n					...server ? { server } : {},\n					timer: later(releaseStale, STALE_HOLD_MS)\n				};\n				return;\n			}\n			if (stored && !room.opening && !room.socket) {\n				room.roomId = stored.roomId;\n				room.seatId = stored.seatId;\n				room.rejoinFromRecord = true;\n				newRoom();\n				seats.id = stored.roomId;\n				rejoin();\n			}\n		}\n		function holdLiveSeat() {\n			const ws = room.connected || !room.superseded ? room.socket : room.superseded;\n			const other = ws === room.socket ? room.superseded : room.socket;\n			detachSocket();\n			room.superseded = void 0;\n			closeQuietly(other, SUPERSEDED_CLOSE);\n			releaseStale();\n			stale = {\n				roomId: room.roomId,\n				seatId: room.seatId,\n				...seats.code ? { code: seats.code } : {},\n				...seats.server ? { server: seats.server } : {},\n				...ws ? { ws } : {},\n				timer: later(releaseStale, STALE_HOLD_MS)\n			};\n			room.requestGen++;\n			if (room.outage) {\n				cancel(room.outage.timer);\n				cancel(room.outage.deadline);\n				room.outage = void 0;\n			}\n			room.inRoom = room.connected = room.opening = false;\n			room.wantReady = void 0;\n			room.others.clear();\n			room.queue = [];\n			room.roomId = room.seatId = void 0;\n			seats.live = false;\n			v.status = \"idle\";\n			changed();\n		}\n		function closeQuietly(ws, code) {\n			if (!ws) return;\n			ws.onopen = ws.onmessage = ws.onclose = null;\n			try {\n				ws.close(code);\n			} catch {}\n		}\n		function closeSuperseded(code) {\n			const ws = room.superseded;\n			room.superseded = void 0;\n			closeQuietly(ws, code);\n		}\n		const rejoinBody = (seat = room) => ({\n			intent: \"rejoin\",\n			roomId: seat.roomId,\n			seatId: seat.seatId\n		});\n		async function ticket(body, route = \"rooms/tickets\", signal) {\n			try {\n				const res = await fetchFn(`/api/games/${encodeURIComponent(options.gameId)}/${route}`, {\n					method: \"POST\",\n					credentials: \"same-origin\",\n					headers: { \"content-type\": \"application/json\" },\n					body: JSON.stringify({\n						versionId: options.versionId,\n						...body\n					}),\n					...signal ? { signal } : {}\n				});\n				const answer = await res.json().catch(() => ({}));\n				if (res.ok && typeof answer?.ticket === \"string\" && typeof answer.roomId === \"string\" && typeof answer.seatId === \"string\") return {\n					ok: true,\n					ticket: answer.ticket,\n					roomId: answer.roomId,\n					seatId: answer.seatId,\n					...typeof answer.code === \"string\" ? { roomCode: answer.code } : {},\n					...typeof answer.mode === \"string\" && /^[A-Za-z0-9_-]{1,32}$/.test(answer.mode) ? { mode: answer.mode } : {},\n					...Number.isInteger(answer.maxPlayers) && answer.maxPlayers > 0 ? { maxPlayers: answer.maxPlayers } : {}\n				};\n				const refused = {\n					ok: false,\n					code: typeof answer?.code === \"string\" ? answer.code : \"SERVER_ERROR\"\n				};\n				if (typeof answer?.retryAfterMs === \"number\" && Number.isFinite(answer.retryAfterMs) && answer.retryAfterMs >= 0) refused.retryAfterMs = Math.ceil(answer.retryAfterMs);\n				if (typeof answer?.reason === \"string\" && /^[a-z_-]{1,32}$/.test(answer.reason)) refused.reason = answer.reason;\n				if (typeof answer?.field === \"string\" && answer.field.length >= 1 && answer.field.length <= 64) refused.field = answer.field;\n				return refused;\n			} catch {\n				return {\n					ok: false,\n					code: \"NETWORK\",\n					network: true\n				};\n			}\n		}\n		const roomUrl = (roomId) => `${options.roomsBase.endsWith(\"/\") ? options.roomsBase : `${options.roomsBase}/`}r/${roomId}`;\n		function onLobby(d, mode) {\n			if (!options.enabled) return post({\n				type: \"nf:room:solo\",\n				protocol: current?.protocol ?? 1,\n				mode: typeof mode === \"string\" ? mode : \"default\",\n				kind: \"solo\"\n			});\n			if (busy()) return;\n			if (typeof mode === \"string\") room.mode = mode;\n			options.onLobby?.(typeof mode === \"string\" ? mode : void 0, d.generation);\n		}\n		function quickplay(mode, entryId) {\n			if (stopped) return;\n			if (!options.enabled) return post({\n				type: \"nf:room:solo\",\n				protocol: current?.protocol ?? 1,\n				mode,\n				kind: \"solo\"\n			});\n			room.mode = mode;\n			if (room.opening || room.socket || room.inRoom) return;\n			releaseStale();\n			cancelNext();\n			room.opening = true;\n			room.leftPosted = false;\n			v.status = \"connecting\";\n			v.seatLost = false;\n			clearHeldSeat(true);\n			newRoom();\n			postStatus(\"connecting\");\n			changed();\n			const gen = ++room.requestGen;\n			let asker;\n			freshDocument().then(() => {\n				asker = current;\n				return stopped || gen !== room.requestGen ? void 0 : ticket({\n					mode,\n					intent: \"quick\",\n					...entryId ? { entryId } : {}\n				});\n			}).then((t) => {\n				if (!t) return;\n				if (stopped || room.leaving || gen !== room.requestGen) return;\n				if (asker !== current) return staleAnswer(t, void 0);\n				if (!t.ok) {\n					room.opening = false;\n					seats.live = false;\n					v.status = \"idle\";\n					v.refused = { code: t.code };\n					postError(t.code, void 0, { retryAfterMs: t.retryAfterMs });\n					return changed();\n				}\n				room.roomId = seats.id = t.roomId;\n				room.seatId = t.seatId;\n				record();\n				openSocket(t.ticket);\n				changed();\n			});\n		}\n		let stale;\n		function staleAnswer(t, code, server) {\n			room.opening = false;\n			seats.live = false;\n			v.status = \"idle\";\n			if (t.ok) {\n				releaseStale();\n				const roomCode = t.roomCode ?? code;\n				stale = {\n					roomId: t.roomId,\n					seatId: t.seatId,\n					ticket: t.ticket,\n					...roomCode ? { code: roomCode } : {},\n					...server ? { server } : {},\n					timer: later(releaseStale, STALE_HOLD_MS)\n				};\n			}\n			changed();\n		}\n		function releaseStale() {\n			const seat = stale;\n			stale = void 0;\n			if (!seat) return;\n			cancel(seat.timer);\n			forgetSeat(seat);\n			if (seat.ws) return closeQuietly(seat.ws, 1e3);\n			if (seat.ticket) return releaseWith(seat.roomId, seat.ticket);\n			if (!stopped) ticket(rejoinBody(seat)).then((t) => t.ok && releaseWith(t.roomId, t.ticket));\n		}\n		function releaseWith(roomId, ticketText) {\n			const exp = ticketExp(ticketText);\n			if (stopped || exp !== void 0 && exp * 1e3 <= wallNow()) return;\n			let ws;\n			try {\n				ws = new WS(roomUrl(roomId), [\"nf-mp-v1\", ticketText]);\n			} catch {\n				return;\n			}\n			const done = later(() => closeQuietly(ws, 1e3), STALE_HOLD_MS);\n			ws.onmessage = (e) => {\n				if (typeof e.data !== \"string\" || !e.data.includes(\"\\\"nf:room:joined\\\"\")) return;\n				cancel(done);\n				closeQuietly(ws, 1e3);\n			};\n			ws.onclose = () => cancel(done);\n		}\n		const heldRoom = () => stale?.server ? { server: stale.server } : stale?.code ? { room: stale.code } : void 0;\n		const busy = () => room.opening || room.socket !== void 0 || room.inRoom || room.outage !== void 0;\n		let switching;\n		async function enter(mode, body, route, returning, signal, seated, o = {}) {\n			if (stopped) return {\n				ok: false,\n				code: \"NOT_ALLOWED\"\n			};\n			if (!options.enabled) return {\n				ok: false,\n				code: \"MULTIPLAYER_OFF\"\n			};\n			if (o.generation !== void 0 && (!current?.echoed || current.generation !== o.generation)) return {\n				ok: false,\n				code: \"NOT_IN_ROOM\"\n			};\n			const switchFrom = Boolean(o.switch) && room.inRoom;\n			if (switching || busy() && !switchFrom) return {\n				ok: false,\n				code: \"BUSY\"\n			};\n			if (switchFrom && !room.leaving && !seats.spectator && room.roomId && (body.intent === \"server\" && body.serverId === seats.server || body.intent === \"join\" && typeof body.code === \"string\" && body.code.toUpperCase() === seats.code)) {\n				seated?.({\n					roomId: room.roomId,\n					...seats.code ? { code: seats.code } : {},\n					...room.mode ? { mode: room.mode } : {},\n					...seats.maxPlayers ? { maxPlayers: seats.maxPlayers } : {},\n					isHost: seats.you !== void 0 && seats.hostPid === seats.you\n				});\n				return seats.code ? {\n					ok: true,\n					code: seats.code\n				} : { ok: true };\n			}\n			let reclaimed;\n			if (stale && !returning) {\n				const held = stale;\n				if (body.intent === \"join\" && held.code !== void 0 && body.code === held.code || body.intent === \"server\" && held.server !== void 0 && body.serverId === held.server) {\n					cancel(held.timer);\n					body = rejoinBody(held);\n					route = void 0;\n					stale = void 0;\n					reclaimed = held;\n				} else releaseStale();\n			}\n			const server = typeof body.serverId === \"string\" ? body.serverId : reclaimed?.server;\n			const code = typeof body.code === \"string\" ? body.code.toUpperCase() : reclaimed?.code;\n			if (switchFrom) {\n				const mine = switching = {};\n				const asker = current;\n				const t = await ticket(body, route, signal);\n				const given = switching !== mine;\n				if (!given) switching = void 0;\n				if (given || stopped || asker !== current) {\n					if (t.ok) releaseWith(t.roomId, t.ticket);\n					if (reclaimed?.ws) closeQuietly(reclaimed.ws, 1e3);\n					return {\n						ok: false,\n						code: \"NOT_IN_ROOM\"\n					};\n				}\n				if (!t.ok) {\n					if (reclaimed?.ws) closeQuietly(reclaimed.ws, 1e3);\n					return refusalOf(t);\n				}\n				cancelNext();\n				leaveRoom(false);\n				opening(mode, body, returning, reclaimed, code, server);\n				return seatedIn(t, seated, returning);\n			}\n			if (route !== \"rooms/next\") cancelNext();\n			opening(mode, body, returning, reclaimed, code, server);\n			const gen = ++room.requestGen;\n			await freshDocument();\n			if (stopped || room.leaving || gen !== room.requestGen) return {\n				ok: false,\n				code: \"NOT_IN_ROOM\"\n			};\n			const asker = current;\n			const t = await ticket(body, route, signal);\n			if (stopped || room.leaving || gen !== room.requestGen) return {\n				ok: false,\n				code: \"NOT_IN_ROOM\"\n			};\n			if (!returning && asker !== current) {\n				closeSuperseded(SUPERSEDED_CLOSE);\n				staleAnswer(t, code, server);\n				return {\n					ok: false,\n					code: \"NOT_IN_ROOM\"\n				};\n			}\n			if (!t.ok || returning && returning !== heldSeat) {\n				const refusal = t.ok ? {\n					ok: false,\n					code: \"NOT_IN_ROOM\"\n				} : refusalOf(t);\n				if (returning) settleReturn(returning.attempt, refusal);\n				if (returning && !t.ok && !t.network && !(Object.hasOwn(ERROR_CODES, t.code) && ERROR_CODES[t.code].retryable)) clearHeldSeat(true);\n				closeSuperseded(1e3);\n				room.opening = false;\n				seats.live = false;\n				v.status = \"idle\";\n				changed();\n				return refusal;\n			}\n			return seatedIn(t, seated, returning);\n		}\n		const refusalOf = (t) => ({\n			ok: false,\n			code: t.code,\n			...t.retryAfterMs === void 0 ? {} : { retryAfterMs: t.retryAfterMs },\n			...t.reason ? { reason: t.reason } : {},\n			...t.field ? { field: t.field } : {}\n		});\n		function opening(mode, body, returning, reclaimed, code, server) {\n			room.mode = mode;\n			room.opening = true;\n			room.leftPosted = false;\n			v.status = \"connecting\";\n			v.seatLost = false;\n			if (!returning) clearHeldSeat(true);\n			newRoom(returning?.view.code ?? (body.intent === \"join\" || reclaimed ? code : void 0));\n			if (server) seats.server = server;\n			if (reclaimed?.ws) room.superseded = reclaimed.ws;\n			seats.spectator = body.intent === \"spectate\";\n			postStatus(\"connecting\");\n			changed();\n		}\n		function seatedIn(t, seated, returning) {\n			room.roomId = seats.id = t.roomId;\n			room.seatId = t.seatId;\n			if (t.roomCode) seats.code = t.roomCode;\n			record();\n			seated?.({\n				roomId: t.roomId,\n				...seats.code ? { code: seats.code } : {},\n				...t.mode ? { mode: t.mode } : {},\n				...t.maxPlayers ? { maxPlayers: t.maxPlayers } : {}\n			});\n			openSocket(t.ticket);\n			changed();\n			const made = t.roomCode ?? returning?.view.code;\n			return made ? {\n				ok: true,\n				code: made\n			} : { ok: true };\n		}\n		async function rejoinHeldSeat() {\n			const seat = heldSeat;\n			if (!seat || stopped) return {\n				ok: false,\n				code: \"NOT_IN_ROOM\"\n			};\n			if (busy() || seat.attempt) return {\n				ok: false,\n				code: \"BUSY\"\n			};\n			if (wallNow() >= seat.view.until) {\n				clearHeldSeat(true);\n				changed();\n				return {\n					ok: false,\n					code: \"NOT_IN_ROOM\"\n				};\n			}\n			return new Promise((done) => {\n				const a = { done };\n				seat.attempt = a;\n				if (current?.echoed && current !== seat.leftDocument) startReturn(seat, a);\n			});\n		}\n		function playHere() {\n			const last = lastEnded;\n			if (stopped) return Promise.resolve({\n				ok: false,\n				code: \"NOT_ALLOWED\"\n			});\n			if (!last?.superseded || !last.seatId) return Promise.resolve({\n				ok: false,\n				code: \"NOT_IN_ROOM\"\n			});\n			if (busy()) return Promise.resolve({\n				ok: false,\n				code: \"BUSY\"\n			});\n			holdSeat({\n				view: {\n					roomId: last.roomId,\n					...last.mode ? { mode: last.mode } : {},\n					until: wallNow() + LIMITS.seatHeldMs\n				},\n				seatId: last.seatId,\n				leftDocument: last.doc\n			});\n			return rejoinHeldSeat();\n		}\n		function startReturn(seat, a) {\n			a.started = true;\n			a.abort = new AbortController();\n			const { roomId, mode } = seat.view;\n			enter(mode, rejoinBody({\n				roomId,\n				seatId: seat.seatId\n			}), void 0, seat, a.abort.signal).then((result) => {\n				if (!result.ok) settleReturn(a, result);\n			});\n		}\n		function nextRoom() {\n			const last = lastEnded;\n			if (stopped) return Promise.resolve({\n				ok: false,\n				code: \"NOT_ALLOWED\"\n			});\n			if (!last) return Promise.resolve({\n				ok: false,\n				code: \"NOT_IN_ROOM\"\n			});\n			if (busy() || nextWait) return Promise.resolve({\n				ok: false,\n				code: \"BUSY\"\n			});\n			if (last.superseded) return Promise.resolve({\n				ok: false,\n				code: \"NOT_ALLOWED\"\n			});\n			return new Promise((done) => {\n				let first;\n				let asks = 0;\n				const settle = (result) => {\n					if (nextWait === w) nextWait = void 0;\n					done(result);\n				};\n				const ask = () => {\n					w.waitingDoc = false;\n					w.timer = void 0;\n					first ??= now();\n					asks++;\n					enter(last.mode, {\n						...last.mode ? { mode: last.mode } : {},\n						oldRoomId: last.roomId\n					}, \"rooms/next\").then((result) => {\n						if (nextWait !== w) return;\n						if (result.ok) {\n							if (lastEnded === last) lastEnded = void 0;\n							return settle(result);\n						}\n						const wait = result.retryAfterMs === void 0 ? 0 : result.retryAfterMs;\n						const ms = Math.min(NEXT_WAIT_MS[1], Math.max(NEXT_WAIT_MS[0], wait, NEXT_BACKOFF_MS * 2 ** (asks - 1)));\n						if (!NEXT_TEMPORARY.has(result.code) || asks >= NEXT_ASKS || now() + ms > first + NEXT_TRY_MS) return settle(result.code === \"PREPARING\" ? {\n							...result,\n							code: \"SERVER_ERROR\"\n						} : result);\n						v.status = \"connecting\";\n						changed();\n						w.timer = later(ask, ms);\n					});\n				};\n				const w = {\n					notDoc: last.doc,\n					waitingDoc: true,\n					go: ask,\n					done: settle\n				};\n				nextWait = w;\n				if (current?.echoed && current !== last.doc) ask();\n			});\n		}\n		function cancelNext() {\n			const waiting = nextWait;\n			nextWait = void 0;\n			if (!waiting) return;\n			cancel(waiting.timer);\n			if (waiting.timer !== void 0 && v.status === \"connecting\" && !busy()) {\n				v.status = \"idle\";\n				changed();\n			}\n			waiting.done({\n				ok: false,\n				code: \"NOT_IN_ROOM\"\n			});\n		}\n		function hostSends(msg) {\n			if (room.connected && seats.you !== void 0 && seats.hostPid === seats.you) rawSendText(msg);\n		}\n		function rejoin() {\n			room.opening = true;\n			const gen = ++room.requestGen;\n			ticket(rejoinBody()).then((t) => {\n				if (stopped || room.leaving || gen !== room.requestGen) return;\n				if (t.ok) return openSocket(t.ticket);\n				room.opening = false;\n				if ((t.network || Object.hasOwn(ERROR_CODES, t.code) && ERROR_CODES[t.code].retryable) && (room.inRoom || room.rejoinFromRecord)) {\n					if (!room.outage) startOutage(false, false);\n					return retryLater(t);\n				}\n				if (room.inRoom) return giveUp();\n				refusedFromRecord(t.code);\n			});\n		}\n		function refusedFromRecord(code) {\n			if (room.outage) {\n				cancel(room.outage.timer);\n				cancel(room.outage.deadline);\n				room.outage = void 0;\n				v.status = \"idle\";\n				if (!room.leftPosted) {\n					room.leftPosted = true;\n					room.leftReason = \"error\";\n					tellLeft(\"error\");\n				}\n			}\n			room.opening = false;\n			forget();\n			if (room.rejoinFromRecord) v.refused = {\n				code,\n				rejoin: true\n			};\n			clearBackInMatch();\n			seats.live = false;\n			room.roomId = room.seatId = void 0;\n			room.rejoinFromRecord = false;\n			changed();\n		}\n		function openSocket(ticketText) {\n			let ws;\n			try {\n				ws = new WS(roomUrl(room.roomId), [\"nf-mp-v1\", ticketText]);\n			} catch {\n				return onSocketClosed(1006);\n			}\n			ws.binaryType = \"arraybuffer\";\n			if (room.socket) closeQuietly(room.socket, SUPERSEDED_CLOSE);\n			room.socket = ws;\n			room.connected = false;\n			ws.onopen = () => {\n				if (room.socket !== ws) return;\n				armHeartbeat();\n			};\n			ws.onmessage = (e) => {\n				if (room.socket !== ws) return;\n				if (!queued(\"down\")) return onRoomMessage(e.data);\n				shaped(() => {\n					if (room.socket === ws) onRoomMessage(e.data);\n				}, \"down\");\n			};\n			ws.onclose = (e) => {\n				const closed = () => {\n					if (room.socket !== ws) return;\n					room.socket = void 0;\n					onSocketClosed(e.code ?? 1006);\n				};\n				if (queued(\"down\")) shaped(closed, \"down\");\n				else closed();\n			};\n		}\n		function detachSocket(close) {\n			const ws = room.socket;\n			stopHeartbeat();\n			room.ownPings.clear();\n			room.socket = void 0;\n			room.connected = false;\n			if (!ws) return;\n			if (close) closeQuietly(ws, close === \"release\" ? 1e3 : void 0);\n			else ws.onopen = ws.onmessage = ws.onclose = null;\n		}\n		function armHeartbeat() {\n			stopHeartbeat();\n			if (!room.socket || v.status === \"left\") return;\n			const inMatch = room.connected && seats.match === \"started\";\n			room.heartbeat = later(() => {\n				if (inMatch) room.heartbeat = later(() => {\n					room.heartbeat = later(reconnectSilentSocket, MATCH_HEARTBEAT_MS);\n					sendHeartbeat();\n				}, MATCH_HEARTBEAT_MS);\n				else room.heartbeat = later(reconnectSilentSocket, LIMITS.pongDeadlineMs);\n				sendHeartbeat();\n			}, inMatch ? MATCH_HEARTBEAT_MS : LIMITS.heartbeatIntervalMs);\n		}\n		function sendHeartbeat() {\n			const t = now();\n			room.ownPings.add(t);\n			while (room.ownPings.size > RECENT_PROBES) room.ownPings.delete(room.ownPings.values().next().value);\n			rawSendText({\n				type: \"nf:room:ping\",\n				protocol: current?.protocol ?? 1,\n				t\n			});\n		}\n		function stopHeartbeat() {\n			cancel(room.heartbeat);\n			room.heartbeat = void 0;\n		}\n		function reconnectSilentSocket() {\n			detachSocket(\"hold\");\n			onSocketClosed(1006);\n		}\n		function onRoomMessage(data) {\n			armHeartbeat();\n			traffic.received++;\n			if (typeof data === \"string\") return onRoomText(data);\n			const bytes = data instanceof ArrayBuffer ? new Uint8Array(data) : ArrayBuffer.isView(data) ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength) : void 0;\n			const batch = bytes ? decodeBatch(bytes) : void 0;\n			if (!batch || !batch.ok) {\n				stats.dropped++;\n				return;\n			}\n			const ws = room.socket;\n			for (const f of batch.frames) {\n				if (room.socket !== ws) return;\n				onRoomFrame(f);\n			}\n		}\n		function onRoomText(text) {\n			const r = decodeText(text);\n			const protocol = current?.protocol ?? 1;\n			if (!r.ok || validateControl(r.msg, {\n				direction: \"down\",\n				protocol\n			}).action !== \"accept\") {\n				stats.dropped++;\n				return;\n			}\n			const msg = r.msg;\n			if (msg.type === \"nf:room:pong\" && room.ownPings.delete(msg.t)) {\n				clockOffset = msg.serverTime + msg.rttMs / 2 - now();\n				return;\n			}\n			const isUpdate = msg.type === \"nf:room:player\" && msg.event === \"update\";\n			const size = hidden ? encoder.encode(JSON.stringify(pickKnownFields(msg, \"down\") ?? {})).length : 0;\n			if (hidden && isUpdate) {\n				const pid = msg.player.pid;\n				const old = heldCards.get(pid);\n				if (!hiddenFits(old ? 0 : 1, size - (old?.size ?? 0))) return hiddenCapReached();\n				const card = pickKnownFields(msg, \"down\");\n				delete card.requestId;\n				heldCards.set(pid, {\n					msg: card,\n					size\n				});\n				onRoster(msg);\n				noteInCopy(msg);\n				return changed();\n			}\n			if (hidden && msg.type === \"nf:room:player\" && msg.event === \"leave\") {\n				const held = heldCards.get(msg.player.pid);\n				if (held) {\n					heldCards.delete(msg.player.pid);\n					hiddenCount.entries -= 1;\n					hiddenCount.bytes -= held.size;\n				}\n			}\n			if (hidden && !hiddenFits(1, size)) return hiddenCapReached();\n			if (msg.type === \"nf:room:joined\") return onJoined(msg);\n			if (msg.type === \"nf:room:error\" && msg.requestId === void 0) room.lastError = {\n				code: msg.code,\n				...typeof msg.message === \"string\" ? { message: msg.message } : {}\n			};\n			onRoster(msg);\n			noteInCopy(msg);\n			if (msg.type === \"nf:room:player\") {\n				if (msg.event === \"leave\") room.others.delete(msg.player.pid);\n				else if (msg.player.pid !== options.you.pid && !msg.player.spectator) room.others.add(msg.player.pid);\n			}\n			if (msg.type === \"nf:room:left\") {\n				room.leftPosted = true;\n				room.leftReason = msg.reason;\n				endRoom(msg.reason, room.lastError);\n			}\n			const known = pickKnownFields(msg, \"down\");\n			if (known) post(known);\n			if (msg.type === \"nf:room:left\" && current) current.spent = true;\n			changed();\n		}\n		let copy;\n		function copyJoined(msg) {\n			copy = {\n				room: { ...msg.room },\n				you: { ...msg.you },\n				players: new Map(msg.players.map((p) => [p.pid, p])),\n				serverTime: msg.serverTime,\n				at: now(),\n				shared: { ...msg.shared ?? {} },\n				revs: { ...msg.revs ?? {} },\n				states: Object.fromEntries(Object.entries(msg.states ?? {}).map(([pid, st]) => [pid, { ...st }])),\n				...\"private\" in msg ? { private: msg.private } : {},\n				...msg.server ? { server: { ...msg.server } } : {}\n			};\n		}\n		function withoutRequestId(msg) {\n			const known = pickKnownFields(msg, \"down\");\n			delete known.requestId;\n			return known;\n		}\n		function noteInCopy(msg) {\n			if (!copy) return;\n			if (msg.type === \"nf:room:player\") {\n				const pid = msg.player.pid;\n				if (msg.event === \"leave\") {\n					copy.players.delete(pid);\n					if (msg.reason !== \"disconnected\") delete copy.states[pid];\n					if (copy.room.hostPid === pid) delete copy.room.hostPid;\n				} else copy.players.set(pid, msg.player);\n			} else if (msg.type === \"nf:room:host\") copy.room.hostPid = msg.pid;\n			else if (msg.type === \"nf:room:match\") {\n				copy.match = withoutRequestId(msg);\n				if (msg.phase === \"started\") copy.readyCheck = void 0;\n			} else if (msg.type === \"nf:room:readyCheck\") copy.readyCheck = withoutRequestId(msg);\n			else if (msg.type === \"nf:room:state\") {\n				if (msg.scope === \"shared\") {\n					Object.assign(copy.shared, msg.patch);\n					Object.assign(copy.revs, msg.revs);\n				} else if (msg.scope === \"player\") copy.states[msg.pid] = {\n					...copy.states[msg.pid] ?? {},\n					...msg.patch\n				};\n				else if (msg.scope === \"private\") copy.private = msg.value;\n			}\n		}\n		function onResync(requestId) {\n			const protocol = current?.protocol ?? 1;\n			if (room.control && !room.control.take(now())) return postError(\"RATE_LIMITED\", requestId, { retryAfterMs: room.control.retryAfterMs() });\n			const status = (state) => post({\n				type: \"nf:room:status\",\n				protocol,\n				state,\n				requestId\n			});\n			if (room.inRoom && room.connected && copy) {\n				status(\"joined\");\n				const serverTime = copy.serverTime + (now() - copy.at);\n				post({\n					type: \"nf:room:joined\",\n					protocol,\n					requestId,\n					room: { ...copy.room },\n					you: { ...copy.you },\n					players: [...copy.players.values()],\n					serverTime,\n					shared: { ...copy.shared },\n					revs: { ...copy.revs },\n					states: { ...copy.states },\n					...\"private\" in copy ? { private: copy.private } : {},\n					...copy.server ? { server: { ...copy.server } } : {}\n				});\n				if (copy.match) post({\n					...copy.match,\n					protocol\n				});\n				if (copy.readyCheck && copy.readyCheck.endsAt > serverTime) post({\n					...copy.readyCheck,\n					protocol\n				});\n				return;\n			}\n			if (room.inRoom || v.status === \"reconnecting\") return status(\"reconnecting\");\n			if (v.status === \"left\") {\n				status(\"ended\");\n				if (room.leftReason !== void 0) post({\n					type: \"nf:room:left\",\n					protocol,\n					reason: room.leftReason,\n					requestId\n				});\n				return;\n			}\n			status(v.status);\n		}\n		function onRoomFrame(bytes) {\n			const r = decodeFrame(bytes, { direction: \"down\" });\n			if (!r.ok) {\n				stats.dropped++;\n				return;\n			}\n			const f = r.frame;\n			if (f.reliable) {\n				if (f.seq <= (room.seqs.get(f.channel) ?? 0)) return;\n				room.seqs.set(f.channel, f.seq);\n			}\n			if (hidden && f.latestWins) {\n				const old = heldWhileHidden.get(f.channel);\n				if (!hiddenFits(old ? 0 : 1, bytes.length - (old?.length ?? 0))) return hiddenCapReached();\n				heldWhileHidden.set(f.channel, bytes.slice());\n				return;\n			}\n			if (hidden && !hiddenFits(1, bytes.length)) return hiddenCapReached();\n			postFrame(bytes);\n		}\n		function hiddenFits(entries, bytes) {\n			if (hiddenCount.entries + entries > HIDDEN_CAP_ENTRIES || hiddenCount.bytes + bytes > HIDDEN_CAP_BYTES) return false;\n			hiddenCount.entries += entries;\n			hiddenCount.bytes += bytes;\n			return true;\n		}\n		function hiddenCapReached() {\n			const ws = room.socket;\n			detachSocket();\n			try {\n				ws?.close(HIDDEN_CAP_CLOSE);\n			} catch {}\n			heldWhileHidden.clear();\n			clearHeldCards();\n			room.pending = [];\n			room.unreliable = [];\n			room.unreliableBytes = 0;\n			startOutage(false);\n			if (room.outage) room.outage.untilVisible = true;\n		}\n		function postFrame(bytes) {\n			const buffer = bytes.slice().buffer;\n			current?.port.postMessage(buffer, [buffer]);\n		}\n		function onJoined(msg) {\n			const first = !room.inRoom;\n			room.inRoom = true;\n			room.connected = true;\n			room.opening = false;\n			room.seqs.clear();\n			const t = now();\n			room.control = new Bucket(limits.maxMessagesPerSecond, t);\n			room.input = new Bucket(limits.maxInputHz, t);\n			room.others = new Set(msg.players.filter((p) => p.pid !== msg.you.pid && !p.spectator).map((p) => p.pid));\n			if (msg.room?.id) room.roomId = msg.room.id;\n			if (typeof msg.room?.mode === \"string\") room.mode = msg.room.mode;\n			if (typeof msg.server?.id === \"string\") seats.server = msg.server.id;\n			seats.live = true;\n			seats.id = room.roomId;\n			if (typeof msg.serverTime === \"number\") clockOffset = msg.serverTime - now();\n			seats.you = msg.you.pid;\n			seats.spectator = seats.spectator || msg.room?.spectator === true;\n			setHost(msg.room?.hostPid ?? msg.players.find((p) => p.host === true)?.pid);\n			seats.players = msg.players.filter((p) => !p.spectator).map(seatOf);\n			if (room.outage) {\n				cancel(room.outage.timer);\n				cancel(room.outage.deadline);\n				room.outage = void 0;\n			}\n			closeSuperseded(SUPERSEDED_CLOSE);\n			v.status = \"joined\";\n			v.seatLost = false;\n			if (room.rejoinFromRecord && first) {\n				v.backInMatch = true;\n				backInMatchTimer = later(() => {\n					clearBackInMatch();\n					changed();\n				}, ROOM_NOTICE_MS);\n			}\n			if (seats.match === \"started\") armHeartbeat();\n			room.rejoinFromRecord = false;\n			finishHeldOpen();\n			clearHeldSeat();\n			record();\n			copyJoined(msg);\n			clearHeldCards();\n			const known = pickKnownFields(msg, \"down\");\n			delete known.requestId;\n			post(known);\n			if (room.wantReady !== void 0) rawSendText({\n				type: \"nf:room:ready\",\n				protocol: current?.protocol ?? 1,\n				ready: room.wantReady\n			});\n			room.wantReady = void 0;\n			const queued = room.queue;\n			room.queue = [];\n			for (const q of queued) if (\"msg\" in q) sendControl(q.msg);\n			else sendFrame(q.frame, q.info);\n			changed();\n		}\n		function forwardControl(msg) {\n			if (!room.inRoom) return postError(\"NOT_IN_ROOM\", msg.requestId);\n			if (!room.connected) {\n				if (room.queue.length < QUEUE_LIMIT) room.queue.push({ msg });\n				else backpressure(msg.requestId);\n				return;\n			}\n			sendControl(msg);\n		}\n		function updateBlocked() {\n			const buffered = room.socket?.bufferedAmount ?? 0;\n			if (buffered > RELIABLE_HIGH) room.blocked = true;\n			else if (buffered < UNRELIABLE_HIGH) room.blocked = false;\n		}\n		function backpressure(requestId) {\n			if (typeof requestId === \"string\") return postError(\"BACKPRESSURE\", requestId);\n			const t = now();\n			if (t - room.limitedAt.backpressure < 1e3) return;\n			room.limitedAt.backpressure = t;\n			postError(\"BACKPRESSURE\");\n		}\n		function rateLimited(which, bucket, requestId) {\n			if (typeof requestId === \"string\") return postError(\"RATE_LIMITED\", requestId, { retryAfterMs: bucket.retryAfterMs() });\n			const t = now();\n			if (t - room.limitedAt[which] < 1e3) return;\n			room.limitedAt[which] = t;\n			postError(\"RATE_LIMITED\", void 0, { retryAfterMs: bucket.retryAfterMs() });\n		}\n		function sendControl(msg) {\n			if (!room.socket) return;\n			if (room.socket.readyState !== 1) return typeof msg.requestId === \"string\" ? postError(\"BACKPRESSURE\", msg.requestId) : void 0;\n			updateBlocked();\n			if (room.blocked) return backpressure(msg.requestId);\n			if (msg.type !== \"nf:room:ping\" && room.control && !room.control.take(now())) return rateLimited(\"control\", room.control, msg.requestId);\n			rawSendText(msg);\n		}\n		function rawSendText(msg) {\n			if (!room.socket || room.socket.readyState !== 1) return;\n			flushFrames();\n			sendShaped(JSON.stringify(msg));\n		}\n		const queued = (way) => shaping.delayMs > 0 || lanes[way].length > 0;\n		function shaped(fn, way) {\n			const lane = lanes[way];\n			lane.push({\n				due: Math.max(now() + shaping.delayMs, lane.at(-1)?.due ?? 0),\n				fn\n			});\n			if (lane.length === 1) armLane(way);\n		}\n		function armLane(way) {\n			cancel(laneTimers[way]);\n			const head = lanes[way][0];\n			laneTimers[way] = head ? later(() => drainLane(way), head.due - now()) : void 0;\n		}\n		function drainLane(way) {\n			const lane = lanes[way];\n			let failure;\n			try {\n				while (lane.length && lane[0].due <= now()) try {\n					lane.shift().fn();\n				} catch (error) {\n					failure ??= { error };\n				}\n			} finally {\n				armLane(way);\n			}\n			if (failure) throw failure.error;\n		}\n		function sendShaped(data) {\n			const ws = room.socket;\n			traffic.sent++;\n			traffic.bytes += typeof data === \"string\" ? encoder.encode(data).length : data.byteLength ?? 0;\n			if (!queued(\"up\")) return ws.send(data);\n			shaped(() => {\n				if (room.socket === ws && ws.readyState === 1) ws.send(data);\n			}, \"up\");\n		}\n		function setNetwork(profile) {\n			const p = NETWORK_PROFILES[profile];\n			if (!p) return;\n			shaping.profile = profile;\n			shaping.delayMs = p.delayMs;\n			shaping.loss = p.loss;\n			changed();\n		}\n		function sendFrame(bytes, f) {\n			if (!room.socket || room.socket.readyState !== 1) return;\n			if (!f.reliable && shaping.loss && random() < shaping.loss) return;\n			if (f.reliable) {\n				updateBlocked();\n				if (room.blocked) return backpressure();\n			}\n			const bucket = f.kind === 1 ? room.input : room.control;\n			if (bucket && !bucket.take(now())) return rateLimited(f.kind === 1 ? \"input\" : \"control\", bucket);\n			if (!f.reliable && (room.socket.bufferedAmount ?? 0) > UNRELIABLE_HIGH) {\n				room.unreliable.push(bytes);\n				room.unreliableBytes += bytes.length;\n				while (room.unreliableBytes > UNRELIABLE_HIGH && room.unreliable.length > 1) room.unreliableBytes -= room.unreliable.shift().length;\n				backpressure();\n				if (room.drainTimer === void 0) room.drainTimer = later(drainUnreliable, DRAIN_POLL_MS);\n				return;\n			}\n			if (room.unreliable.length) moveUnreliable();\n			room.pending.push(bytes);\n			if (room.flushTimer === void 0) room.flushTimer = later(flushFrames, 0);\n		}\n		function moveUnreliable() {\n			room.pending.push(...room.unreliable);\n			room.unreliable = [];\n			room.unreliableBytes = 0;\n		}\n		function drainUnreliable() {\n			room.drainTimer = void 0;\n			if (!room.unreliable.length || !room.socket || room.socket.readyState !== 1) return;\n			if ((room.socket.bufferedAmount ?? 0) > UNRELIABLE_HIGH) {\n				room.drainTimer = later(drainUnreliable, DRAIN_POLL_MS);\n				return;\n			}\n			moveUnreliable();\n			flushFrames();\n		}\n		function flushFrames() {\n			cancel(room.flushTimer);\n			room.flushTimer = void 0;\n			if (!room.pending.length) return;\n			const frames = room.pending;\n			room.pending = [];\n			if (!room.socket || room.socket.readyState !== 1) return;\n			const batch = encodeBatch(frames);\n			if (batch.ok) for (const m of batch.messages) sendShaped(m);\n		}\n		function onSocketClosed(code) {\n			stopHeartbeat();\n			room.ownPings.clear();\n			room.connected = false;\n			room.pending = [];\n			room.unreliable = [];\n			room.unreliableBytes = 0;\n			if (stopped || room.leaving || v.status === \"left\") return;\n			if (!room.inRoom && !room.outage) {\n				room.opening = false;\n				if (!closeReason(code).reconnect) return endRoom(code);\n				return startOutage(code === 1013);\n			}\n			if (!closeReason(code).reconnect) return endRoom(code);\n			startOutage(code === 1013);\n		}\n		function startOutage(backoffFirst, schedule = true) {\n			if (!room.outage) {\n				room.outage = {\n					attempt: 0,\n					startedAt: now(),\n					backoffFirst,\n					deadline: later(giveUp, LIMITS.seatHeldMs)\n				};\n				v.status = \"reconnecting\";\n				changed();\n			}\n			if (schedule) scheduleAttempt();\n		}\n		function scheduleAttempt(wait) {\n			const o = room.outage;\n			const k = ++o.attempt;\n			const [lo, hi] = wait ?? (k === 1 && o.backoffFirst ? [LIMITS.reconnectMaxMs / 2, LIMITS.reconnectMaxMs] : [LIMITS.reconnectMinMs, Math.min(LIMITS.reconnectMaxMs, LIMITS.reconnectMinMs * 2 ** k)]);\n			postStatus(\"reconnecting\", {\n				attempt: k,\n				deadlineMs: Math.max(0, Math.round(o.startedAt + LIMITS.seatHeldMs - now()))\n			});\n			o.timer = later(attempt, lo + random() * (hi - lo));\n		}\n		function retryLater(t) {\n			const o = room.outage;\n			if (t.network || t.code !== \"RATE_LIMITED\" && t.code !== \"ACCOUNT_EGRESS\") return scheduleAttempt();\n			const left = o.startedAt + LIMITS.seatHeldMs - now();\n			if (t.code === \"ACCOUNT_EGRESS\") {\n				const wait = Math.max(LIMITS.reconnectMinMs, t.retryAfterMs ?? ACCOUNT_EGRESS_WAIT_MS);\n				if (wait >= left) return room.inRoom ? giveUp() : refusedFromRecord(t.code);\n				return scheduleAttempt([wait, Math.max(wait, Math.min(wait * 1.5, left - 1))]);\n			}\n			const k = o.rateLimited = (o.rateLimited ?? 0) + 1;\n			if (k >= RATE_LIMITED_REJOINS || (t.retryAfterMs ?? 0) > left) return room.inRoom ? giveUp() : refusedFromRecord(t.code);\n			const base = Math.max(RATE_LIMITED_WAIT_MS * 2 ** (k - 1), t.retryAfterMs ?? 0);\n			scheduleAttempt([base, base * 1.5]);\n		}\n		function attempt() {\n			const o = room.outage;\n			if (!o || stopped || room.leaving) return;\n			if (now() - o.startedAt >= LIMITS.seatHeldMs) return giveUp();\n			if (o.untilVisible && hidden) {\n				o.waiting = true;\n				return;\n			}\n			const gen = ++room.requestGen;\n			ticket(rejoinBody()).then((t) => {\n				if (room.outage !== o || stopped || room.leaving || gen !== room.requestGen) return;\n				if (t.ok) return openSocket(t.ticket);\n				if (t.network || Object.hasOwn(ERROR_CODES, t.code) && ERROR_CODES[t.code].retryable) return retryLater(t);\n				finishHeldOpen(t.code);\n				if (!room.inRoom && room.rejoinFromRecord) return refusedFromRecord(t.code);\n				giveUp();\n			});\n		}\n		function giveUp() {\n			if (room.outage) {\n				cancel(room.outage.timer);\n				cancel(room.outage.deadline);\n				room.outage = void 0;\n			}\n			detachSocket();\n			closeSuperseded(1e3);\n			v.seatLost = true;\n			endRoom(\"error\");\n		}\n		function endRoom(codeOrReason, error) {\n			const reason = typeof codeOrReason === \"string\" ? codeOrReason : codeOrReason === 4003 ? \"kicked\" : codeOrReason === 4e3 || codeOrReason === 1e3 ? \"room-closed\" : \"error\";\n			room.requestGen++;\n			closeSuperseded(1e3);\n			if (room.outage) {\n				cancel(room.outage.timer);\n				cancel(room.outage.deadline);\n				room.outage = void 0;\n			}\n			const superseded = codeOrReason === SUPERSEDED_CLOSE;\n			if (room.roomId) lastEnded = {\n				roomId: room.roomId,\n				...room.mode ? { mode: room.mode } : {},\n				...current ? { doc: current } : {},\n				...superseded ? {\n					superseded: true,\n					...room.seatId ? { seatId: room.seatId } : {}\n				} : {}\n			};\n			room.inRoom = false;\n			room.connected = false;\n			room.opening = false;\n			room.wantReady = void 0;\n			room.others.clear();\n			room.queue = [];\n			finishHeldOpen(reason === \"kicked\" ? \"KICKED\" : reason === \"room-closed\" ? \"ROOM_NOT_FOUND\" : \"NOT_IN_ROOM\");\n			clearHeldSeat();\n			forget();\n			if (!v.ended) {\n				const closedFallback = reason === \"room-closed\" && !seats.desync && now() - seats.overAt > MATCH_END_GRACE_MS;\n				v.ended = {\n					reason,\n					desync: seats.desync,\n					seatLost: v.seatLost,\n					...error && { error },\n					...closedFallback && { closedFallback: true },\n					...superseded && { superseded: true }\n				};\n				showLeftNotice();\n			}\n			seats.live = false;\n			v.status = \"left\";\n			stopHeartbeat();\n			clearBackInMatch();\n			if (!room.leftPosted) {\n				room.leftPosted = true;\n				room.leftReason = reason;\n				tellLeft(reason);\n			}\n			changed();\n		}\n		function leaveRoom(tellGame, overlay = false) {\n			const wasActive = room.inRoom || room.opening || room.socket !== void 0 || room.outage !== void 0;\n			if (tellGame && room.inRoom) showLeftNotice();\n			if (!tellGame) clearLeftNotice();\n			clearBackInMatch();\n			room.leaving = true;\n			room.requestGen++;\n			switching = void 0;\n			releaseFresh();\n			cancelHeldRejoin();\n			if (overlay) holdSeatAfterLeave();\n			else clearHeldSeat();\n			detachSocket(heldSeat ? \"hold\" : \"release\");\n			closeSuperseded(heldSeat ? void 0 : 1e3);\n			if (room.outage) {\n				cancel(room.outage.timer);\n				cancel(room.outage.deadline);\n				room.outage = void 0;\n			}\n			room.inRoom = room.connected = room.opening = false;\n			room.wantReady = void 0;\n			room.others.clear();\n			room.queue = [];\n			if (!heldSeat) forget();\n			room.roomId = room.seatId = void 0;\n			seats.live = false;\n			if (wasActive || tellGame) {\n				v.status = \"left\";\n				if (tellGame && !room.leftPosted) {\n					room.leftPosted = true;\n					room.leftReason = \"left\";\n					tellLeft(\"left\");\n				}\n			}\n			room.leaving = false;\n			changed();\n		}\n		const uploads = new Map();\n		function socialFailed(requestId, code) {\n			uploads.delete(requestId);\n			post({\n				type: \"nf:social:result\",\n				protocol: current?.protocol ?? 1,\n				requestId,\n				ok: false,\n				code\n			});\n		}\n		function onSocial(msg) {\n			if (msg.type === \"nf:social:show\") return void (options.enabled && options.onSocialShow?.(msg.board));\n			const requestId = msg.requestId;\n			if (!options.enabled) return socialFailed(requestId, \"MULTIPLAYER_OFF\");\n			if (options.socialRefused?.()) return socialFailed(requestId, \"NOT_ALLOWED\");\n			if (msg.type === \"nf:social:chunk\") return onChunk(msg);\n			const { type, protocol: _protocol, requestId: _id, ...fields } = pickKnownFields(msg, \"up\");\n			if (Object.hasOwn(UPLOAD_CAPS, type)) {\n				if (!(Number.isInteger(fields.size) && fields.size > 0 && fields.size <= UPLOAD_CAPS[type])) return socialFailed(requestId, \"TOO_LARGE\");\n				if (!uploads.has(requestId) && uploads.size >= UPLOADS_WAITING) socialFailed(uploads.keys().next().value, \"RATE_LIMITED\");\n				uploads.set(requestId, {\n					op: type,\n					body: fields,\n					size: fields.size,\n					parts: [],\n					total: 0,\n					next: 0\n				});\n				return;\n			}\n			socialCall(type, fields, requestId);\n		}\n		function onChunk(msg) {\n			const requestId = msg.requestId;\n			const up = uploads.get(requestId);\n			if (!up) return socialFailed(requestId, \"BAD_REQUEST\");\n			const bytes = new Uint8Array(msg.bytes);\n			if (msg.index !== up.next || up.total + bytes.length > up.size) return socialFailed(requestId, \"BAD_REQUEST\");\n			up.parts.push(bytes);\n			up.total += bytes.length;\n			up.next++;\n			if (!msg.last) return;\n			uploads.delete(requestId);\n			if (up.total !== up.size) return socialFailed(requestId, \"BAD_REQUEST\");\n			const whole = new Uint8Array(up.total);\n			let at = 0;\n			for (const p of up.parts) {\n				whole.set(p, at);\n				at += p.length;\n			}\n			socialCall(up.op, {\n				...up.body,\n				bytes: base64(whole)\n			}, requestId);\n		}\n		async function socialCall(type, fields, requestId) {\n			const op = type.slice(10).replace(/:/g, \"/\");\n			let result;\n			try {\n				const res = await fetchFn(`/api/games/${encodeURIComponent(options.gameId)}/social/${op}`, {\n					method: \"POST\",\n					credentials: \"same-origin\",\n					headers: { \"content-type\": \"application/json\" },\n					body: JSON.stringify({\n						versionId: options.versionId,\n						...fields,\n						idempotencyKey: requestId\n					})\n				});\n				const answer = await res.json().catch(() => ({}));\n				result = res.ok ? {\n					type: \"nf:social:result\",\n					protocol: current?.protocol ?? 1,\n					requestId,\n					ok: true,\n					...answer?.data !== void 0 ? { data: answer.data } : {}\n				} : {\n					type: \"nf:social:result\",\n					protocol: current?.protocol ?? 1,\n					requestId,\n					ok: false,\n					code: typeof answer?.code === \"string\" ? answer.code : \"SERVER_ERROR\",\n					...Number.isInteger(answer?.retryAfterMs) && answer.retryAfterMs >= 0 ? { retryAfterMs: answer.retryAfterMs } : {}\n				};\n			} catch {\n				result = {\n					type: \"nf:social:result\",\n					protocol: current?.protocol ?? 1,\n					requestId,\n					ok: false,\n					code: \"NETWORK\"\n				};\n			}\n			if (!stopped) post(result);\n		}\n		let hidden = doc?.visibilityState === \"hidden\";\n		const heldWhileHidden = new Map();\n		const heldCards = new Map();\n		function clearHeldCards() {\n			for (const held of heldCards.values()) {\n				hiddenCount.entries -= 1;\n				hiddenCount.bytes -= held.size;\n			}\n			heldCards.clear();\n		}\n		const hiddenCount = {\n			entries: 0,\n			bytes: 0\n		};\n		const onVisibility = () => {\n			const nowHidden = doc?.visibilityState === \"hidden\";\n			if (nowHidden === hidden) return;\n			hidden = nowHidden;\n			if (hidden) {\n				hiddenCount.entries = hiddenCount.bytes = 0;\n				return post({\n					type: \"nf:room:visibility\",\n					protocol: current?.protocol ?? 1,\n					visible: false\n				});\n			}\n			for (const bytes of heldWhileHidden.values()) postFrame(bytes);\n			heldWhileHidden.clear();\n			for (const held of heldCards.values()) post(held.msg);\n			heldCards.clear();\n			post({\n				type: \"nf:room:visibility\",\n				protocol: current?.protocol ?? 1,\n				visible: true\n			});\n			const o = room.outage;\n			if (o?.waiting) {\n				o.waiting = false;\n				attempt();\n			}\n		};\n		restoreHold();\n		options.window.addEventListener(\"message\", onWindowMessage);\n		doc?.addEventListener(\"visibilitychange\", onVisibility);\n		return {\n			view,\n			stats: () => ({ ...stats }),\n			generation: () => current?.echoed ? current.generation : void 0,\n			answer(generation, msg) {\n				if (!stopped && current?.echoed && current.generation === generation) post(msg);\n			},\n			seat(kind, mode, fields, seated, generation) {\n				const route = kind === \"create\" ? \"rooms\" : void 0;\n				return enter(mode, kind === \"create\" ? {\n					mode,\n					...fields\n				} : {\n					mode,\n					intent: kind,\n					...fields\n				}, route, void 0, void 0, seated, {\n					switch: true,\n					...generation === void 0 ? {} : { generation }\n				});\n			},\n			busy,\n			heldRoom,\n			leaveQuietly: () => {\n				cancelNext();\n				leaveRoom(false);\n			},\n			quickplay: (mode, o) => quickplay(mode, o?.entryId),\n			create: (mode, o) => enter(mode, {\n				mode,\n				...o?.test ? { test: true } : {}\n			}, \"rooms\"),\n			join: (code, mode, o) => enter(mode, {\n				mode,\n				intent: \"join\",\n				code,\n				...o?.testSeat !== void 0 ? { testSeat: o.testSeat } : {}\n			}),\n			watch: (code, mode) => enter(mode, {\n				mode,\n				intent: \"spectate\",\n				code\n			}),\n			world: (worldId, mode) => enter(mode, {\n				mode,\n				intent: \"world\",\n				worldId\n			}),\n			rejoin: rejoinHeldSeat,\n			playHere,\n			next: nextRoom,\n			network: setNetwork,\n			traffic: () => ({ ...traffic }),\n			ready(ready) {\n				if (room.connected) rawSendText({\n					type: \"nf:room:ready\",\n					protocol: current?.protocol ?? 1,\n					ready\n				});\n				else if (room.inRoom || room.opening) room.wantReady = ready;\n			},\n			start: () => hostSends({\n				type: \"nf:room:start\",\n				protocol: current?.protocol ?? 1\n			}),\n			cancelStart: () => hostSends({\n				type: \"nf:room:start\",\n				protocol: current?.protocol ?? 1,\n				cancel: true\n			}),\n			readyCheck: () => hostSends({\n				type: \"nf:room:readyCheck\",\n				protocol: current?.protocol ?? 1\n			}),\n			serverDecide(decision, shared) {\n				if (!room.connected) return false;\n				rawSendText({\n					type: \"nf:room:server\",\n					protocol: current?.protocol ?? 1,\n					decision,\n					...decision === \"keep\" && shared ? { shared } : {}\n				});\n				return true;\n			},\n			serverNow: () => clockOffset === void 0 ? void 0 : now() + clockOffset,\n			solo(kind) {\n				if (!stopped && !busy()) post({\n					type: \"nf:room:solo\",\n					protocol: current?.protocol ?? 1,\n					mode: room.mode ?? \"default\",\n					kind\n				});\n			},\n			freshFrame() {\n				freshExpected = !stopped && Boolean(current?.spent);\n				return freshExpected;\n			},\n			frameLoaded() {\n				if (current && current.epoch < loads) closeDoc(current);\n				loads++;\n			},\n			leave: () => {\n				cancelNext();\n				leaveRoom(true, leaveHolds());\n			},\n			stop() {\n				if (stopped) return;\n				if (stale) cancel(stale.timer);\n				closeQuietly(stale?.ws, 1e3);\n				stale = void 0;\n				cancelNext();\n				leaveRoom(false);\n				stopped = true;\n				releaseFresh();\n				options.window.removeEventListener(\"message\", onWindowMessage);\n				doc?.removeEventListener(\"visibilitychange\", onVisibility);\n				cancel(room.flushTimer);\n				cancel(room.drainTimer);\n				cancel(laneTimers.up);\n				cancel(laneTimers.down);\n				closeDoc(current);\n			}\n		};\n	}\n	//#endregion\n	//#region app/lib/mp-shell-ops.ts\n	const SHELL_CAPABILITIES = [\"mp-lobbies\", \"mp-servers\"];\n	const WEB_CODES = { SERVERS_NEED_PRO: \"NOT_ALLOWED\" };\n	const known = (code) => Object.hasOwn(WEB_CODES, code) ? WEB_CODES[code] : Object.hasOwn(ERROR_CODES, code) ? code : void 0;\n	const mpFail = (code, extra = {}) => {\n		const mapped = known(code) ?? \"SERVER_ERROR\";\n		return {\n			code: mapped,\n			retryable: ERROR_CODES[mapped].retryable,\n			...extra\n		};\n	};\n	const refused = (code, extra) => ({\n		ok: false,\n		error: mpFail(code, extra)\n	});\n	const done = (value) => value === void 0 ? { ok: true } : {\n		ok: true,\n		value\n	};\n	async function webRefusal(res) {\n		const body = await res.json().catch(() => ({}));\n		const code = typeof body?.code === \"string\" && known(body.code) || (res.status === 429 ? \"RATE_LIMITED\" : res.status === 404 ? \"MULTIPLAYER_OFF\" : \"SERVER_ERROR\");\n		return refused(code, {\n			...typeof body?.error === \"string\" ? { message: body.error } : {},\n			...typeof body?.retryAfterMs === \"number\" ? { retryAfterMs: body.retryAfterMs } : code === \"RATE_LIMITED\" ? { retryAfterMs: 1e3 } : {},\n			...typeof body?.reason === \"string\" ? { reason: body.reason } : {},\n			...typeof body?.field === \"string\" && /^[A-Za-z0-9_-]{1,64}$/.test(body.field) ? { field: body.field } : {}\n		});\n	}\n	async function ask(ctx, path, body) {\n		try {\n			return { res: await ctx.fetch(path, body === void 0 ? { credentials: \"same-origin\" } : {\n				method: \"POST\",\n				credentials: \"same-origin\",\n				headers: { \"content-type\": \"application/json\" },\n				body: JSON.stringify(body)\n			}) };\n		} catch {\n			return refused(\"NETWORK\");\n		}\n	}\n	async function serveRoomOp(req, ctx) {\n		const args = req.args;\n		if (req.op === \"listServers\" || req.op === \"joinServer\" || req.op === \"serverDecide\") return serveServerOp(req, ctx);\n		switch (req.op) {\n			case \"listRooms\": {\n				if (!ctx.game) return refused(\"UNSUPPORTED\", { message: \"listRooms isn't served here.\" });\n				const query = new URLSearchParams({ open: \"1\" });\n				if (typeof args.mode === \"string\") query.set(\"mode\", args.mode);\n				if (args.where !== void 0) query.set(\"where\", JSON.stringify(args.where));\n				if (args.limit !== void 0) query.set(\"limit\", String(args.limit));\n				const asked = await ask(ctx, `/api/games/${encodeURIComponent(ctx.game.id)}/rooms?${query}`);\n				if (!(\"res\" in asked)) return asked;\n				if (!asked.res.ok) return webRefusal(asked.res);\n				const answer = await asked.res.json().catch(() => void 0);\n				return Array.isArray(answer?.rooms) ? done(answer.rooms) : refused(\"SERVER_ERROR\");\n			}\n			case \"count\": return refused(\"UNSUPPORTED\", { message: `${req.op} isn't served yet.` });\n		}\n		const view = ctx.bridge.view();\n		const room = view.room;\n		const roomId = view.roomId ?? room?.id;\n		if (!room || !roomId || !ctx.bridge.busy()) return refused(\"NOT_IN_ROOM\", { message: \"Not in a room.\" });\n		const post = async (route, body) => {\n			try {\n				const res = await ctx.fetch(`/api/rooms/${encodeURIComponent(roomId)}/${route}`, {\n					method: \"POST\",\n					credentials: \"same-origin\",\n					headers: { \"content-type\": \"application/json\" },\n					body: JSON.stringify(body)\n				});\n				return res.ok ? done() : webRefusal(res);\n			} catch {\n				return refused(\"NETWORK\");\n			}\n		};\n		const isHost = room.you !== void 0 && room.hostPid === room.you;\n		switch (req.op) {\n			case \"copyInvite\": {\n				const url = ctx.inviteUrl();\n				if (!url) return refused(\"NOT_IN_ROOM\", { message: \"This room has no invite link.\" });\n				try {\n					await ctx.window.navigator?.clipboard?.writeText?.(url);\n					return done({\n						copied: typeof ctx.window.navigator?.clipboard?.writeText === \"function\",\n						url\n					});\n				} catch {\n					return done({\n						copied: false,\n						url\n					});\n				}\n			}\n			case \"shareInvite\": {\n				const url = ctx.inviteUrl();\n				if (!url) return refused(\"NOT_IN_ROOM\", { message: \"This room has no invite link.\" });\n				if (typeof ctx.window.navigator?.share !== \"function\") return done({ shared: false });\n				try {\n					await ctx.window.navigator.share({\n						url,\n						...typeof args.text === \"string\" ? { text: args.text } : {}\n					});\n					return done({ shared: true });\n				} catch {\n					return done({ shared: false });\n				}\n			}\n			case \"setReady\":\n				ctx.bridge.ready(args.ready === true);\n				return done();\n			case \"start\":\n			case \"playAgain\":\n				if (ctx.startOf(room.mode) === \"auto\") return refused(\"NOT_ALLOWED\", { message: \"This room starts by itself.\" });\n				if (!isHost) return refused(\"HOST_ONLY\", { message: \"Only the host can start.\" });\n				if (req.op === \"start\" && room.match !== \"waiting\") return refused(\"NOT_ALLOWED\", { message: \"The match has started.\" });\n				if (req.op === \"playAgain\" && room.match !== \"over\") return refused(\"NOT_ALLOWED\", { message: \"The match isn't over.\" });\n				ctx.bridge.start();\n				return done();\n			case \"setMeta\":\n			case \"setAccess\": {\n				const route = req.op === \"setMeta\" ? \"meta\" : \"access\";\n				const asked = await ask(ctx, `/api/rooms/${encodeURIComponent(roomId)}/${route}`, req.op === \"setMeta\" ? { meta: args.meta } : { access: args.access });\n				if (!(\"res\" in asked)) return asked;\n				if (!asked.res.ok) return webRefusal(asked.res);\n				return done(await asked.res.json().catch(() => void 0));\n			}\n			case \"kick\": return post(\"kick\", {\n				pid: args.pid,\n				...args.ban ? { ban: args.ban } : {},\n				...args.hours !== void 0 ? { hours: args.hours } : {}\n			});\n			case \"report\": return post(\"reports\", {\n				pid: args.pid,\n				reason: args.reason\n			});\n			case \"block\":\n			case \"unblock\": return post(\"blocks\", {\n				pid: args.pid,\n				blocked: req.op === \"block\"\n			});\n		}\n		return refused(\"UNSUPPORTED\", { message: `${req.op} isn't served here.` });\n	}\n	async function serveServerOp(req, ctx) {\n		const args = req.args;\n		const bridge = ctx.bridge;\n		switch (req.op) {\n			case \"listServers\":\n				if (!ctx.gamePath) return refused(\"UNSUPPORTED\", { message: \"Servers aren't served here.\" });\n				try {\n					const res = await ctx.fetch(`${ctx.gamePath}/servers`, { credentials: \"same-origin\" });\n					if (!res.ok) return webRefusal(res);\n					const body = await res.json().catch(() => ({}));\n					return done(Array.isArray(body?.servers) ? body.servers : []);\n				} catch {\n					return refused(\"NETWORK\");\n				}\n			case \"joinServer\": {\n				const id = String(args.id);\n				const v = bridge.view();\n				if (v.status === \"connecting\" && !v.room) return refused(\"ALREADY_IN_ROOM\");\n				return new Promise((settle) => {\n					let answered = false;\n					bridge.seat(\"server\", \"\", { serverId: id }, (t) => {\n						answered = true;\n						ctx.seatedServer?.(id);\n						settle(done({\n							roomId: t.roomId,\n							server: id,\n							...ctx.serverInviteUrl ? { inviteUrl: ctx.serverInviteUrl(id) } : {},\n							...t.mode ? { mode: t.mode } : {},\n							...t.maxPlayers ? { maxPlayers: t.maxPlayers } : {},\n							access: \"public\",\n							isHost: false\n						}));\n					}, ctx.generation).then((r) => {\n						if (answered) return;\n						if (r.ok) return settle(refused(\"NOT_IN_ROOM\"));\n						settle(refused(r.code === \"BUSY\" ? \"ALREADY_IN_ROOM\" : r.code, {\n							...r.retryAfterMs !== void 0 ? { retryAfterMs: r.retryAfterMs } : {},\n							...r.reason ? { reason: r.reason } : {}\n						}));\n					});\n				});\n			}\n			case \"serverDecide\": {\n				const room = bridge.view().room;\n				if (!room || !bridge.busy()) return refused(\"NOT_IN_ROOM\", { message: \"Not in a room.\" });\n				if (room.you === void 0 || room.hostPid !== room.you) return refused(\"HOST_ONLY\", { message: \"Only the host decides.\" });\n				if (typeof bridge.serverDecide !== \"function\") return refused(\"UNSUPPORTED\", { message: \"serverDecide isn't served here.\" });\n				if (!bridge.serverDecide(args.decision, args.shared)) return refused(\"NOT_IN_ROOM\", { message: \"Not connected to the server.\" });\n				return done();\n			}\n		}\n		return refused(\"UNSUPPORTED\", { message: `${req.op} isn't served here.` });\n	}\n	//#endregion\n	//#region app/lib/mp-shell.ts\n	const ROOM_CODE_RE = new RegExp(`^[${ROOM_CODE_ALPHABET}]{4,6}$`, \"i\");\n	const SERVER_ID_RE = /^[a-z0-9-]{1,32}$/;\n	const WAITING = 16;\n	const SEEN_IDS = 256;\n	const LINK_KEYS = [\n		\"room\",\n		\"server\",\n		\"invite\"\n	];\n	const UNPINNED_OPS = new Set([\n		\"copyInvite\",\n		\"shareInvite\",\n		\"setReady\",\n		\"start\",\n		\"playAgain\"\n	]);\n	function readLaunch(href) {\n		let url;\n		try {\n			url = new URL(href);\n		} catch {\n			return null;\n		}\n		const room = url.searchParams.get(\"room\");\n		const server = url.searchParams.get(\"server\");\n		if (room !== null) return ROOM_CODE_RE.test(room) ? { room: room.toUpperCase() } : null;\n		if (server !== null) return SERVER_ID_RE.test(server) ? { server } : null;\n		return null;\n	}\n	function withoutLink(href) {\n		let url;\n		try {\n			url = new URL(href);\n		} catch {\n			return;\n		}\n		if (!LINK_KEYS.some((k) => url.searchParams.has(k))) return void 0;\n		for (const k of LINK_KEYS) url.searchParams.delete(k);\n		return `${url.pathname}${url.search}${url.hash}`;\n	}\n	const fail = (code, extra = {}) => ({\n		code: Object.hasOwn(ERROR_CODES, code) ? code : \"SERVER_ERROR\",\n		retryable: (Object.hasOwn(ERROR_CODES, code) ? ERROR_CODES[code] : ERROR_CODES.SERVER_ERROR).retryable,\n		...extra\n	});\n	function mountMpShell(options) {\n		const link = readLaunch(options.location.href);\n		let linkSpent = false;\n		const clean = withoutLink(options.location.href);\n		if (clean !== void 0) options.history.replaceState(options.history.state, \"\", clean);\n		let session;\n		const current = () => session ?? options.session;\n		let pinned;\n		const person = () => pinned ??= current();\n		let identityChanged = false;\n		const fetchFn = options.env?.fetch ?? ((input, init) => globalThis.fetch(input, init));\n		const gamePath = `/api/games/${encodeURIComponent(options.game.id)}`;\n		const foundOf = (body) => ({\n			...typeof body?.mode === \"string\" ? { mode: body.mode } : {},\n			...Number.isInteger(body?.maxPlayers) && body.maxPlayers > 0 ? { maxPlayers: body.maxPlayers } : {},\n			...body?.access === \"private\" || body?.access === \"public\" ? { access: body.access } : {}\n		});\n		let lookup;\n		const lookUp = () => !link?.room || !options.enabled ? Promise.resolve({}) : lookup ??= (async () => {\n			try {\n				const res = await fetchFn(`${gamePath}/rooms/${encodeURIComponent(link.room)}`, { credentials: \"same-origin\" });\n				if (!res.ok) return {};\n				const body = await res.json().catch(() => ({}));\n				return {\n					...typeof body?.host === \"string\" && body.host ? { invitedBy: body.host } : {},\n					...foundOf(body)\n				};\n			} catch {\n				return {};\n			}\n		})();\n		if (link?.room && !options.ready) lookUp();\n		const lookUpCode = async (code) => {\n			try {\n				const res = await fetchFn(`${gamePath}/rooms/${encodeURIComponent(code)}`, { credentials: \"same-origin\" });\n				return foundOf(res.ok ? await res.json().catch(() => ({})) : {});\n			} catch {\n				return {};\n			}\n		};\n		const docs = new Map();\n		const docOf = (generation) => {\n			let d = docs.get(generation);\n			if (!d) {\n				d = {\n					seen: new Set(),\n					waiting: 0\n				};\n				docs.set(generation, d);\n			}\n			return d;\n		};\n		const bridge = createRoomBridge({\n			gameId: options.game.id,\n			versionId: options.version.id,\n			playerPath: options.version.playerPath,\n			frame: options.frame,\n			get enabled() {\n				return options.enabled;\n			},\n			get roomsBase() {\n				return options.roomsBase;\n			},\n			get you() {\n				const p = pinned ?? current();\n				return {\n					pid: p.pid ?? \"YOU\",\n					slot: 0,\n					name: p.name ?? \"You\",\n					color: 0,\n					you: true,\n					guest: p.guest\n				};\n			},\n			window: options.window,\n			...options.env ? { env: options.env } : {},\n			onChange: (view) => {\n				if (view.status === \"joined\") linkSpent = true;\n				if (identityChanged && (view.status === \"left\" || view.status === \"idle\") && !bridge.busy()) {\n					identityChanged = false;\n					pinned = current();\n					options.restartFrame?.();\n				}\n				options.onChange?.(view);\n			},\n			onRequest,\n			onLobby: (mode, generation) => void onLobby(mode, generation),\n			socialRefused: () => identityChanged,\n			onDocument: (generation) => {\n				for (const g of docs.keys()) if (g !== generation) docs.delete(g);\n			}\n		});\n		function answer(generation, id, result) {\n			bridge.answer(generation, {\n				type: \"nf:mp:res\",\n				protocol: 1,\n				id,\n				...result\n			});\n		}\n		function onRequest(msg, generation) {\n			if (msg.type !== \"nf:mp:req\") return;\n			const req = parseMpRequest(msg);\n			if (!req) return;\n			const d = docOf(generation);\n			if (d.seen.has(req.id)) return;\n			d.seen.add(req.id);\n			if (d.seen.size > SEEN_IDS) d.seen.delete(d.seen.values().next().value);\n			if (\"bad\" in req) return answer(generation, req.id, {\n				ok: false,\n				error: fail(\"BAD_REQUEST\")\n			});\n			if (d.waiting >= WAITING) return answer(generation, req.id, {\n				ok: false,\n				error: fail(\"RATE_LIMITED\", {\n					retryAfterMs: 1e3,\n					reason: \"busy\"\n				})\n			});\n			d.waiting++;\n			let replied = false;\n			const reply = (result) => {\n				if (replied) return;\n				replied = true;\n				d.waiting--;\n				answer(generation, req.id, result);\n			};\n			serve(req, reply, generation).catch(() => reply({\n				ok: false,\n				error: fail(\"SERVER_ERROR\")\n			}));\n		}\n		const live = (generation) => bridge.generation() === generation;\n		async function serve(req, reply, generation) {\n			await options.ready;\n			if (!live(generation)) return;\n			if (req.op === \"init\") return reply({\n				ok: true,\n				value: await initValue()\n			});\n			if (!options.enabled) return reply({\n				ok: false,\n				error: fail(\"MULTIPLAYER_OFF\")\n			});\n			switch (req.op) {\n				case \"createRoom\":\n				case \"joinRoom\":\n				case \"quickPlay\": return seat(req, reply, generation);\n			}\n			person();\n			if (identityChanged && !UNPINNED_OPS.has(req.op)) return reply({\n				ok: false,\n				error: fail(\"NOT_ALLOWED\", { reason: \"identity-changed\" })\n			});\n			if (req.op === \"unblock\") return reply({\n				ok: false,\n				error: fail(\"UNSUPPORTED\", { message: \"Players unblock from their profile.\" })\n			});\n			if (req.op === \"block\" || req.op === \"report\") {\n				const refusal = await confirmed(req, generation);\n				if (refusal === null) return;\n				if (refusal) return reply({\n					ok: false,\n					error: refusal\n				});\n			}\n			reply(await serveRoomOp(req, {\n				bridge,\n				fetch: fetchFn,\n				inviteUrl: () => seatedServer ? serverInviteUrl(seatedServer) : seatedCode ? inviteUrl(seatedCode) : void 0,\n				gamePath,\n				serverInviteUrl,\n				seatedServer: (id) => {\n					seatedServer = id;\n					seatedCode = void 0;\n				},\n				startOf: (mode) => mode ? modeOf(mode)?.start : void 0,\n				window: options.window,\n				game: {\n					id: options.game.id,\n					versionId: options.version.id\n				},\n				generation\n			}));\n		}\n		let confirming = false;\n		async function confirmed(req, generation) {\n			const args = req.args;\n			const room = bridge.view().room;\n			const target = room?.players.find((p) => p.pid === args.pid);\n			if (!room || !target) return fail(\"NOT_IN_ROOM\", { message: \"That player isn’t in this room.\" });\n			if (target.pid === room.you) return fail(\"NOT_ALLOWED\", { message: \"You can’t do that to yourself.\" });\n			if (!options.confirm) return fail(\"NOT_ALLOWED\", { reason: \"unconfirmed\" });\n			if (confirming) return fail(\"RATE_LIMITED\", { retryAfterMs: 1e3 });\n			confirming = true;\n			let yes = false;\n			try {\n				yes = await options.confirm({\n					kind: req.op,\n					name: target.name,\n					...req.op === \"report\" ? { reason: String(args.reason) } : {}\n				});\n			} catch {\n				yes = false;\n			} finally {\n				confirming = false;\n			}\n			if (!live(generation)) return null;\n			if (identityChanged) return fail(\"NOT_ALLOWED\", { reason: \"identity-changed\" });\n			return yes === true ? void 0 : fail(\"NOT_ALLOWED\", { reason: \"declined\" });\n		}\n		function heldUnlessLinked() {\n			const held = bridge.heldRoom();\n			if (!held || !link || linkSpent) return held;\n			return (\"room\" in held ? held.room === link.room : held.server === link.server) ? held : void 0;\n		}\n		async function initValue() {\n			const p = person();\n			const base = {\n				player: {\n					id: p.pid ?? \"\",\n					name: p.name ?? \"\",\n					guest: p.guest,\n					signedIn: p.signedIn,\n					isOwner: p.owner\n				},\n				host: {\n					kind: options.host.kind,\n					origin: options.host.origin\n				},\n				modes: options.game.modes.map((m) => ({ ...m })),\n				sdk: options.version.sdk\n			};\n			if (!options.enabled) return {\n				available: false,\n				reason: \"off\",\n				launch: null,\n				capabilities: [],\n				...base\n			};\n			let launch = null;\n			const resume = heldUnlessLinked();\n			if (resume) launch = {\n				resume,\n				...resume\n			};\n			else if (link?.room) {\n				const found = await lookUp();\n				launch = {\n					room: link.room,\n					...found.invitedBy ? { invitedBy: found.invitedBy } : {}\n				};\n			} else if (link?.server) launch = { server: link.server };\n			const capabilities = [\"mp-rooms\", ...SHELL_CAPABILITIES.filter((c) => options.capabilities?.includes(c))];\n			return {\n				available: true,\n				launch,\n				capabilities,\n				...base\n			};\n		}\n		const modeOf = (id) => options.game.modes.find((m) => m.id === id);\n		let seatedCode;\n		let seatedServer;\n		const inviteUrl = (code) => {\n			const url = new URL(options.host.inviteBase);\n			url.searchParams.set(\"room\", code);\n			return url.href;\n		};\n		const serverInviteUrl = (id) => {\n			const url = new URL(options.host.inviteBase);\n			url.searchParams.set(\"server\", id);\n			return url.href;\n		};\n		async function seat(req, done, generation) {\n			person();\n			if (identityChanged) return done({\n				ok: false,\n				error: fail(\"NOT_ALLOWED\", { reason: \"identity-changed\" })\n			});\n			const args = req.args;\n			const code = req.op === \"joinRoom\" ? String(args.code) : void 0;\n			const mode = req.op === \"joinRoom\" ? void 0 : String(args.mode);\n			if (mode !== void 0 && !modeOf(mode)) return done({\n				ok: false,\n				error: fail(\"MODE_UNKNOWN\")\n			});\n			const v = bridge.view();\n			if (v.status === \"connecting\" && !v.room) return done({\n				ok: false,\n				error: fail(\"ALREADY_IN_ROOM\")\n			});\n			let found = {};\n			if (code !== void 0) {\n				found = code === link?.room ? await lookUp() : await lookUpCode(code);\n				if (!found.mode && options.test) found = { mode: options.test.mode };\n				if (!live(generation)) return;\n				if (!found.mode) return done({\n					ok: false,\n					error: fail(\"ROOM_NOT_FOUND\", { message: \"No room with that code.\" })\n				});\n			}\n			const kind = req.op === \"createRoom\" ? \"create\" : req.op === \"joinRoom\" ? \"join\" : \"quick\";\n			const fields = kind === \"join\" ? { code } : kind === \"quick\" && args.where ? { where: args.where } : {};\n			if (kind === \"create\" && args.access) fields.access = args.access;\n			if (kind === \"create\" && args.maxPlayers) fields.maxPlayers = args.maxPlayers;\n			if (kind === \"create\" && args.meta) fields.meta = args.meta;\n			if (kind === \"create\" && options.test) fields.test = true;\n			if (kind === \"join\" && options.test?.seat !== void 0) fields.testSeat = options.test.seat;\n			const roomMode = mode ?? found.mode ?? \"\";\n			const maxPlayers = (kind === \"create\" && Number.isInteger(args.maxPlayers) ? args.maxPlayers : void 0) ?? found.maxPlayers ?? modeOf(roomMode)?.maxPlayers;\n			bridge.seat(kind, roomMode, fields, (t) => {\n				const roomCode = t.code ?? code;\n				seatedCode = roomCode;\n				seatedServer = void 0;\n				done({\n					ok: true,\n					value: {\n						roomId: t.roomId,\n						...roomCode ? {\n							code: roomCode,\n							inviteUrl: inviteUrl(roomCode)\n						} : {},\n						mode: roomMode,\n						access: kind === \"create\" ? args.access ?? \"private\" : kind === \"quick\" ? \"public\" : found.access ?? \"private\",\n						...maxPlayers ? { maxPlayers } : {},\n						isHost: t.isHost ?? kind === \"create\"\n					}\n				});\n			}, generation).then((r) => {\n				if (!r.ok) done({\n					ok: false,\n					error: fail(r.code === \"BUSY\" ? \"ALREADY_IN_ROOM\" : r.code, {\n						...r.retryAfterMs !== void 0 ? { retryAfterMs: r.retryAfterMs } : {},\n						...r.reason ? { reason: r.reason } : {},\n						...r.field ? { field: r.field } : {}\n					})\n				});\n			});\n		}\n		async function onLobby(mode, generation) {\n			await options.ready;\n			const held = bridge.heldRoom();\n			const code = (held && \"room\" in held ? held.room : void 0) ?? link?.room;\n			person();\n			if (code && !identityChanged) {\n				const found = code === link?.room ? await lookUp() : {};\n				if (bridge.generation() !== generation || bridge.busy()) return;\n				if ((await bridge.join(code, mode ?? found.mode ?? options.game.modes[0]?.id ?? \"default\")).ok) return;\n			}\n			if (bridge.generation() !== generation || bridge.busy()) return;\n			if (options.game.solo) return bridge.solo(options.game.solo);\n			bridge.quickplay(mode ?? options.game.modes[0]?.id ?? \"default\");\n		}\n		function setSession(next) {\n			session = next;\n			if (!pinned) return;\n			if (next.pid === pinned.pid && next.signedIn === pinned.signedIn) {\n				pinned = next;\n				return;\n			}\n			if (!bridge.busy()) {\n				pinned = next;\n				identityChanged = false;\n				options.restartFrame?.();\n				return;\n			}\n			identityChanged = true;\n			const generation = bridge.generation();\n			if (generation !== void 0) bridge.answer(generation, {\n				type: \"nf:mp:player\",\n				protocol: 1,\n				player: {\n					id: next.pid ?? \"\",\n					name: next.name ?? \"\",\n					guest: next.guest,\n					signedIn: next.signedIn,\n					isOwner: next.owner\n				}\n			});\n		}\n		return {\n			setSession,\n			bridge,\n			stop: () => bridge.stop()\n		};\n	}\n	//#endregion\n	//#region scripts/multiplayer/dev-rooms/page.ts\n	const config = JSON.parse(document.getElementById(\"config\").textContent);\n	const frame = document.getElementById(\"game\");\n	const random = (alphabet, n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => alphabet[b % alphabet.length]).join(\"\");\n	let player = \"\";\n	try {\n		player = sessionStorage.getItem(\"nf-dev-rooms:player\") ?? \"\";\n		if (!/^[A-Za-z0-9_-]{8,64}$/.test(player)) sessionStorage.setItem(\"nf-dev-rooms:player\", player = random(\"abcdefghijklmnopqrstuvwxyz0123456789\", 24));\n	} catch {\n		player = random(\"abcdefghijklmnopqrstuvwxyz0123456789\", 24);\n	}\n	const devFetch = (input, init) => fetch(input, {\n		...init,\n		headers: {\n			...init?.headers ?? {},\n			[config.header]: player\n		}\n	});\n	function showRoom(code) {\n		const url = new URL(location.href);\n		if ((url.searchParams.get(\"room\") ?? void 0) === code) return;\n		if (code) url.searchParams.set(\"room\", code);\n		else url.searchParams.delete(\"room\");\n		history.replaceState(history.state, \"\", url);\n		document.title = code ? `Dev rooms · ${code}` : \"Dev rooms\";\n	}\n	async function main() {\n		const me = await (await devFetch(\"/api/dev/me\")).json();\n		let roomShown;\n		const shell = mountMpShell({\n			game: {\n				id: config.gameId,\n				solo: config.solo,\n				modes: config.modes\n			},\n			version: {\n				id: config.versionId,\n				playerPath: config.playerPath,\n				sdk: config.sdk\n			},\n			session: {\n				pid: me.pid,\n				name: me.name,\n				guest: false,\n				signedIn: true,\n				owner: false\n			},\n			host: {\n				kind: \"site\",\n				origin: location.origin,\n				inviteBase: `${location.origin}/`\n			},\n			enabled: true,\n			capabilities: config.capabilities,\n			roomsBase: `${location.origin.replace(/^http/, \"ws\")}/g/${config.label}/`,\n			frame: () => frame.contentWindow,\n			window,\n			location,\n			history,\n			env: { fetch: devFetch },\n			confirm: async (ask) => window.confirm(`${ask.kind === \"block\" ? \"Block\" : \"Report\"} ${ask.name}${ask.reason ? ` for ${ask.reason}` : \"\"}?`),\n			onChange: (view) => {\n				const roomId = view.status === \"joined\" ? view.roomId ?? view.room?.id : void 0;\n				if (roomId === roomShown) return;\n				roomShown = roomId;\n				if (!roomId) return showRoom(void 0);\n				devFetch(`/api/dev/rooms/${encodeURIComponent(roomId)}`).then((res) => res.ok ? res.json() : {}).then((room) => roomShown === roomId && room.code && showRoom(room.code));\n			}\n		});\n		frame.addEventListener(\"load\", () => shell.bridge.frameLoaded());\n		frame.src = config.playerPath;\n	}\n	main();\n	//#endregion\n})();\n",
	webEntryAt
};
init_constants();
init_tickets();
init_manifest();
const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_RE = new RegExp(`^[${ROOM_CODE_ALPHABET}]{4,6}$`);
const GAME_ID = "dev-game";
const VERSION_ID = "dev";
const PLAYER_HEADER = "x-nf-dev-player";
const MAX_BODY_BYTES = 65536;
const MAX_HEAD_BYTES = 16384;
const WILDCARD = new Set(["0.0.0.0", "::"]);
const TYPES = {
	".html": "text/html; charset=utf-8",
	".js": "text/javascript; charset=utf-8",
	".mjs": "text/javascript; charset=utf-8",
	".css": "text/css; charset=utf-8",
	".json": "application/json",
	".map": "application/json",
	".txt": "text/plain; charset=utf-8",
	".png": "image/png",
	".jpg": "image/jpeg",
	".jpeg": "image/jpeg",
	".gif": "image/gif",
	".svg": "image/svg+xml",
	".webp": "image/webp",
	".ico": "image/x-icon",
	".wasm": "application/wasm",
	".mp3": "audio/mpeg",
	".ogg": "audio/ogg",
	".wav": "audio/wav",
	".m4a": "audio/mp4",
	".mp4": "video/mp4",
	".webm": "video/webm",
	".woff": "font/woff",
	".woff2": "font/woff2",
	".ttf": "font/ttf",
	".otf": "font/otf",
	".glb": "model/gltf-binary",
	".gltf": "model/gltf+json"
};
function roomCode(text) {
	const code = (text ?? "").toUpperCase();
	return CODE_RE.test(code) ? code : null;
}
function readManifest(game) {
	let raw;
	try {
		raw = JSON.parse(readFileSync(join(game, "multiplayer.json"), "utf8"));
	} catch (error) {
		throw new Error(`no readable multiplayer.json in ${game}: ${error instanceof Error ? error.message : error}`);
	}
	return typeof raw === "object" && raw !== null ? raw : {};
}
function readModes(game) {
	const modes = readManifest(game).modes;
	const named = Array.isArray(modes) ? modes.filter((m) => typeof m?.id === "string" && m.id !== "") : [];
	if (!named.length) throw new Error(`${join(game, "multiplayer.json")} names no mode`);
	return named;
}
const base32 = (bytes) => {
	const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
	let bits = 0;
	let value = 0;
	let out = "";
	for (const byte of bytes) {
		value = (value << 8 | byte) & 65535;
		bits += 8;
		while (bits >= 5) {
			out += alphabet[value >>> bits - 5 & 31];
			bits -= 5;
		}
	}
	return out;
};
const escapeHtml = (text) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
async function startDevRooms(options = {}) {
	const game = resolve(options.game ?? process.cwd());
	const host = options.host ?? "127.0.0.1";
	const port = options.port ?? 0;
	const log = options.log ?? ((line) => void process.stderr.write(`nimble-dev-rooms: ${line}\n`));
	if (!Number.isSafeInteger(port) || port < 0 || port > 65535) throw new RangeError(`port must be 0–65535, not ${port}`);
	if (!existsSync(game) || !statSync(game).isDirectory()) throw new Error(`${game} is not a folder`);
	const sleepAfterMs = options.sleepAfterMs;
	if (sleepAfterMs !== void 0 && !(Number.isSafeInteger(sleepAfterMs) && sleepAfterMs >= 1)) throw new RangeError(`sleepAfterMs must be a whole number of ms ≥ 1, not ${sleepAfterMs}`);
	readModes(game);
	const gameRoot = realpathSync(game);
	const gamePath = options.gamePath ?? "/game/";
	if (!/^\/(?:[A-Za-z0-9_-]+\/)+$/.test(gamePath)) throw new RangeError(`gamePath must be a folder such as /game/, not ${gamePath}`);
	const issuer = generateKeyPairSync("ed25519");
	const kid = `dev-rooms-${randomBytes(4).toString("hex")}`;
	const labelKey = randomBytes(32).toString("base64url");
	const pidKey = randomBytes(32);
	const label = gameLabel(labelKey, GAME_ID);
	let rooms;
	const numbers = new Map();
	const codes = new Map();
	const codeOf = new Map();
	const modeOf = new Map();
	const hostOf = new Map();
	const serverOf = new Map();
	const invited = new Set();
	const pidOf = (player) => base32(createHmac("sha256", pidKey).update(player).digest()).slice(0, 20);
	const numberOf = (pid) => {
		if (!numbers.has(pid)) numbers.set(pid, numbers.size + 1);
		return numbers.get(pid);
	};
	const newCode = () => {
		for (;;) {
			const code = Array.from(randomBytes(6), (b) => ROOM_CODE_ALPHABET[b % 32]).join("");
			if (!codes.has(code)) return code;
		}
	};
	const modeSpec = (mode) => ({
		id: mode.id,
		architecture: mode.architecture,
		spectators: mode.spectators ?? 0,
		transport: "bridge",
		validator: mode.validator ?? false,
		...mode.minPlayers === void 0 ? {} : { minPlayers: mode.minPlayers },
		...mode.start === "host" || mode.start === "auto" ? { start: mode.start } : {}
	});
	const seatBody = (mode) => ({
		gameId: GAME_ID,
		gameVersion: VERSION_ID,
		mode: mode.id,
		modeSpec: modeSpec(mode),
		capacity: mode.maxPlayers
	});
	async function openFor(code, mode, pid, byLink, open) {
		const body0 = seatBody(mode);
		const spec = byLink && mode.start === void 0 ? {
			...body0.modeSpec,
			start: "auto"
		} : body0.modeSpec;
		const [status, body] = await rooms.ask("rooms/open", {
			...body0,
			modeSpec: spec,
			hostPid: pid,
			...open ? {
				private: false,
				...open.meta === void 0 ? {} : { meta: open.meta }
			} : {}
		});
		if (status !== 200) throw Object.assign(new Error(String(body.error ?? body.code)), { answer: [status, body] });
		const roomId = body.roomId;
		const own = typeof body.code === "string" ? body.code : null;
		if (own && !codes.has(own)) codes.set(own, Promise.resolve(roomId));
		log(`room ${code ?? own} opened in mode ${mode.id}${open ? " (public)" : ""}`);
		modeOf.set(roomId, mode);
		codeOf.set(roomId, code ?? own ?? newCode());
		hostOf.set(roomId, pid);
		return roomId;
	}
	async function roomFor(code, mode, pid, fresh = false, byLink = true) {
		let room = fresh ? void 0 : codes.get(code);
		if (!room) {
			room = openFor(code, mode, pid, byLink);
			codes.set(code, room);
			room.catch(() => codes.get(code) === room && codes.delete(code));
		}
		return room;
	}
	async function seat(intent, mode, pid, roomId, where, server) {
		const jti = randomBytes(18).toString("base64url");
		const iat = Math.floor(Date.now() / 1e3);
		const exp = iat + LIMITS.ticketLifetimeS;
		const [status, body] = await rooms.ask("seats/reserve", {
			...seatBody(mode),
			intent,
			...roomId ? { roomId } : {},
			...where === void 0 ? {} : { where },
			...server ?? {},
			pid,
			jti,
			exp,
			guest: true
		});
		if (status !== 200) return [status, body];
		const n = numberOf(pid);
		const ticket = signTicket({
			iss: "nimblefox-web",
			aud: "nf-mp:local",
			iat,
			nbf: iat,
			exp,
			jti,
			environment: "local",
			previewNamespace: null,
			gameId: GAME_ID,
			gameVersion: VERSION_ID,
			roomId: body.roomId,
			roomEpoch: body.roomEpoch,
			seatId: body.seatId,
			playerId: pid,
			role: "player",
			protocol: 1,
			transport: "bridge",
			policy: body.policyEpoch,
			name: `Player ${n}`,
			color: (n - 1) % LIMITS.paletteSize,
			guest: true
		}, {
			privateKey: issuer.privateKey,
			kid
		});
		const seated = body.roomId;
		if (!modeOf.has(seated)) modeOf.set(seated, mode);
		if (server) {
			serverOf.set(seated, server.serverId);
			const size = (server.servers.list ?? []).find((entry) => entry.id === server.serverId)?.maxPlayers;
			return [200, {
				ticket,
				roomId: seated,
				seatId: body.seatId,
				rejoin: body.rejoin,
				server: server.serverId,
				mode: mode.id,
				...Number.isInteger(size) ? { maxPlayers: size } : {}
			}];
		}
		if (!codeOf.has(seated)) {
			const [, found] = await rooms.ask("rooms/lookup", { roomId: seated });
			const code = typeof found.code === "string" && !codes.has(found.code) ? found.code : newCode();
			codeOf.set(seated, code);
			codes.set(code, Promise.resolve(seated));
			if (typeof found.hostPid === "string") hostOf.set(seated, found.hostPid);
		}
		if (!invited.has(seated)) {
			invited.add(seated);
			const code = codeOf.get(seated);
			const link = `http://${shown}:${listening}/?room=${code}`;
			if (options.invite) options.invite(link, code);
			else log(`room ${code}: for a second player, open ${link} in a new tab`);
		}
		return [200, {
			ticket,
			roomId: seated,
			seatId: body.seatId,
			rejoin: body.rejoin,
			code: codeOf.get(seated)
		}];
	}
	async function tickets(body, player, create = false) {
		const pid = pidOf(player);
		let modes;
		try {
			modes = readModes(game);
		} catch (error) {
			log(error instanceof Error ? error.message : String(error));
			return [409, { code: "MODE_UNKNOWN" }];
		}
		if (body.intent === "rejoin") {
			const roomId = String(body.roomId ?? "");
			const mode = modeOf.get(roomId);
			return mode ? seat("rejoin", mode, pid, roomId) : [409, { code: "ROOM_NOT_FOUND" }];
		}
		const mode = body.mode === void 0 || body.mode === "" ? modes[0] : modes.find((m) => m.id === body.mode);
		if (!mode) {
			log(`the game asked for mode ${String(body.mode)}, which multiplayer.json doesn't name`);
			return [409, { code: "MODE_UNKNOWN" }];
		}
		if (body.intent === "quick") return seat("quick", mode, pid, void 0, body.where);
		if (body.intent === "server") {
			const servers = serversOf();
			if (!servers || typeof body.serverId !== "string") return [409, { code: "ROOM_NOT_FOUND" }];
			const worldMode = modes.find((m) => m.id === servers.mode);
			if (!worldMode) return [409, { code: "MODE_UNKNOWN" }];
			return seat("server", worldMode, pid, void 0, void 0, {
				serverId: body.serverId,
				servers
			});
		}
		if (create) try {
			if (body.access === "public") return seat("join", mode, pid, await openFor(null, mode, pid, false, { meta: body.meta }));
			return seat("join", mode, pid, await roomFor(newCode(), mode, pid, false, false));
		} catch (error) {
			return error.answer ?? [503, { code: "SERVER_ERROR" }];
		}
		const code = typeof body.code === "string" ? roomCode(body.code) : null;
		if (body.intent !== "join" || !code) return [400, { code: "BAD_REQUEST" }];
		try {
			const seated = await seat("join", mode, pid, await roomFor(code, mode, pid));
			if (seated[0] === 409 && seated[1].code === "ROOM_NOT_FOUND") return seat("join", mode, pid, await roomFor(code, mode, pid, true));
			return seated;
		} catch (error) {
			return error.answer ?? [503, { code: "SERVER_ERROR" }];
		}
	}
	function serversOf() {
		try {
			const servers = readManifest(game).servers;
			return servers && typeof servers.mode === "string" && Array.isArray(servers.list) ? servers : void 0;
		} catch {
			return;
		}
	}
	async function serverList() {
		const servers = serversOf();
		if (!servers) return [200, { servers: [] }];
		const [status, body] = await rooms.ask("servers/list", {
			gameId: GAME_ID,
			gameVersion: VERSION_ID,
			servers
		});
		return status === 200 ? [200, { servers: body.servers }] : [status, body];
	}
	async function serverBackups(serverId) {
		if (!serversOf()?.list.some((s) => s?.id === serverId)) return [404, { code: "ROOM_NOT_FOUND" }];
		const [status, body] = await rooms.ask("servers/backups", {
			gameId: GAME_ID,
			serverId
		});
		return status === 200 ? [200, { backups: body.backups }] : [status, body];
	}
	async function restoreServer(body) {
		const restore = body.multiplayer?.restoreServer;
		if (!restore || typeof restore.id !== "string" || !Number.isSafeInteger(restore.at)) return [400, { code: "BAD_REQUEST" }];
		if (!serversOf()?.list.some((s) => s?.id === restore.id)) return [400, { code: "BAD_REQUEST" }];
		const [status, answer] = await rooms.ask("servers/restore", {
			gameId: GAME_ID,
			serverId: restore.id,
			at: restore.at
		});
		if (status === 200) log(`server ${restore.id} restored to its backup of ${new Date(restore.at).toISOString()}`);
		return status === 200 ? [200, { restored: true }] : answer.code === "ROOM_NOT_FOUND" ? [404, answer] : [status, answer];
	}
	const send = (res, status, headers, body, head = false) => {
		res.writeHead(status, {
			"cache-control": "no-store",
			"content-length": String(Buffer.byteLength(body)),
			...headers
		});
		res.end(head ? void 0 : body);
	};
	const json = (res, [status, body]) => send(res, status, { "content-type": "application/json" }, JSON.stringify(body));
	async function lookup(code) {
		const roomId = code ? await codes.get(code)?.catch(() => void 0) : void 0;
		if (!roomId) return [404, { code: "ROOM_NOT_FOUND" }];
		const host = hostOf.get(roomId);
		return [200, {
			code,
			mode: modeOf.get(roomId)?.id,
			...host && numbers.has(host) ? { host: `Player ${numbers.get(host)}` } : {}
		}];
	}
	async function openRooms(url) {
		let modes;
		try {
			modes = readModes(game);
		} catch {
			return [200, { rooms: [] }];
		}
		const open = new Set(modes.filter((m) => m.lobby === "open").map((m) => m.id));
		const mode = url.searchParams.get("mode") ?? void 0;
		if (!open.size || mode !== void 0 && !open.has(mode)) return [200, { rooms: [] }];
		let where;
		try {
			where = url.searchParams.has("where") ? JSON.parse(url.searchParams.get("where")) : void 0;
		} catch {
			return [400, { code: "BAD_REQUEST" }];
		}
		const limit = url.searchParams.has("limit") ? Number(url.searchParams.get("limit")) : 50;
		const [status, body] = await rooms.ask("rooms/list", {
			gameId: GAME_ID,
			gameVersion: VERSION_ID,
			...mode ? { mode } : {},
			...where === void 0 ? {} : { where },
			limit
		});
		if (status !== 200) return [status === 409 ? 400 : status, body];
		return [200, { rooms: body.rooms.filter((r) => open.has(String(r.mode))).map(({ hostPid: _, ...r }) => r) }];
	}
	async function hostRoute(roomId, route, body, player) {
		if (!modeOf.has(roomId)) return [404, { code: "ROOM_NOT_FOUND" }];
		if (route === "access" && body.access !== "public" && body.access !== "private") return [400, { code: "BAD_REQUEST" }];
		const [status, answer] = await rooms.ask(route === "meta" ? "rooms/meta" : "rooms/access", {
			roomId,
			byPid: pidOf(player),
			...route === "meta" ? { meta: body.meta } : { access: body.access }
		});
		if (status === 200) log(`room ${codeOf.get(roomId) ?? roomId}: ${route === "meta" ? `meta ${JSON.stringify(body.meta)}` : String(body.access)}`);
		return status === 200 ? [200, answer] : [answer.code === "HOST_ONLY" ? 403 : answer.code === "BAD_META" ? 400 : status, answer];
	}
	async function roomRoute(roomId, route, body, player) {
		if (route === "meta" || route === "access") return hostRoute(roomId, route, body, player);
		if (!modeOf.has(roomId)) return [404, { code: "ROOM_NOT_FOUND" }];
		if (typeof body.pid !== "string" || !/^[A-Z2-7]{1,22}$/.test(body.pid)) return [400, { code: "BAD_REQUEST" }];
		if (route === "kick") {
			const server = serverOf.has(roomId);
			if (body.ban !== void 0 && !(server ? ["server", "game"] : ["room"]).includes(body.ban)) return [400, { code: "BAD_REQUEST" }];
			const by = server ? { byOwner: true } : { byPid: pidOf(player) };
			const [status, answer] = await rooms.ask("rooms/kick", {
				roomId,
				pid: body.pid,
				...by,
				...body.ban ? { ban: body.ban } : {}
			});
			if (status === 200) log(`Player ${numbers.get(body.pid) ?? "?"} was removed from room ${codeOf.get(roomId) ?? roomId}`);
			return status === 200 ? [200, { kicked: true }] : [answer.code === "NOT_ALLOWED" || answer.code === "HOST_ONLY" ? 403 : status, answer];
		}
		if (route === "reports") {
			log(`a report on Player ${numbers.get(body.pid) ?? "?"} in room ${codeOf.get(roomId) ?? roomId}: ${String(body.reason)}`);
			return [200, {
				ok: true,
				blocked: body.block === true
			}];
		}
		return [200, { blocked: body.blocked === true }];
	}
	function page(res, url, head) {
		const asked = url.searchParams.get("room");
		if (asked !== null && roomCode(asked) === null) log(`${asked.slice(0, 32)} is not a room code: use 4 to 6 of ${ROOM_CODE_ALPHABET}`);
		let manifest = {};
		try {
			manifest = readManifest(game);
		} catch (error) {
			log(error instanceof Error ? error.message : String(error));
		}
		const modes = Array.isArray(manifest.modes) ? manifest.modes.filter((m) => typeof m?.id === "string") : [];
		const config = {
			gameId: GAME_ID,
			versionId: VERSION_ID,
			playerPath: `${gamePath}index.html`,
			label,
			header: PLAYER_HEADER,
			sdk: typeof manifest.sdk === "string" ? manifest.sdk : "",
			solo: manifest.solo === "bots" ? "bots" : manifest.solo === void 0 || manifest.solo === null ? null : "solo",
			modes: modes.map(({ id, label: name, architecture, minPlayers, maxPlayers, start }) => ({
				id,
				label: name,
				architecture,
				minPlayers,
				maxPlayers,
				start
			})),
			capabilities: ["mp-lobbies", "mp-servers"]
		};
		const frame = site.playerFrame;
		const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Dev rooms</title><style>${STYLE}</style></head><body><iframe id="game" title="Game" name="${escapeHtml(frame.name)}" sandbox="${escapeHtml(frame.sandbox)}" allow="${escapeHtml(frame.allow)}" allowfullscreen></iframe><script type="application/json" id="config">${JSON.stringify(config).replace(/</g, "\\u003c")}<\/script><script>${site.pageScript}<\/script>` + (options.pageScript ? `<script>${options.pageScript.replace(/<\//g, "<\\/")}<\/script>` : "") + `</body></html>`;
		send(res, 200, {
			"content-type": "text/html; charset=utf-8",
			"referrer-policy": "no-referrer"
		}, html, head);
	}
	async function file(req, res, url, head) {
		let relativePath;
		try {
			relativePath = decodeURIComponent(url.pathname.slice(gamePath.length));
		} catch {
			return send(res, 400, { "content-type": "text/plain" }, "Bad path.");
		}
		const notFound = () => send(res, 404, { "content-type": "text/plain" }, "File not found.", head);
		if (relativePath === "" || relativePath.includes("\0")) return notFound();
		let path;
		let bytes;
		try {
			path = options.file ? await options.file(relativePath) : realpathSync(resolve(gameRoot, relativePath));
			if (path === void 0 || !options.file && !path.startsWith(gameRoot + sep) || !statSync(path).isFile()) return notFound();
			bytes = readFileSync(path);
		} catch {
			return notFound();
		}
		const type = TYPES[extname(path).toLowerCase()] ?? "application/octet-stream";
		if (relativePath !== "index.html") return send(res, 200, {
			"content-type": type,
			"access-control-allow-origin": "*",
			"cross-origin-resource-policy": "cross-origin",
			"content-security-policy": "default-src 'none'; sandbox"
		}, bytes, head);
		const hostHeader = String(req.headers.host ?? "");
		const origin = `http://${/^[A-Za-z0-9.:[\]-]{1,255}$/.test(hostHeader) ? hostHeader : `127.0.0.1:${listening}`}`;
		const at = site.webEntryAt(bytes);
		const around = options.entry ? await options.entry() : {};
		const script = Buffer.from(`${around.before ?? ""}<script>${site.roomScript}<\/script>${around.after ?? ""}`);
		const body = at === void 0 ? bytes : Buffer.concat([
			bytes.subarray(0, at),
			script,
			bytes.subarray(at)
		]);
		send(res, 200, {
			"content-type": "text/html; charset=utf-8",
			"content-security-policy": site.csp.replaceAll("{base}", `${origin}${gamePath}`),
			"referrer-policy": "no-referrer",
			"permissions-policy": "camera=(), microphone=(), geolocation=()",
			"access-control-allow-origin": "*"
		}, body, head);
	}
	const http = createServer((req, res) => {
		const head = req.method === "HEAD";
		if (options.request?.(req, res)) return;
		let url;
		try {
			url = new URL(req.url ?? "/", "http://dev-rooms");
		} catch {}
		if (url?.origin !== "http://dev-rooms") return send(res, 400, { "content-type": "text/plain" }, "Bad path.", head);
		if ((req.method === "GET" || head) && url.pathname === "/") return page(res, url, head);
		if ((req.method === "GET" || head) && url.pathname.startsWith(gamePath)) return void file(req, res, url, head).catch(() => res.destroy());
		const header = req.headers[PLAYER_HEADER];
		const player = typeof header === "string" ? header : "";
		const known = /^[A-Za-z0-9_-]{8,64}$/.test(player);
		if (req.method === "GET" && url.pathname === "/api/dev/me") {
			if (!known) return json(res, [400, { code: "BAD_REQUEST" }]);
			const pid = pidOf(player);
			return json(res, [200, {
				pid,
				name: `Player ${numberOf(pid)}`
			}]);
		}
		const roomAt = /^\/api\/dev\/rooms\/([A-Za-z0-9_:-]{1,64})$/.exec(url.pathname);
		if (req.method === "GET" && roomAt) return json(res, codeOf.has(roomAt[1]) ? [200, { code: codeOf.get(roomAt[1]) }] : [404, { code: "ROOM_NOT_FOUND" }]);
		if (req.method === "GET" && url.pathname === `/api/games/${GAME_ID}/servers`) {
			serverList().then((answer) => json(res, answer));
			return;
		}
		const backupsAt = new RegExp(`^/api/games/${GAME_ID}/servers/([a-z0-9-]{1,32})/backups$`).exec(url.pathname);
		if (req.method === "GET" && backupsAt) {
			serverBackups(backupsAt[1]).then((answer) => json(res, answer));
			return;
		}
		const lookupAt = new RegExp(`^/api/games/${GAME_ID}/rooms/([^/]{1,32})$`).exec(url.pathname);
		if (req.method === "GET" && lookupAt) {
			lookup(roomCode(decodeURIComponent(lookupAt[1]))).then((answer) => json(res, answer));
			return;
		}
		if (req.method === "GET" && url.pathname === `/api/games/${GAME_ID}/rooms` && url.searchParams.has("open")) {
			openRooms(url).then((answer) => json(res, answer));
			return;
		}
		const routeAt = /^\/api\/rooms\/([A-Za-z0-9_:-]{1,64})\/(kick|reports|blocks|meta|access)$/.exec(url.pathname);
		const seating = url.pathname === `/api/games/${GAME_ID}/rooms/tickets` || url.pathname === `/api/games/${GAME_ID}/rooms`;
		const settings = req.method === "PATCH" && url.pathname === `/api/games/${GAME_ID}`;
		if (req.method === "POST" && (seating || routeAt) || settings) {
			const chunks = [];
			let size = 0;
			req.on("data", (c) => {
				size += c.length;
				if (size <= MAX_BODY_BYTES) chunks.push(c);
			});
			req.on("end", async () => {
				let body;
				try {
					body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
				} catch {}
				if (size > MAX_BODY_BYTES || !known || typeof body !== "object" || body === null) return json(res, [400, { code: "BAD_REQUEST" }]);
				const fields = body;
				if (settings) return json(res, await restoreServer(fields));
				if (routeAt) return json(res, await roomRoute(routeAt[1], routeAt[2], fields, player));
				json(res, await tickets(fields, player, url.pathname.endsWith("/rooms")));
			});
			return;
		}
		send(res, 404, { "content-type": "text/plain" }, "Not found.", head);
	});
	http.on("upgrade", (req, socket, rest) => {
		const lines = [`${req.method} ${req.url} HTTP/${req.httpVersion}`];
		for (let i = 0; i < req.rawHeaders.length; i += 2) lines.push(`${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}`);
		room(String(req.url), socket, Buffer.concat([Buffer.from(`${lines.join("\r\n")}\r\n\r\n`, "latin1"), rest]));
	});
	const sockets = new Set();
	async function room(path, socket, head) {
		if (!rooms || !await rooms.connect(path, socket, head)) socket.end("HTTP/1.1 404 Not Found\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
	}
	const server = createServer$1((socket) => {
		sockets.add(socket);
		socket.once("close", () => sockets.delete(socket));
		socket.on("error", () => socket.destroy());
		let head = Buffer.alloc(0);
		const onData = (chunk) => {
			head = Buffer.concat([head, chunk]);
			const end = head.indexOf("\r\n\r\n");
			if (end < 0) {
				if (head.length > MAX_HEAD_BYTES) socket.destroy();
				return;
			}
			socket.off("data", onData);
			socket.pause();
			const path = /^[A-Z]+ (\S+) HTTP\/1\.[01]\r\n/.exec(head.subarray(0, end).toString("latin1"))?.[1] ?? "";
			if (path.startsWith("/g/")) return void room(path, socket, head);
			socket.unshift(head);
			http.emit("connection", socket);
			socket.resume();
		};
		socket.on("data", onData);
	});
	const listening = await new Promise((done, fail) => {
		server.once("error", fail);
		server.listen({
			host,
			port,
			exclusive: true
		}, () => {
			server.off("error", fail);
			done(server.address().port);
		});
	});
	const shown = WILDCARD.has(host) ? "127.0.0.1" : host.includes(":") ? `[${host}]` : host;
	const loopback = host === "127.0.0.1" || host === "localhost" || host === "::1";
	rooms = createDevRooms({
		name: "nimble-dev-rooms",
		elsewhere: "needs the site's rooms",
		environment: "local",
		appId: "nf-mp-dev-rooms",
		region: "local",
		labelKey,
		ticketKeys: { [kid]: issuer.publicKey },
		...WILDCARD.has(host) ? {} : { platformOrigins: [...new Set([`http://${shown}:${listening}`, ...loopback ? [`http://127.0.0.1:${listening}`, `http://localhost:${listening}`] : []])] },
		maxHosts: 2,
		...options.data !== void 0 ? { data: resolve(options.data) } : {},
		...sleepAfterMs !== void 0 ? { sleepAfterMs } : {},
		say: log
	});
	let closing;
	return {
		url: `http://${shown}:${listening}/`,
		port: listening,
		inspect: (roomId) => rooms.inspect(roomId),
		pidOf,
		close() {
			closing ??= (async () => {
				const closed = new Promise((done) => server.close(() => done()));
				await rooms.stop();
				const open = [...sockets];
				for (const socket of open) socket.destroy();
				await Promise.all(open.map((socket) => socket.closed ? void 0 : new Promise((done) => socket.once("close", done))));
				await closed;
			})();
			return closing;
		}
	};
}
const STYLE = "html,body{margin:0;height:100%;background:#000}body{display:flex}iframe{flex:1;width:100%;border:0;background:#000}";
export { ROOM_CODE_ALPHABET, roomCode, startDevRooms, validateManifest };
