/** Prize of one podium place. Each player of the team receives it. */
export type PlacePrize = {
  place: 1 | 2 | 3;
  title: "Legend" | "Hero" | null;
  ac: number;
  hd: number;
  premiumDays: number | null;
};

/** Which prize columns the winner blocks need. AC and HD are always there. */
export type PrizeColumns = { title: boolean; premium: boolean; item: boolean };

export type PrizePlan = { prizes: PlacePrize[]; columns: PrizeColumns } | null;

/** Servers above this get the gacha ship / gacha item / event pass item on 64+ teams. */
export const ITEM_MEMBER_THRESHOLD = 4000;

type Tier = "16-31" | "32-63" | "64+";
type FormatGroup = "1-2" | "3" | "4-5";

const p = (
  place: 1 | 2 | 3,
  ac: number,
  hd: number,
  title: PlacePrize["title"] = null,
  premiumDays: number | null = null,
): PlacePrize => ({ place, title, ac, hd, premiumDays });

const TABLE: Record<FormatGroup, Record<Tier, PlacePrize[]>> = {
  "1-2": {
    "16-31": [p(1, 1000, 5000), p(2, 500, 2500), p(3, 250, 1000)],
    "32-63": [p(1, 1500, 10000, "Legend", 30), p(2, 1000, 5000, "Hero", 14), p(3, 500, 2500, null, 7)],
    "64+": [p(1, 2500, 15000, "Legend", 30), p(2, 1500, 10000, "Hero", 14), p(3, 1000, 5000, null, 7)],
  },
  "3": {
    "16-31": [p(1, 1500, 7500, "Hero"), p(2, 1000, 5000), p(3, 500, 2500)],
    "32-63": [p(1, 2000, 10000, "Legend", 30), p(2, 1250, 7500, "Hero", 14), p(3, 750, 5000, null, 7)],
    "64+": [p(1, 2500, 15000, "Legend", 30), p(2, 1500, 10000, "Hero", 14), p(3, 1000, 5000, null, 7)],
  },
  "4-5": {
    "16-31": [p(1, 2000, 10000, "Legend", 30), p(2, 1500, 7500, "Hero", 14), p(3, 1000, 5000, null, 7)],
    "32-63": [p(1, 2500, 10000, "Legend", 30), p(2, 1500, 7500, "Hero", 14), p(3, 1000, 5000, null, 7)],
    "64+": [p(1, 3000, 15000, "Legend", 30), p(2, 2000, 10000, "Hero", 14), p(3, 1000, 5000, null, 7)],
  },
};

function tierOf(teams: number): Tier | null {
  if (teams >= 64) {
    return "64+";
  }
  if (teams >= 32) {
    return "32-63";
  }
  return teams >= 16 ? "16-31" : null;
}

function groupOf(format: string): FormatGroup | null {
  if (format === "1vs1" || format === "2vs2") {
    return "1-2";
  }
  if (format === "3vs3") {
    return "3";
  }
  return format === "4vs4" || format === "5vs5" ? "4-5" : null;
}

/** Prizes by format and number of teams. Null under 16 teams or for an unknown format: filled by hand. */
export function prizePlan(format: string, teams: number, members: number): PrizePlan {
  const tier = tierOf(teams);
  const group = groupOf(format);
  if (!tier || !group) {
    return null;
  }
  const prizes = TABLE[group][tier];
  return {
    prizes,
    columns: {
      title: prizes.some((prize) => prize.title),
      premium: prizes.some((prize) => prize.premiumDays != null),
      item: tier === "64+" && members > ITEM_MEMBER_THRESHOLD,
    },
  };
}
