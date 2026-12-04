
import { twoColumnRanges } from "./wide.mjs";

const sgr = (open, close) => (text) => `\x1b[${open}m${text}\x1b[${close}m`;
const plain = (text) => String(text);
const ansi = /\x1b\[[0-9;]*[A-Za-z]|\x1b\]8;;[\x21-\x7e]*\x1b\\/g;

export const printable = (value) =>
  String(value)
    .replace(/[\n\r\t\u00a0\u1680\u2000-\u200a\u202f\u205f\u3000]/g, " ")
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069\u200b-\u200d\u2060\ufeff\u115f\u1160\u2800\u3164\uffa0]/g, "\uFFFD")
    .replace(/[\p{Cf}\p{Default_Ignorable_Code_Point}]/gu, "\uFFFD");

export const visible = (text) => String(text).replace(ansi, "");

function twoColumns(code) {
  let low = 0;
  let high = twoColumnRanges.length - 1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    const [first, last] = twoColumnRanges[middle];
    if (code < first) high = middle - 1;
    else if (code > last) low = middle + 1;
    else return true;
  }
  return false;
}
const joins = /^[\p{Mn}\p{Me}\u200d]$/u;
function graphemeColumns(grapheme) {
  let sum = 0;
  let first = true;
  let before = 1;
  for (const part of grapheme) {
    const columns = part === "\ufe0f" ? (before === 1 ? 1 : 0) : twoColumns(part.codePointAt(0)) ? 2 : !first && joins.test(part) ? 0 : 1;
    sum += columns;
    before = columns || before;
    first = false;
  }
  return grapheme.includes("\ufe0f") ? Math.max(2, sum) : sum;
}
const segmenter = typeof Intl === "object" && Intl.Segmenter ? new Intl.Segmenter("en", { granularity: "grapheme" }) : undefined;
const graphemes = (text) => (/^[\x20-\x7e]*$/.test(text) ? Array.from(text) : segmenter ? Array.from(segmenter.segment(text), ({ segment }) => segment) : Array.from(text));
const pieces = (text) =>
  String(text)
    .split(/(\x1b\[[0-9;]*[A-Za-z]|\x1b\]8;;[\x21-\x7e]*\x1b\\)/)
    .flatMap((part, index) => (index % 2 ? [[part, 0]] : graphemes(part).map((grapheme) => [grapheme, graphemeColumns(grapheme)])));
export const columns = (text) => pieces(text).reduce((sum, [, size]) => sum + size, 0);
export function cutAt(text, room, one = false) {
  let used = 0;
  let at = 0;
  for (const [piece, size] of pieces(text)) {
    if (size && used + size > room) {
      if (one && !used)
        for (const part of piece) {
          const width = graphemeColumns(part);
          if (used && used + width > room) break;
          used += width;
          at += part.length;
        }
      break;
    }
    used += size;
    at += piece.length;
  }
  return [text.slice(0, at), text.slice(at)];
}

const truecolor = (env) => ["truecolor", "24bit"].includes(String(env.COLORTERM ?? "").toLowerCase());
const inCi = (env) => Boolean(env.CI) && !["0", "false"].includes(String(env.CI).toLowerCase());
const hyperlinks = (env) => {
  const force = String(env.FORCE_HYPERLINK ?? "");
  if (force) return !["0", "false"].includes(force.toLowerCase());
  if (["iTerm.app", "WezTerm", "vscode", "ghostty"].includes(env.TERM_PROGRAM) || env.WT_SESSION) return true;
  return /^(xterm-kitty|xterm-ghostty|wezterm|foot|alacritty)/.test(String(env.TERM ?? "")) || Number(env.VTE_VERSION) >= 5000;
};
const hyperlink = (url, text) => (/^[\x21-\x7e]+$/.test(url) ? `\x1b]8;;${url}\x1b\\${text}\x1b]8;;\x1b\\` : text);

export const widest = 100;
export function styleFor(stream, { env = process.env, json = false } = {}) {
  const tty = Boolean(stream?.isTTY) && !json;
  const live = tty && !inCi(env) && env.TERM !== "dumb";
  const color = live && !env.NO_COLOR;
  const pick = (style) => (color ? style : plain);
  const accent = sgr(truecolor(env) ? "38;2;255;116;36" : "38;5;208", 39);
  return {
    color,
    live,
    person: tty && !inCi(env),
    spinner: live && env.NIMBLEFOX_NO_SPINNER !== "1",
    width: live ? Math.max(20, Math.min(Number(stream.columns) || 80, widest)) : Infinity,
    bold: pick(sgr(1, 22)),
    dim: pick(sgr(2, 22)),
    strong: (text) => pick(sgr(1, 22))(pick(sgr(4, 24))(text)),
    underline: pick(sgr(4, 24)),
    accent: pick(accent),
    warn: pick(sgr(33, 39)),
    ok: color ? accent("✓") : "✓",
    fail: color ? sgr(31, 39)("✗") : "✗",
    red: pick(sgr(31, 39)),
    link: color && hyperlinks(env) ? (url, text = url) => hyperlink(url, text) : (url, text = url) => text,
    hyperlinks: Boolean(color && hyperlinks(env)),
  };
}

export function wrap(text, width, indent = "", { cut = false, whole = [], even = !cut, balance = even, joints = false } = {}) {
  if (!Number.isFinite(width)) return text;
  const indentColumns = columns(indent);
  const shortAt = (measure) => (text) => text.split(/[ \u00a0]/).length <= 2 || columns(text) < measure / 4;
  const isShort = shortAt(width - indentColumns);
  const ragged = ({ lines, goesOn }) => lines.length > 1 && !goesOn.has(lines.length - 1) && isShort(lines.at(-1));
  return String(text)
    .split("\n")
    .map((paragraph) => {
      const first = lay(paragraph, width);
      let set = first;
      let at = width;
      if (even && balance && first.lines.length > 1 && !first.goesOn.size) {
        const keeps = (narrower) => {
          const next = lay(paragraph, narrower);
          return next.lines.length === first.lines.length && !next.goesOn.size;
        };
        let low = Math.min(width, indentColumns + 2);
        for (let high = width; low < high; ) {
          const middle = (low + high) >> 1;
          if (keeps(middle)) high = middle;
          else low = middle + 1;
        }
        if (keeps(low)) [set, at] = [lay(paragraph, low), low];
      }
      let { lines } = set;
      for (let narrower = at - 1; even && balance && ragged(set) && narrower >= Math.ceil(width * 0.8) && narrower > indentColumns + 1; narrower--) {
        const next = lay(paragraph, narrower);
        if (ragged(next) || next.goesOn.size > first.goesOn.size || next.lines.length > first.lines.length + 1 || next.lines.slice(1, -1).some(isShort)) continue;
        lines = next.lines;
        break;
      }
      return lines.map((part, index) => (index ? indent + part : part)).join("\n");
    })
    .join("\n");
  function lay(paragraph, width) {
    const lines = [];
    const goesOn = new Set();
    let line = "";
    const room = () => width - (lines.length ? indentColumns : 0);
    const words = paragraph.split(/ +/).filter(Boolean);
    for (let index = 0; index < words.length; index++) {
      const word = words[index];
      if (joints && cut && columns(word) > width - indentColumns && /\/./.test(visible(word)) && !whole.includes(visible(word))) {
        const parts = word.split(/(?<=\/)(?=.)/);
        for (const [at, part] of parts.entries()) {
          if (at && columns(line) + columns(part) <= room()) line += part;
          else if (!at && (!line || columns(line) + 1 + columns(part) <= room())) line = line ? `${line} ${part}` : part;
          else {
            if (line) lines.push(line);
            if (at && line) goesOn.add(lines.length);
            line = part;
          }
        }
        continue;
      }
      if (cut && columns(word) > width - (line || lines.length ? indentColumns : 0) && !whole.includes(visible(word))) {
        for (let rest = word; rest; ) {
          const free = room() - (line ? columns(line) + 1 : 0);
          let [part, after] = line && free < 8 ? ["", rest] : cutAt(rest, free);
          if (part && after && /^[,;:.)!?]+$/.test(visible(after)) && columns(part) > columns(after) + 1) [part, after] = cutAt(rest, columns(part) - columns(after));
          if (!visible(part)) {
            if (line) {
              lines.push(line);
              line = "";
              continue;
            }
            [part, after] = cutAt(rest, room(), true);
          }
          line = line ? `${line} ${part}` : part;
          rest = after;
          if (rest) {
            lines.push(line);
            goesOn.add(lines.length);
            line = "";
          }
        }
        continue;
      }
      if (line && columns(line) + 1 + columns(word) > room()) {
        lines.push(line);
        line = word;
      } else line = line ? `${line} ${word}` : word;
    }
    lines.push(line);
    const alone = (at) => at > 0 && !/[ \u00a0]/.test(lines[at]) && (at === lines.length - 1 || columns(lines[at + 1]) > width - indentColumns);
    for (let at = lines.length - 1; even && at > 0; at--) {
      if (!alone(at)) continue;
      const before = lines[at - 1].split(" ");
      const joined = `${before.at(-1)} ${lines[at]}`;
      if (before.length > 2 && columns(joined) <= width - indentColumns) lines.splice(at - 1, 2, before.slice(0, -1).join(" "), joined);
    }
    const measure = width - indentColumns;
    const isShort = shortAt(measure);
    while (even && balance && lines.length > 1 && !goesOn.has(lines.length - 1) && isShort(lines.at(-1))) {
      const at = lines.length - 1;
      const before = lines[at - 1].split(" ");
      const joined = `${before.at(-1)} ${lines[at]}`;
      const kept = before.slice(0, -1).join(" ");
      if (before.length <= 2 || columns(joined) > measure || (at > 1 && isShort(kept))) break;
      lines.splice(at - 1, 2, kept, joined);
    }
    return { lines, goesOn };
  }
}

export const labelColumn = 6;
export const valueIndent = " ".repeat(labelColumn + 4);

export const wrapUntrusted = (text, width, whole = []) => wrap(text, width, valueIndent, { cut: true, whole });

export const shapedLink = (link) => /^https?:\/\/[a-z0-9.:[\]-]+\/(docs\/agents(\/[a-z0-9-]+)?(#[a-z0-9_-]+)?|games\/[A-Za-z0-9_-]+|g\/[A-Za-z0-9_-]+(\/edit)?|build\/[A-Za-z0-9_-]+|claim\/[A-Z]{5}-[A-Z]{5}|device(\?code=[A-Z]{4}-[A-Z]{4})?)$/.test(link);
export function rows(pairs, { width = Infinity, indent = "  ", gap = 2, style = (label) => label, cut = false, whole = [], even = !cut, balance = even, joints = false, stack = 0, links = [], guard, keep = [] } = {}) {
  const shown = pairs.filter(([, value]) => value !== undefined && value !== null && value !== "");
  const column = Math.max(labelColumn, ...shown.map(([label]) => columns(label ?? "")));
  const lead = indent + " ".repeat(column + gap);
  if (stack && width - lead.length < stack) {
    const under = `${indent}  `;
    return shown
      .map(([label, value]) => [
        ...(label ? wrap(label, Math.max(1, width - indent.length), "", { cut: true, joints }).split("\n").map((part) => indent + style(part)) : []),
        ...wrap(value, Math.max(1, width - under.length), "", { cut, whole, even, balance, joints }).split("\n").map((part) => under + part),
      ].join("\n"))
      .join("\n");
  }
  const under = (value, list) => list.includes(visible(value)) && columns(value) > width - lead.length;
  const row = (label, value) => {
    if (label && under(value, links)) return `${indent}${style(label)}\n${indent}${value}`;
    const head = indent + (label ? style(label) : "") + " ".repeat(column - columns(label ?? "") + gap);
    return head + wrap(value, Math.max(1, width - lead.length), "", { cut, whole, even, balance, joints }).split("\n").join(`\n${lead}`);
  };
  const shownLinks = whole.filter(Boolean);
  const lineIsLink = (line, link) => visible(line).trim() === link && shapedLink(link);
  const overflowing = (text) =>
    String(text)
      .split("\n")
      .filter((line) => columns(line) > width)
      .flatMap((line) => {
        const words = line.split(" ").map(visible);
        return shownLinks.filter((link) => words.includes(link) && !((keep.includes(link) || (links.includes(link) && lineIsLink(line, link))) && wrapsSafely(line, width)));
      });
  return shown
    .map(([label, value]) => {
      let text = row(label, value);
      if (guard === undefined || !Number.isFinite(width)) return text;
      const words = (link, alone) => (typeof guard === "function" ? guard(link, alone ? indent.length : lead.length) : guard);
      for (let left = shownLinks.length, over = overflowing(text); over.length && left > 0; left--, over = overflowing(text)) {
        const lone = visible(value);
        value = shownLinks.includes(lone) && over.includes(lone) ? words(lone, Boolean(label) && links.includes(lone)) : String(value).split(" ").map((word) => (over.includes(visible(word)) ? words(visible(word), false) : word)).join(" ");
        text = row(label, value);
      }
      return text;
    })
    .join("\n");
}

export const rowLabels = /^ {0,4}(Claim|Docs|Action|Play|Build|Open|Where|Fix|Limit|Also|Code|Account|Access|Saved|Client|Next|Site|Expires)(?![A-Za-z0-9_])|^ {0,4}[A-Za-z][A-Za-z0-9+.-]*:/;
export const plainFirstWord = (line) => /^[\x21-\x7e]+$/.test(visible(line).trim().split(/ +/)[0] ?? "");
export function headWrap(text, width) {
  if (!Number.isFinite(width)) return wrapUntrusted(text, width);
  for (const [cut, even] of [[false, true], [false, false], [true, true], [true, false]]) {
    const set = wrap(text, width, "  ", { cut, even });
    const lines = set.split("\n");
    const loneFirst = lines.length > 1 && visible(lines[0]).trim().split(/ +/).length <= 2;
    if (!loneFirst && lines.slice(1).every((line) => !rowLabels.test(visible(line)) && !/^ {0,4}\S*:\/\//.test(visible(line)) && plainFirstWord(line)) && lines.every((line) => columns(line) <= width)) return set;
  }
  return wrapUntrusted(text, width);
}
export function wrapsSafely(text, width) {
  if (!Number.isFinite(width)) return true;
  for (const line of String(text).split("\n")) {
    let rest = visible(line);
    for (let first = true; rest; first = false) {
      if (!first && rowLabels.test(rest)) return false;
      [, rest] = cutAt(rest, width, true);
    }
  }
  return true;
}

export function size(bytes) {
  if (bytes < 1000) return `${bytes} ${bytes === 1 ? "byte" : "bytes"}`;
  const units = ["kB", "MB", "GB"];
  let value = bytes / 1000;
  let unit = 0;
  while (value >= 1000 && unit < units.length - 1) {
    value /= 1000;
    unit++;
  }
  return `${value >= 100 ? Math.round(value) : Number(value.toFixed(1))} ${units[unit]}`;
}

export function timeLeft(ms) {
  const seconds = Math.round(Math.max(0, ms) / 1000);
  if (seconds < 60) return "less than a minute";
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min`;
  const minutes = Math.round(ms / 60_000);
  if (minutes < 1440) {
    const hours = Math.floor(minutes / 60);
    return `${hours} ${hours === 1 ? "hour" : "hours"}`;
  }
  const days = Math.floor(Math.round(ms / 3_600_000) / 24);
  return `${days} ${days === 1 ? "day" : "days"}`;
}

export function tenths(ms) {
  const time = Math.max(0, ms);
  return time >= 59_950 ? Math.round(time / 1000) * 10 : Math.max(1, Math.round(time / 100));
}
export function timeOf(shown) {
  if (shown < 600) return `${(shown / 10).toFixed(1)} s`;
  const rest = shown % 600;
  return `${Math.floor(shown / 600)} min ${rest % 10 ? (rest / 10).toFixed(1) : rest / 10} s`;
}
export const elapsed = (ms) => timeOf(tenths(ms));
export const elapsedSum = (steps) => timeOf(steps.reduce((sum, ms) => sum + tenths(ms), 0));

export const siteName = (origin) => {
  const url = new URL(origin);
  return url.protocol === "https:" ? url.host : url.origin;
};

const lineIndent = "  ";
const stepWords = 22;
export function stepLine(text, ms, ui, { failed = false, stopped = false } = {}) {
  const glue = (part) => part.replace(/ /g, "\u00a0");
  const took = stopped ? "stopped" : glue(elapsed(ms));
  const room = ui.width - lineIndent.length;
  const mark = failed ? ui.fail : stopped ? "–" : "✓";
  const padded = `${text}${glue(" ".repeat(Math.max(0, stepWords - columns(text)) + 2))}${took}`;
  const words = columns(padded) + 2 <= room ? padded : `${text}${glue("  ")}${took}`;
  return wrap(`${mark} ${words}`, room, "  ", { cut: true })
    .replace(/\u00a0/g, " ")
    .split("\n")
    .map((line, index) => lineIndent + (failed && !index ? `${mark}${ui.dim(line.slice(mark.length))}` : ui.dim(line)))
    .join("\n");
}

const frames = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];

const clockAfterMs = 3_000;
export function statusLine(stream, style, { last } = {}) {
  let text = "";
  let clock = true;
  let since = 0;
  let frame = 0;
  let timer;
  const room = () => Math.max(1, Math.min(style.width, Number(stream.columns) || style.width) - 3);
  const words = () => {
    const shown = typeof text === "function" ? text() : text;
    const seconds = Math.floor((Date.now() - since) / 1000);
    return [shown, clock && Date.now() - since >= clockAfterMs ? ` · ${seconds} s` : ""];
  };
  const draw = () => {
    const [shown, tail] = words();
    const full = `${lineIndent}${frames[frame++ % frames.length]} ${shown}${tail}`;
    const line = columns(full) > room() ? `${cutAt(full, room() - 1)[0]}…` : full;
    const glyph = line.slice(lineIndent.length, lineIndent.length + 1);
    const rest = line.slice(lineIndent.length + 1);
    const lead = tail && rest.endsWith(tail) ? rest.slice(0, -tail.length) : rest;
    stream.write(`\r\x1b[2K${line.slice(0, lineIndent.length)}${glyph && style.accent(glyph)}${lead}${lead === rest ? "" : style.dim(tail)}`);
  };
  const erase = () => timer && stream.write("\r\x1b[2K");
  let hidden = false;
  const onExit = () => show();
  const listen = (on) => {
    const act = on ? "on" : "off";
    process[act]("exit", onExit);
    for (const signal of signals) process[act](signal, onSignal);
    for (const signal of stops) process[act](signal, onStop);
    if (!on) process.off("SIGCONT", onContinue);
  };
  const show = (after = "") => {
    if (!hidden) return;
    hidden = false;
    stream.write(`\x1b[?25h${after}`);
    listen(false);
  };
  const onSignal = (signal) => {
    if (closed) return;
    const words = process.listenerCount(signal) <= 1 ? last?.() : "";
    if (words) {
      erase();
      clearInterval(timer);
      timer = undefined;
      stream.write(`${words}\n`);
    }
    show();
    disarm();
    if (!process.listenerCount(signal)) process.kill(process.pid, signal);
  };
  const onStop = () => {
    stream.write("\x1b[?25h");
    erase();
    process.off("SIGTSTP", onStop);
    process.once("SIGCONT", onContinue);
    if (!process.listenerCount("SIGTSTP")) process.kill(process.pid, "SIGTSTP");
  };
  const onContinue = () => {
    if (!hidden) return;
    stream.write("\x1b[?25l");
    process.on("SIGTSTP", onStop);
    if (timer) draw();
  };
  const hide = () => {
    if (hidden) return;
    disarm();
    hidden = true;
    stream.write("\x1b[?25l");
    listen(true);
  };
  let armed = false;
  const arm = () => {
    if (armed || hidden) return;
    armed = true;
    listen(true);
  };
  const disarm = () => {
    if (!armed) return;
    armed = false;
    listen(false);
  };
  const quit = () => {
    erase();
    clearInterval(timer);
    timer = undefined;
  };
  let closed = false;
  return {
    set(next, { clock: timed = true } = {}) {
      if (!style.live) return false;
      if (closed) return true;
      text = next;
      clock = timed;
      if (style.spinner === false) {
        arm();
        return true;
      }
      if (!timer) {
        since = Date.now();
        hide();
        timer = setInterval(draw, 80);
        timer.unref?.();
      }
      draw();
      return true;
    },
    around(write) {
      erase();
      write();
      if (timer) draw();
    },
    end(write) {
      quit();
      if (!closed) write();
    },
    stop: quit,
    halt() {
      closed = true;
      clearInterval(timer);
      timer = undefined;
      stream.write("\r\x1b[2K");
      if (hidden) show();
      disarm();
    },
    close() {
      closed = true;
      disarm();
      clearInterval(timer);
      if (hidden) show("\r\x1b[2K");
      else erase();
      timer = undefined;
    },
  };
}
const signals = process.platform === "win32" ? ["SIGINT", "SIGTERM", "SIGHUP"] : ["SIGINT", "SIGTERM", "SIGHUP", "SIGQUIT"];
const stops = process.platform === "win32" ? [] : ["SIGTSTP"];
