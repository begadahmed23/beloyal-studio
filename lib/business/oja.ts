// Only public artwork parameters belong here. Google caches these URLs.
export function ojaStrip(
  d: {
    gold: boolean;
    target: number;
    pack?: { sessions: number; used: number };
    rewards: { stamp: number }[];
  },
  stamps: number,
) {
  const base = "/api/wallet/artwork/oja?v=4";
  if (d.gold)
    return (
      base +
      "&tier=gold&left=" +
      (d.pack ? d.pack.sessions - d.pack.used : "none")
    );
  const stars = d.rewards
    .filter((g) => g.stamp <= d.target)
    .map((g) => g.stamp);
  return (
    base +
    "&tier=standard&count=" +
    stamps +
    "&target=" +
    d.target +
    "&stars=" +
    stars.join(",")
  );
}
