import { withSite } from "./args.mjs";
import { ownerTurnedOff } from "./deploy.mjs";
import { usageError } from "./errors.mjs";
import { target } from "./live.mjs";
import { wrapUntrusted } from "./style.mjs";

const verbs = ["status", "on", "off"];

function words({ on, ownerOff, manifest, locked }, flag) {
  if (on) return "Online play is on: players can play this game together.";
  if (locked) return "Online play is off: Nimble Fox turned it off for this game, and only Nimble Fox can turn it on again.";
  const held = "Online play is off: its owner turned it off, and it stays off over new releases";
  if (ownerOff && !manifest)
    return `${held}; the released version has no multiplayer.json either. ${withSite("Run nimblefox multiplayer on, then release a build with multiplayer.json, to play it online.", flag)}`;
  if (!manifest)
    return "Online play is off: the released version has no multiplayer.json, so the game plays solo. Release a build with multiplayer.json to play it online.";
  const how = withSite("Run nimblefox multiplayer on to turn it on.", flag);
  return ownerOff ? `${held}. ${how}` : `Online play is off. ${how}`;
}

const switchWords = "This is the game's online play switch on Nimble Fox, for everyone who opens its play link: on, players play together in rooms; off, the game plays alone.";

const afterOff = (recorded) =>
  recorded
    ? "From this folder, a later nimblefox deploy leaves online play off: a changed build stops before its upload while it has multiplayer.json, and an unchanged live build stays live, playing alone; nimblefox deploy --multiplayer turns online play on again."
    : "A later nimblefox deploy leaves online play off: it releases a changed build to play alone, and an unchanged live build stays live, playing alone; nimblefox deploy --multiplayer turns it on again.";

export async function multiplayer({ flags, positionals, origin, out }) {
  const [verb] = positionals;
  if (!verbs.includes(verb))
    throw usageError(
      verb === undefined ? "Say status, on or off." : `nimblefox multiplayer takes status, on or off, not "${verb}".`,
      "Run nimblefox multiplayer status to see whether the game plays online; on and off change it.",
    );
  const { id, path, session, root, state: folder } = await target(flags, origin, out);
  const { json } =
    verb === "status" ? await session.call("GET", `${path}/multiplayer`) : await session.call("PUT", `${path}/multiplayer`, { body: { on: verb === "on" } });
  const state = { on: json?.on === true, ownerOff: json?.ownerOff === true, manifest: json?.manifest === true, locked: json?.locked === true };
  if (verb === "off" && state.ownerOff) await ownerTurnedOff(root, origin, id);
  const now = words(state, out.originFlag);
  const known = folder.games?.[origin];
  const said =
    verb === "status"
      ? `${now} ${switchWords}`
      : verb === "off"
        ? `Turned online play off. ${now} ${withSite(afterOff(known?.id === id && known.multiplayerOn === true), out.originFlag)}`
        : state.on
          ? `Turned online play on. ${now}`
          : `Lifted its owner's off, but ${now.replace(/^Online play is off/, "online play is still off")}`;
  return {
    json: { game: id, multiplayer: json, warnings: session.warnings },
    human: wrapUntrusted(`${out.ui.ok} ${said}`, out.ui.width),
  };
}
