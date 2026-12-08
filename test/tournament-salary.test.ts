import assert from "node:assert/strict";
import test from "node:test";
import { Workbook } from "exceljs";
import type { Attendance, Schedule } from "@prisma/client";
import { prizePlan } from "../src/commands/tournament/prizes.js";
import { buildSalaryBook, finalSalaryFormula, prizeColumnsOf, staffFormulas, type SalaryBookInput, type SalaryMatchLine } from "../src/commands/tournament/salary-book.js";

// salary.ts reaches Prisma and the env on import.
process.env.DISCORD_TOKEN ??= "test-token";
process.env.DISCORD_CLIENT_ID ??= "1";
process.env.DATABASE_URL ??= "mongodb://localhost/test";
process.env.ALLOWED_GUILDS ??= "1";

const line = (over: Partial<SalaryMatchLine> = {}): SalaryMatchLine => ({
  round: "Round 1",
  match: "A vs B",
  score: "2-1",
  judge: "judge.one",
  recorder: "rec.one",
  updateSalary: true,
  remarks: "",
  scheduledBy: "",
  links: ["https://youtu.be/x"],
  ...over,
});

function input(over: Partial<SalaryBookInput> = {}): SalaryBookInput {
  return {
    tournamentName: "Winter Cup",
    serverName: "Apex Horizon",
    format: "4vs4",
    payMode: "per_game",
    payModeLabel: "4v4/5v5 (Per Game)",
    rates: { judge: 325, recorder: 325, dual: 425 },
    startDate: "01.12.2026",
    endDate: null,
    bracketUrl: "https://challonge.com/winter",
    generatedLabel: "2026-12-08 10:00 UTC",
    logo: null,
    staff: [
      { name: "judge.one", gameId: "AAA111" },
      { name: "rec.one", gameId: "" },
    ],
    matches: [line(), line({ match: "C vs D", updateSalary: false, links: [] })],
    playersPerTeam: 4,
    substitutes: 2,
    prizes: prizePlan("4vs4", 40, 5000),
    teams: [{ name: "Team A", players: ["p1", "p2"], gameIds: ["G1", "G2"], discordIds: ["111", "222"] }],
    ...over,
  };
}

async function read(buffer: Buffer): Promise<Workbook> {
  const wb = new Workbook();
  await wb.xlsx.load(buffer as unknown as ArrayBuffer);
  return wb;
}

function formulaOf(value: unknown): string {
  return (value as { formula?: string } | null)?.formula ?? "";
}

test("salary book has the four sheets in order", async () => {
  const wb = await read(await buildSalaryBook(input()));
  assert.deepEqual(
    wb.worksheets.map((ws) => ws.name),
    ["Salary", "Matches", "Teams", "Links"],
  );
});

test("recorder pay is gated by Update Salary, judge pay is not", () => {
  const formulas = staffFormulas(16, 6);
  assert.match(formulas.recorder, /'Matches'!\$G\$5:\$G\$6,TRUE/);
  assert.doesNotMatch(formulas.judge.split("+")[0] ?? "", /\$G\$/);
  assert.match(formulas.dual, /'Matches'!\$G\$5:\$G\$6,TRUE/);
});

test("matches sheet keeps the box, marks unticked rows orange, and counts games per score", async () => {
  const wb = await read(await buildSalaryBook(input()));
  const ws = wb.getWorksheet("Matches")!;
  assert.equal(ws.getCell("G5").value, true);
  assert.equal(ws.getCell("G6").value, false);
  assert.match(formulaOf(ws.getCell("I5").value), /FIND\("-",D5\)/);
  const rules = JSON.stringify(ws.conditionalFormattings ?? []);
  assert.match(rules, /AND\(\$F5<>\\"\\",\$G5=FALSE\)/);
});

test("ArtCoin is truncated, never rounded up", () => {
  assert.match(finalSalaryFormula(16), /INT\(J16\/10\)&"AC"/);
  assert.doesNotMatch(finalSalaryFormula(16), /ROUND\(J16\/10/);
});

test("per-match formats pay one unit per match", async () => {
  const wb = await read(await buildSalaryBook(input({ format: "2vs2", payMode: "per_match" })));
  assert.equal(formulaOf(wb.getWorksheet("Matches")!.getCell("I5").value), 'IF(D5="",0,1)');
});

test("winner blocks are empty and sized by format plus substitutes", async () => {
  const wb = await read(await buildSalaryBook(input()));
  const ws = wb.getWorksheet("Salary")!;
  const labels: string[] = [];
  ws.eachRow((row) => {
    const value = row.getCell(1).value;
    if (typeof value === "string" && value.startsWith("Player ")) {
      labels.push(value);
      assert.equal(row.getCell(2).value ?? null, null);
    }
  });
  assert.equal(labels.length, 3 * 6);
  assert.deepEqual(labels.slice(0, 6), [
    "Player 1 (Captain)",
    "Player 2",
    "Player 3",
    "Player 4",
    "Player 5 (Substitute)",
    "Player 6 (Substitute)",
  ]);
});

test("organizer and helper rows are empty, two and three", async () => {
  const wb = await read(await buildSalaryBook(input()));
  const ws = wb.getWorksheet("Salary")!;
  const rows: Array<[string, unknown]> = [];
  ws.eachRow((row) => {
    const value = row.getCell(1).value;
    if (typeof value === "string" && /^(Head Organizer|Organizer \d|Helper \d)$/.test(value)) {
      rows.push([value, row.getCell(2).value]);
    }
  });
  assert.deepEqual(
    rows.map(([label]) => label),
    ["Head Organizer", "Organizer 2", "Helper 1", "Helper 2", "Helper 3"],
  );
  assert.ok(rows.every(([, name]) => name == null));
});

test("links sheet leaves matches without video blank", async () => {
  const wb = await read(await buildSalaryBook(input()));
  const ws = wb.getWorksheet("Links")!;
  assert.equal((ws.getCell("E5").value as { hyperlink?: string }).hyperlink, "https://youtu.be/x");
  assert.equal(ws.getCell("E6").value ?? null, null);
});

test("match lines follow bracket order and tick the box only with a recording", async () => {
  const { salaryMatchLines } = await import("../src/commands/tournament/salary.js");
  const match = (id: number, round: number, state = "complete") => ({
    challongeMatchId: id,
    state,
    round,
    group: null,
    thirdPlace: false,
    player1Name: `T${id}a`,
    player2Name: `T${id}b`,
    scoresCsv: "3-1",
  });
  const mark = (id: number, links: string[], remark: string | null = null) =>
    ({
      challongeMatchId: id,
      judgeId: "1",
      recorderId: "2",
      team1Score: 2,
      team2Score: 0,
      links,
      remark,
    }) as unknown as Attendance;
  const names = new Map([
    ["1", "judge.one"],
    ["2", "rec.one"],
  ]);

  const lines = salaryMatchLines({
    matches: [match(30, 2), match(10, 1), match(20, 1), match(40, 3, "open")],
    marks: [mark(10, ["https://youtu.be/a"]), mark(20, []), mark(30, [], "DW")],
    schedules: [
      {
        challongeMatchId: 40,
        judgeId: "1",
        recorderId: "2",
        createdBy: "1",
        results: { team1Score: 3, team2Score: 2, links: [] },
      },
    ] as unknown as Schedule[],
    names,
  });

  assert.deepEqual(
    lines.map((row) => row.match),
    ["T10a vs T10b", "T20a vs T20b", "T30a vs T30b", "T40a vs T40b"],
  );
  assert.equal(lines[0]!.updateSalary, true);
  assert.equal(lines[1]!.updateSalary, false);
  assert.equal(lines[2]!.updateSalary, true);
  assert.equal(lines[2]!.remarks, "Default win");
  assert.equal(lines[0]!.score, "2-0");
  // A declared result without attendance pays nobody: pay follows attendance.
  assert.equal(lines[3]!.score, "3-2");
  assert.equal(lines[3]!.judge, "");
  assert.equal(lines[3]!.recorder, "");
  assert.equal(lines[3]!.updateSalary, null);
  assert.equal(lines[3]!.remarks, "No attendance mark");
  assert.equal(lines[3]!.scheduledBy, "judge.one");
});

test("prize table follows format and teams; 2vs2 with 90 teams on a big server has five columns", () => {
  const big = prizePlan("2vs2", 90, 5000);
  assert.deepEqual(
    prizeColumnsOf(big, 2).map((column) => column.label),
    ["Title", "AC", "HD", "Premium\n(days)", "Item / Ship"],
  );
  assert.deepEqual(big?.prizes[0], { place: 1, title: "Legend", ac: 2500, hd: 15000, premiumDays: 30 });

  // Small servers do not get the item column.
  assert.equal(prizePlan("2vs2", 90, 3000)?.columns.item, false);

  // 16-31 teams in 1vs1 / 2vs2: only AC and HD.
  assert.deepEqual(
    prizeColumnsOf(prizePlan("1vs1", 20, 5000), 1).map((column) => column.label),
    ["AC", "HD"],
  );
  assert.deepEqual(prizePlan("5vs5", 63, 100)?.prizes[2], { place: 3, title: null, ac: 1000, hd: 5000, premiumDays: 7 });
  assert.equal(prizePlan("3vs3", 15, 5000), null);

  // 3vs3 with 16-31 teams: Hero for 1st, no premium.
  assert.deepEqual(
    prizeColumnsOf(prizePlan("3vs3", 20, 5000), 1).map((column) => column.label),
    ["Title", "AC", "HD"],
  );
  assert.equal(prizePlan("3vs3", 20, 5000)?.prizes[0]?.title, "Hero");
});

test("1st place gets the Owns Ship dropdown only when the tier gives a ship", () => {
  const first = prizeColumnsOf(prizePlan("2vs2", 90, 5000), 1);
  const owns = first.at(-1)!;
  assert.equal(first.at(-2)!.label, "Item / Ship");
  assert.match(owns.label, /^Owns/);
  assert.deepEqual(owns.options, ["Yes", "No"]);
  assert.ok(!prizeColumnsOf(prizePlan("2vs2", 90, 5000), 2).some((column) => column.options));
  assert.ok(!prizeColumnsOf(prizePlan("2vs2", 90, 3000), 1).some((column) => column.options));
  assert.ok(!prizeColumnsOf(prizePlan("2vs2", 40, 5000), 1).some((column) => column.options));
});

test("winner blocks fill the prize of each place under Prizepool, players stay empty", async () => {
  const wb = await read(await buildSalaryBook(input({ prizes: prizePlan("2vs2", 90, 5000), playersPerTeam: 2, substitutes: 0 })));
  const ws = wb.getWorksheet("Salary")!;
  let captain = 0;
  ws.eachRow((row, number) => {
    if (row.getCell(1).value === "Player 1 (Captain)" && captain === 0) {
      captain = number;
    }
  });
  assert.ok(captain > 0);
  assert.equal(ws.getCell(captain - 2, 3).value, "Prizepool");
  assert.equal(ws.getCell(captain - 1, 7).value, "Item / Ship");
  assert.deepEqual(
    [3, 4, 5, 6, 7].map((col) => ws.getCell(captain, col).value ?? null),
    ["Legend", 2500, 15000, 30, null],
  );
  assert.equal(ws.getCell(captain, 2).value ?? null, null);
});
