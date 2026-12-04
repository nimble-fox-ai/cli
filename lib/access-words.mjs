

const reachWords = {
  made: "See, create and change games made with the Nimble Fox CLI or your agents",
  all: "See, create and change all your games",
  agent: "See, create and change only the games the agent made, and new ones",
};
const marks = { made: "CLI and agent games", all: "All your games", agent: "Only its own games" };

export function accessWords(grant) {
  const publish = grant.scopes.includes("publish");
  if (!grant.reach) return ["See your games", "Create games and change them", ...(publish ? ["List your games publicly, where Nimble Fox allows it"] : [])];
  const games = grant.reach === "all" ? "your games" : "them";
  return [
    reachWords[grant.reach],
    `Share ${games} by link, where your plan allows`,
    ...(publish ? [`List ${grant.reach === "all" ? "your" : "those"} games publicly, where Nimble Fox allows it`] : []),
  ];
}

export function reachMark(reach) {
  return marks[reach];
}
