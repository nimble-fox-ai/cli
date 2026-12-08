import { randomBytes } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { externalFix, externalWords } from "./project.mjs";
import { runner } from "./capabilities.mjs";

export const standInNote = "Canvas, WebGL and audio are stand-ins here and nothing is laid out: a game that reads sizes or pixels may act differently in Chrome.";
export const nodeNote = (permission, version = process.versions.node) =>
  `The game's scripts ran in Node on this computer (happy-dom), not in a browser's sandbox, every player's page and game in one process: game code there can reach Node, open network connections and reach the other players' pages. ${
    permission
      ? "Files, keys and child processes stay blocked (Node's permission model, and none of this shell's environment variables), and a synchronous XMLHttpRequest gets no answer."
      : Number(String(version).split(".")[0]) < 20
        ? `Node ${version} has no permission model, so files and child processes aren't blocked either; none of this shell's environment variables reach it.`
        : "Node's permission model is off here, since a preload this Node runs with needs what it refuses, so files and child processes aren't blocked either; none of this shell's environment variables reach it."
  } The players' verdicts rest on the local rooms and say what each player's connection did: here one game copy can drive another player's, and only Chrome, which runs each player sandboxed, ties a verdict to that player's own game. The game's own errors and outside loads are its page's report and only ever fail it. Prefer Chrome for a game you don't trust.`;
const seatOps = ["quickPlay", "createRoom", "joinRoom", "joinServer"];
const crossWithinMs = 2000;
export const playersWaitMs = (count, seconds) => count * 46_000 + 16_000 + seconds * 1000 + 400 + 2 * crossWithinMs + 10_000;
const seatWords = [/quick ?play/i, /play online/i, /\bonline\b/i, /\bcreate\b/i, /\bhost\b/i, /new room/i, /\bfind\b/i, /\bjoin\b/i, /^play\b/i, /\bstart\b/i];
const avoidWords = /alone|solo|offline|leave|quit|exit|back|setting|help|how to|share|copy|invite|private|public|close|cancel|mute|sound/i;
const readyWords = [/^ready\b/i];
const startWords = [/^start\b/i, /^begin\b/i, /^go\b/i, /^play\b/i];
const againWords = [/again/i, /rematch/i];

const fixes = {
  joinPlay: "Once mp.init() answers available, seat the player: mp.quickPlay({ mode }) for the game's shared room, or mp.createRoom({ mode }) from a button such as Play online. Then run nimblefox test again.",
  joinInvite: "When mp.init() gives session.launch.room (the game was opened by an invite link), join that room with mp.joinRoom(session.launch.room) before quick play or a menu. Then run nimblefox test again.",
  joinUnavailable: "Check the page's console for why the rooms refused this page, and that the game's frame loads the SDK (nimble-multiplayer.js or a bundle with it). Then run nimblefox test again.",
  PLAYERS_SPLIT: "Join the invite link's room (session.launch.room, with mp.joinRoom) rather than making a room of your own, and use quick play for the shared room. Then run nimblefox test again.",
  ROOM_REQUEST_FAILED: "Ask for a room the way the SDK's error says (a mode multiplayer.json names, arguments it takes). Then run nimblefox test again.",
  ROOM_NOT_LISTED: "Make the room public (mp.createRoom({ mode, access: \"public\" }) or quick play) in a mode whose multiplayer.json entry says \"lobby\": \"open\". Then run nimblefox test again.",
  PLAYER_NEVER_SENT: "Share each player's state once it is seated: room.setMine(state) as it changes (or room.setShared, room.send). Then run nimblefox test again.",
  STATE_NOT_RECEIVED: "Keep sending while the room is open and read the others with room.getState(id) or the room's \"state\" event; a page busy for seconds holds the channel up. Then run nimblefox test again.",
  WORLD_NOT_KEPT: "Keep the world in the room's shared state (room.setShared(key, value)): a server saves it and brings it back after a restart, and what only the page holds is lost. Then run nimblefox test again.",
  GAME_UNRESPONSIVE: "Keep each piece of work short: split long loading or world generation into chunks across setTimeout or requestAnimationFrame, and make sure no loop waits on something only another event would change. Then run nimblefox test again.",
  MATCH_NOT_OVER: "End the match from the host with room.endMatch(result), and let Play again call room.playAgain(). Then run nimblefox test again.",
};
const fixed = (fix) => fix.replace(/\bnimblefox test\b/g, `${runner()} test`);
const finding = (code, message, where, fix = fixes[code]) => ({ code, message, fix: fixed(fix), retryable: false, where });


const downs = (player, type) => player.log.filter((m) => m.dir === "down" && m.data?.type === type);
const ups = (player, type) => player.log.filter((m) => m.dir === "up" && m.data?.type === type);
function joinedOf(player) {
  let joined;
  for (const m of player.log) {
    if (m.dir !== "down") continue;
    if (m.data?.type === "nf:room:joined") joined = m;
    else if (m.data?.type === "nf:room:left") joined = undefined;
  }
  return joined;
}
const roomOf = (player) => joinedOf(player)?.data.room?.id;
const pidOf = (player) => joinedOf(player)?.data.you?.pid;
const requests = (player) => ups(player, "nf:mp:req").map((m) => ({ at: m.at, id: m.data.id, op: m.data.op, args: m.data.args }));
const answerTo = (player, id) => downs(player, "nf:mp:res").find((m) => m.data.id === id);
const seatRequests = (player) => requests(player).filter((r) => seatOps.includes(r.op));
const phaseOf = (player) => downs(player, "nf:room:match").at(-1)?.data.phase;
const hostOf = (player) => downs(player, "nf:room:host").at(-1)?.data.pid ?? joinedOf(player)?.data.room?.hostPid;
function seatedBy(player) {
  const joined = joinedOf(player);
  if (!joined) return undefined;
  let found;
  for (const request of seatRequests(player)) {
    const answer = answerTo(player, request.id);
    if (answer?.data.ok && request.at <= joined.at) found = { op: request.op, value: answer.data.value ?? {} };
  }
  return found;
}


export async function playersCheck({ backend, openRooms, manifest, count, seconds, signal, state }) {
  const mode = backend.mode;
  const errors = [];
  const notes = mode === "dom" ? [standInNote, nodeNote(backend.permission)] : [];
  const pressed = [];
  const opened = [];
  let step = "join";
  const steps = [];
  const atStep = (name) => (steps.push({ step: name, at: Date.now() }), (step = name));
  atStep("join");
  const live = () => {
    if (signal?.aborted) throw signal.reason;
  };
  const wait = async (ms) => {
    live();
    await delay(ms);
    live();
  };
  const waitFor = async (test, ms) => {
    const end = Date.now() + ms;
    while (!(await test())) {
      if (Date.now() >= end) return false;
      await wait(25);
    }
    return true;
  };
  let rooms = await openRooms(state);
  const where = (player, extra = {}) => ({ player, step, mode, ...extra });

  const press = async (player, words, why) => {
    const shown = await backend.buttons(player);
    for (const word of words) {
      const button = shown.find((text) => word.test(text) && !avoidWords.test(text));
      if (button && (await backend.press(player, button))) {
        pressed.push({ player: player.number, button, why });
        return button;
      }
    }
    return undefined;
  };
  const settle = async (player, ms) => {
    const end = Date.now() + 10_000;
    let last = Date.now();
    let seen = player.log.length;
    while (Date.now() < end && !roomOf(player)) {
      if (player.log.length !== seen) {
        seen = player.log.length;
        if (player.log.at(-1)?.data?.type !== "nf:room:ping" && player.log.at(-1)?.data?.type !== "nf:room:pong") last = Date.now();
      }
      const waiting = seatRequests(player).some((r) => !answerTo(player, r.id));
      if (!waiting && Date.now() - last >= ms) break;
      await wait(25);
    }
    return Boolean(roomOf(player));
  };
  const open = async (number, url, via) => {
    const identity = randomBytes(12).toString("hex");
    const player = await backend.open(number, url, rooms.gameUrl, identity);
    player.via = via;
    player.pid = rooms.pidOf(identity);
    opened.push(player);
    await waitFor(() => player.log.some((m) => m.data?.type === "nf:mp:res") || player.log.some((m) => m.data?.type === "nf:room:joined"), 6000);
    return player;
  };
  const seatByButtons = async (player) => {
    for (let k = 0; k < 3 && !roomOf(player); k++) {
      if (!(await press(player, seatWords, "to get a room"))) break;
      await settle(player, 2500);
    }
  };

  const refusals = new Set();
  const refused = (player) => {
    const found = [];
    for (const request of requests(player)) {
      const answer = answerTo(player, request.id);
      if (!answer || answer.data.ok !== false) continue;
      const code = answer.data.error?.code ?? "ERROR";
      const key = `${player.number} ${request.op} ${code}`;
      if (refusals.has(key)) continue;
      refusals.add(key);
      found.push({ request, code, detail: answer.data.error?.message });
    }
    return found;
  };
  const modeIds = (manifest.modes ?? []).map((each) => each.id).filter((id) => typeof id === "string");
  const quoteRefusal = (player, { request, code, detail }) => {
    const call = `mp.${request.op}(${JSON.stringify(request.args ?? {})})`;
    const seat = seatOps.includes(request.op);
    const modes = code === "MODE_UNKNOWN" || seat ? `; multiplayer.json's modes: ${modeIds.join(", ") || "none"}` : "";
    const said = detail ? ` (${String(detail).replace(/[.\s]+$/, "")})` : "";
    return finding("ROOM_REQUEST_FAILED", `Player ${player.number}'s game called ${call}, which answered ${code}${modes}${said}.`, where(player.number), code === "MODE_UNKNOWN" ? `Use one of multiplayer.json's modes (${modeIds.join(", ")}) in ${request.op}, or add the mode to multiplayer.json. Then run nimblefox test again.` : fixes.ROOM_REQUEST_FAILED);
  };
  const confirmed = new Set();
  const confirm = async (player) => {
    const joined = joinedOf(player);
    const pid = joined?.data.you?.pid;
    const room = joined && pid === player.pid ? await rooms.inspect(String(joined.data.room?.id ?? "")) : undefined;
    if (room?.seats.some((each) => each.pid === pid && each.state === "consumed")) confirmed.add(player.number);
    else confirmed.delete(player.number);
    return confirmed.has(player.number);
  };
  const neverJoined = (player, via, ms) => {
    if (roomOf(player))
      return [
        finding(
          "PLAYER_NEVER_JOINED",
          `Player ${player.number}'s page said it sat in room ${roomOf(player)}, but the local rooms hold no seat in use there for the player its page signed in as: it never joined a room the rooms know.`,
          where(player.number),
          fixes.joinPlay,
        ),
      ];
    const failed = refused(player);
    if (failed.length) return failed.map((each) => quoteRefusal(player, each));
    const init = requests(player).find((r) => r.op === "init");
    const session = init && answerTo(player, init.id)?.data;
    const opening = via === "invite link" ? `opened player 1's invite link (${player.url})` : "opened the play link";
    const head = `Player ${player.number} ${opening} and joined no room in ${(ms / 1000).toFixed(1)} s`;
    if (!init) return [finding("PLAYER_NEVER_JOINED", `${head}: the game never called mp.init(), so it never asked for a room${player.log.length ? "" : " (nothing reached its room channel: is the SDK loaded?)"}.`, where(player.number), fixes.joinPlay)];
    if (session?.ok && session.value?.available === false)
      return [finding("PLAYER_NEVER_JOINED", `${head}: mp.init() answered available: false${session.value.reason ? ` (${session.value.reason})` : ""}.`, where(player.number), fixes.joinUnavailable)];
    if (via === "invite link") {
      const asked = seatRequests(player);
      return [finding("PLAYER_NEVER_JOINED", `${head}: the game didn't join the room the link names. mp.init() gave it as session.launch.room; join it with mp.joinRoom(session.launch.room)${asked.length ? ` (it called ${asked.map((r) => `mp.${r.op}`).join(", ")} instead)` : ""}.`, where(player.number), fixes.joinInvite)];
    }
    const asked = seatRequests(player);
    const mine = pressed.filter((each) => each.player === player.number).map((each) => `"${each.button}"`);
    if (asked.length) return [finding("PLAYER_NEVER_JOINED", `${head}: it called ${asked.map((r) => `mp.${r.op}(${JSON.stringify(r.args ?? {})})`).join(", ")}, and no room said joined.`, where(player.number), fixes.joinPlay)];
    return [
      finding(
        "PLAYER_NEVER_JOINED",
        `${head}: the game asked for no room (no mp.quickPlay, mp.createRoom, mp.joinRoom or mp.joinServer)${mine.length ? ` after the check pressed ${mine.join(", ")}` : ", and it showed no button the check could press (none whose words ask for a room)"}.`,
        where(player.number),
        fixes.joinPlay,
      ),
    ];
  };

  const seatedAt = new Map();
  const seat = (player) => {
    const joined = joinedOf(player);
    if (joined) seatedAt.set(player.number, Math.max(0, Math.round(joined.at - player.openedAt)));
  };
  let room = null;
  let lobby = null;
  const match = { started: false, endMatch: "not reached", playAgain: "not reached" };
  const crossed = [];
  let servers = null;
  try {
    const first = await open(1, rooms.url, "play link");
    await settle(first, 2500);
    if (!roomOf(first)) await seatByButtons(first);
    let invite;
    if (!(await confirm(first))) errors.push(...neverJoined(first, "play link", Date.now() - first.openedAt));
    else {
      seat(first);
      const by = seatedBy(first) ?? { op: "joinRoom", value: {} };
      invite = by.value.inviteUrl;
      room = { code: by.value.code ?? by.value.server ?? roomOf(first), mode: joinedOf(first).data.room?.mode ?? by.value.mode, how: by.op, via: ["play link"] };
      for (let number = 2; number <= count; number++) {
        const via = by.op === "quickPlay" || !invite ? "play link" : "invite link";
        room.via.push(via);
        const player = await open(number, via === "invite link" ? invite : rooms.url, via);
        await settle(player, 2500);
        if (!roomOf(player) && via === "play link") await seatByButtons(player);
        if (!(await confirm(player))) errors.push(...neverJoined(player, via, Date.now() - player.openedAt));
        else if (roomOf(player) !== roomOf(first)) {
          const other = seatedBy(player);
          errors.push(
            finding(
              "PLAYERS_SPLIT",
              `Player ${number} opened ${via === "invite link" ? "player 1's invite link" : "the play link"} and sat in another room (${other?.value?.code ?? roomOf(player)}) than player 1's (${room.code})${other ? `: its game called mp.${other.op}` : ""}.`,
              where(number),
            ),
          );
        } else seat(player);
      }
    }
    const players = opened;
    const together = players.length === count && players.every((player) => confirmed.has(player.number) && roomOf(player) === roomOf(first));
    const modeSpec = (manifest.modes ?? []).find((each) => each.id === room?.mode) ?? {};

    if (together) {
      const seatedRoom = await rooms.inspect(String(roomOf(first)));
      if (seatedRoom?.code) room.code = seatedRoom.code;
      if (modeSpec.lobby === "open") {
        lobby = { listed: false, meta: null };
        const roomId = roomOf(first);
        for (let tries = 0; tries < 15 && !lobby.listed; tries++) {
          try {
            const response = await fetch(new URL("api/games/dev-game/rooms?open=1", rooms.url), { signal: AbortSignal.timeout(5000) });
            const listed = ((await response.json())?.rooms ?? []).find((each) => each.roomId === roomId || each.id === roomId || (seatedRoom?.code && each.code === seatedRoom.code));
            if (listed) lobby = { listed: true, meta: listed.meta ?? null };
          } catch {}
          if (!lobby.listed) await wait(200);
        }
        if (!lobby.listed) errors.push(finding("ROOM_NOT_LISTED", `Player 1's room (${room.code}) is in an open-lobby mode (${room.mode}) but isn't in the open list (GET …/rooms?open=1).`, where(1)));
      }
      await wait(300);
      if (phaseOf(first) === "waiting") {
        let readied = 0;
        for (const player of players) if (await press(player, readyWords, "to say it is ready")) readied++;
        const host = players.find((player) => pidOf(player) && pidOf(player) === hostOf(player)) ?? first;
        let started;
        for (const end = Date.now() + (readied ? 3000 : 300); !started && Date.now() < end && phaseOf(first) === "waiting"; await wait(100))
          started = await press(host, startWords, "to start the match");
        if (started || readied) await waitFor(() => phaseOf(first) !== "waiting", 3000);
      }
      if (phaseOf(first) === "countdown") await waitFor(() => phaseOf(first) !== "countdown", 10_000);
      match.started = players.some((player) => downs(player, "nf:room:match").some((m) => m.data.phase === "started"));

      atStep("play");
      const roomId = String(roomOf(first));
      const before = await rooms.inspect(roomId);
      const playFrom = Date.now();
      const playEnd = playFrom + seconds * 1000;
      while (Date.now() < playEnd) {
        for (const player of players) await backend.input(player).catch(() => {});
        await wait(150);
      }
      await wait(400);
      const after = await rooms.inspect(roomId);
      if (!after || after.connections < players.length || after.seats.filter((each) => each.state === "consumed").length < players.length)
        errors.push(finding("STATE_NOT_RECEIVED", `Only ${after?.connections ?? 0} of the ${players.length} players were connected to room ${room.code} in the local rooms at the end of play.`, where(1)));
      const seatIn = (inspected, player) => inspected?.seats.find((each) => each.pid === player.pid);
      const relayed = (from, to) => (seatIn(after, to)?.got?.[from.pid] ?? 0) - (seatIn(before, to)?.got?.[from.pid] ?? 0);
      const took = (from) => (seatIn(after, from)?.took ?? 0) - (seatIn(before, from)?.took ?? 0);
      const roomSent = (from) => players.reduce((sum, to) => (to === from ? sum : sum + relayed(from, to)), 0);
      const turns = /^turns/.test(String(modeSpec.architecture ?? manifest.architecture ?? "sync"));
      const silent = players.filter((player) => roomSent(player) === 0);
      const words = (player) => {
        const taken = took(player);
        return taken
          ? `The local rooms took ${taken} of player ${player.number}'s game messages in ${seconds} s of play, but passed none of its state, messages or frames on to another player.`
          : `Player ${player.number} sent nothing to the room in ${seconds} s of play: the local rooms took no state, message or frame from it (room.setMine, room.setShared or room.send).`;
      };
      if (!turns || silent.length === players.length) for (const player of silent) errors.push(finding("PLAYER_NEVER_SENT", words(player), where(player.number)));
      else for (const player of silent) notes.push(`${words(player).replace(/\.$/, "")}, which a turns mode allows (one sender is enough here).`);
      for (const from of players)
        for (const to of players) {
          if (from === to) continue;
          const passed = relayed(from, to);
          if (roomSent(from) > 0 && passed === 0)
            errors.push(finding("STATE_NOT_RECEIVED", `The local rooms passed none of player ${from.number}'s state, messages or frames to player ${to.number} in ${seconds} s of play.`, where(to.number)));
          if (!passed) continue;
          const crossing = seatIn(after, to)?.crossings?.[from.pid];
          const firstMs = crossing ? Math.round(crossing.firstWaitMs ?? 0) : null;
          const waiting = crossing?.waitingSince === undefined ? 0 : after.at - crossing.waitingSince;
          const maxMs = crossing ? Math.round(Math.max(firstMs, crossing.maxWaitMs, waiting)) : null;
          crossed.push({ from: from.number, to: to.number, sent: took(from), heard: passed, relayed: passed, firstMs, maxMs });
          if (firstMs === null || maxMs > crossWithinMs)
            errors.push(
              finding(
                "STATE_NOT_RECEIVED",
                `The local rooms passed player ${from.number}'s state to player ${to.number} only after ${maxMs ?? "an unknown number of"} ms (${crossWithinMs / 1000} s allowed).`,
                where(to.number),
              ),
            );
        }
      const phases = (inspected, player, which) =>
        Object.entries(inspected?.seats.find((each) => each.pid === player.pid)?.match ?? {}).reduce((sum, [phase, n]) => (which(phase) ? sum + n : sum), 0);
      const isOver = (phase) => phase === "over";
      const ended = after?.phase === "over" || players.some((player) => phases(after, player, isOver) > phases(seatedRoom, player, isOver));
      if (ended) {
        const since = (from, which) => async () => {
          const now = await rooms.inspect(roomId);
          return players.filter((player) => phases(now, player, which) <= phases(from, player, which));
        };
        const notOverYet = since(seatedRoom, isOver);
        await waitFor(async () => !(await notOverYet()).length, crossWithinMs);
        const late = await notOverYet();
        match.endMatch = late.length ? "not over for every player" : "over for every player";
        for (const player of late) errors.push(finding("MATCH_NOT_OVER", `The match was ended, but player ${player.number}'s phase wasn't over within ${crossWithinMs / 1000} s.`, where(player.number)));
        const host = players.find((player) => pidOf(player) && pidOf(player) === hostOf(player)) ?? first;
        if (!late.length) {
          const pressedRoom = await rooms.inspect(roomId);
          const again = await press(host, againWords, "to play again");
          if (!again) match.playAgain = "no button";
          else {
            const stillOver = since(pressedRoom, (phase) => phase !== "over");
            await waitFor(async () => !(await stillOver()).length, crossWithinMs);
            const stuck = await stillOver();
            match.playAgain = stuck.length ? "still over for some" : "a new match for every player";
            for (const player of stuck) errors.push(finding("MATCH_NOT_OVER", `After "${again}", player ${player.number}'s match was still over ${crossWithinMs / 1000} s later.`, where(player.number)));
          }
        }
      }

      if (manifest.servers) {
        atStep("servers");
        const held = await rooms.inspect(roomId);
        const world = held?.server ? (held.world ?? {}) : {};
        if (!Object.keys(world).length) {
          servers = { kept: false };
          errors.push(finding("WORLD_NOT_KEPT", `The server's world was never put in its shared state: the local rooms held none for player 1's room after ${seconds} s of play (no room.setShared reached it), so a restart brings nothing back.`, where(1)));
        } else {
          for (const player of players) await backend.closePlayer(player);
          await rooms.close();
          rooms = await openRooms(state);
          const identity = randomBytes(12).toString("hex");
          const back = await backend.open(count + 1, rooms.url, rooms.gameUrl, identity);
          back.via = "play link";
          back.pid = rooms.pidOf(identity);
          let seated = false;
          const same = async () => {
            const joined = joinedOf(back);
            if (!joined || joined.data.you?.pid !== back.pid) return false;
            const there = await rooms.inspect(String(joined.data.room?.id ?? ""));
            const seat = there?.server === held.server ? there.seats.find((each) => each.pid === back.pid && each.state === "consumed") : undefined;
            seated = Boolean(seat);
            return seated && Object.entries(world).every(([key, value]) => JSON.stringify(seat.joined?.shared?.[key]) === JSON.stringify(value));
          };
          const kept = await waitFor(same, 8000);
          servers = { kept };
          if (!kept)
            errors.push(
              finding(
                "WORLD_NOT_KEPT",
                `After the rooms restarted on the same data, player 1 ${seated ? `found the server's shared state without what it had (${Object.keys(world).join(", ")})` : "joined no server room again"}.`,
                where(1),
              ),
            );
          await backend.closePlayer(back);
        }
      }
    }

  } catch (failure) {
    if (failure?.constructor?.name !== "GameUnresponsive") throw failure;
    errors.push(finding("GAME_UNRESPONSIVE", `The game's page stopped answering during ${step} (${failure.message}): a long synchronous loop, a hang or the memory it took blocked the page every player shares here.`, { step, mode }));
  }

  const stepAt = (at) => steps.filter((each) => each.at <= at).at(-1)?.step ?? "join";
  const outside = new Set();
  for (const each of backend.external ?? []) {
    if (outside.has(each.address)) continue;
    outside.add(each.address);
    errors.push(
      finding(
        "EXTERNAL_REQUEST",
        `A connection to ${each.address} was refused: the stand-in reaches only the local rooms, and the game may load only its own files.`,
        { address: each.address, step: stepAt(each.at), mode },
        externalFix([{ url: `ws://${each.address}`, what: "call" }]),
      ),
    );
  }
  for (const player of opened) {
    for (const each of player.external ?? []) {
      if (outside.has(each.url)) continue;
      outside.add(each.url);
      errors.push(finding("EXTERNAL_REQUEST", externalWords.one, { url: each.url, player: player.number, step: stepAt(each.at), mode }, externalFix([{ url: each.url, what: "file" }])));
    }
    const said = new Set();
    for (const each of player.errors ?? []) {
      const key = `${each.code} ${each.message}`;
      if (said.has(key)) continue;
      said.add(key);
      errors.push({ code: each.code, message: each.message, fix: fixed(frameFixes[each.code] ?? frameFixes.CONSOLE_ERROR), retryable: false, where: { player: player.number, step: stepAt(each.at), mode, ...(each.where ?? {}) } });
    }
  }
  for (const said of (backend.stray ?? []).slice(0, 3)) notes.push(`The stand-in noted: ${String(said).split("\n")[0].slice(0, 300)}`);
  return {
    errors,
    players: {
      mode,
      browser: backend.browser,
      count,
      seconds,
      room,
      seated: [...seatedAt].sort(([a], [b]) => a - b).map(([player, ms]) => ({ player, ms })),
      crossed,
      pressed,
      notes,
      lobby,
      servers,
      match,
    },
  };
}
const frameFixes = {
  CONSOLE_ERROR: "Fix what the console.error call reports (its where gives the player, the script and line), then run nimblefox test again.",
  UNCAUGHT_EXCEPTION: "Fix the exception at the script and line in where (or catch it), then run nimblefox test again.",
  REQUEST_FAILED: "Add the missing file to the build folder or correct the path that requests it (paths are relative to index.html).",
};


export function passLine(players) {
  const how = { quickPlay: "quick play", createRoom: "a room the game made", joinRoom: "a room joined by its code", joinServer: "a server" }[players.room?.how] ?? "one room";
  const via = players.room?.via.includes("invite link") ? "the play link and its invite link" : "the play link";
  return `${players.count} players in one room, each one's state reached the others (${how}, from ${via}) · ${players.mode === "dom" ? `${players.browser.replace(/ \(.*\)$/, "")} stand-in` : players.browser}`;
}
export function playerRows(players) {
  const rows = [];
  if (players.seated.length) rows.push(["Seated", players.seated.map((each) => `player ${each.player} in ${each.ms} ms`).join(", ")]);
  if (players.crossed.length) rows.push(["Crossed", `${players.crossed.map((each) => `${each.from}→${each.to} in ${each.firstMs ?? "–"} ms`).join(", ")} (${crossWithinMs / 1000} s allowed)`]);
  if (players.pressed.length) rows.push(["Pressed", players.pressed.map((each) => `${each.button} (player ${each.player})`).join(", ")]);
  if (players.lobby) rows.push(["Lobby", players.lobby.listed ? `listed${players.lobby.meta ? ` with ${JSON.stringify(players.lobby.meta)}` : ""}` : "not listed"]);
  if (players.servers) rows.push(["Server", players.servers.kept ? "its world was back after a restart" : "its world wasn't kept"]);
  rows.push(["Match", players.match.started ? `started; endMatch ${players.match.endMatch}` : `endMatch ${players.match.endMatch}`]);
  return rows;
}
export const modeWords = (mode) => (mode === "dom" ? "without Chrome" : "in Chrome");
