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
  linkUpload: true,
  remarks: "",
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
    matches: [line(), line({ match: "C vs D", linkUpload: false })],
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

test("salary book has the three sheets in order", async () => {
  const wb = await read(await buildSalaryBook(input()));
  assert.deepEqual(
    wb.worksheets.map((ws) => ws.name),
    ["Salary", "Matches", "Teams"],
  );
});

test("recorder pay is gated by Link Upload, judge pay is not", () => {
  const formulas = staffFormulas(16, 6);
  // No Same Staff column: the formulas compare Judge and Recorder themselves.
  assert.match(formulas.recorder, /\('Matches'!\$G\$5:\$G\$6="Yes"\)/);
  assert.doesNotMatch(JSON.stringify(formulas), /TRUE|FALSE/);
  assert.match(formulas.recorder, /'Matches'!\$E\$5:\$E\$6<>'Matches'!\$F\$5:\$F\$6/);
  assert.match(formulas.dual, /'Matches'!\$E\$5:\$E\$6='Matches'!\$F\$5:\$F\$6/);
  assert.doesNotMatch(JSON.stringify(formulas), /\$J\$|\$K\$/);
});

test("default wins are not paid", async () => {
  const wb = await read(
    await buildSalaryBook(input({ matches: [line(), line({ match: "C vs D", remarks: "Default win" })] })),
  );
  const matches = wb.getWorksheet("Matches")!;
  assert.match(formulaOf(matches.getCell("I6").value), /^IF\(OR\(H6="Default win",H6="DW"\),0,/);
  // The DW row stores 0 (ExcelJS reads a stored 0 back as no result).
  assert.equal((matches.getCell("I6").value as { result?: unknown }).result ?? 0, 0);
  const salary = wb.getWorksheet("Salary")!;
  assert.equal((salary.getCell("C16").value as { result?: unknown }).result, 3);
});

test("matches sheet keeps the box, marks unticked rows orange, and counts games per score", async () => {
  const wb = await read(await buildSalaryBook(input()));
  const ws = wb.getWorksheet("Matches")!;
  assert.equal(ws.getCell("G4").value, "Link\nUpload");
  assert.equal(ws.getCell("G5").value, "Yes");
  assert.equal(ws.getCell("G6").value, "No");
  assert.deepEqual(ws.getCell("G5").dataValidation.formulae, ['"Yes,No"']);
  assert.match(formulaOf(ws.getCell("I5").value), /FIND\("-",D5\)/);
  const rules = JSON.stringify(ws.conditionalFormattings ?? []);
  assert.match(rules, /AND\(\$F5<>\\"\\",\$G5=\\"No\\"\)/);
});

test("ArtCoin is truncated, never rounded up", () => {
  assert.match(finalSalaryFormula("J16", "K16"), /INT\(J16\/10\)&"AC"/);
  assert.doesNotMatch(finalSalaryFormula("J16", "K16"), /ROUND\(J16\/10/);
});

test("an organizer or helper who also worked as staff gets that gold, and Staff Works stops paying it", async () => {
  const wb = await read(await buildSalaryBook(input()));
  const ws = wb.getWorksheet("Salary")!;
  let head = 0;
  ws.eachRow((row, number) => {
    if (row.getCell(1).value === "Head Organizer") {
      head = number;
    }
  });
  assert.ok(head > 0);
  assert.equal(ws.getCell(head - 1, 4).value, "Staff Work\n(Gold)");
  assert.equal(ws.getCell(head - 1, 6).value, "Conversion\n1000HD = 100AC");
  // Staff gold: the name typed in B is looked up in Staff Works (A16:A17, J16:J17).
  assert.equal(formulaOf(ws.getCell(head, 4).value), `IF(B${head}="",0,SUMIF($A$16:$A$17,B${head},$J$16:$J$17))`);
  assert.equal(formulaOf(ws.getCell(head, 5).value), `N(C${head})+D${head}`);
  assert.equal(ws.getCell(head, 6).value, "Artcoin");
  assert.deepEqual(ws.getCell(head, 6).dataValidation.formulae, ['"Artcoin,Gold,VIP + AC,VIP + Gold,Other"']);
  assert.match(formulaOf(ws.getCell(head, 7).value), new RegExp(`^IF\\(B${head}="","",IF\\(F${head}="Artcoin",INT\\(E${head}/10\\)`));
  // Staff Works checks the organizer and helper blocks before paying; the banner designer stands apart.
  const staffFinal = formulaOf(ws.getCell("L16").value);
  assert.match(
    staffFinal,
    /IF\(COUNTIF\(\$B\$\d+:\$B\$\d+,\$A16\)\+COUNTIF\(\$B\$\d+:\$B\$\d+,\$A16\)>0,"Paid in Org \/ Helper"/,
  );
});

function officerRow(ws: import("exceljs").Worksheet, label: string): number {
  let found = 0;
  ws.eachRow((row, number) => {
    if (row.getCell(1).value === label) {
      found = number;
    }
  });
  return found;
}

test("helpers have a bonus; the banner designer has a bonus and no staff work", async () => {
  const wb = await read(await buildSalaryBook(input()));
  const ws = wb.getWorksheet("Salary")!;
  const header = (row: number) => [3, 4, 5, 6].map((col) => ws.getCell(row - 1, col).value);

  const organiser = officerRow(ws, "Head Organizer");
  assert.deepEqual(header(organiser), ["Salary\n(Gold)", "Staff Work\n(Gold)", "Total Amount\nof Gold", "Conversion\n1000HD = 100AC"]);

  const helper = officerRow(ws, "Helper 1");
  assert.deepEqual(header(helper), ["Salary\n(Gold)", "Bonus / Gift\n(from Org)", "Staff Work\n(Gold)", "Total Amount\nof Gold"]);
  assert.equal(formulaOf(ws.getCell(helper, 6).value), `N(C${helper})+N(D${helper})+E${helper}`);

  const banner = officerRow(ws, "Banner Designer");
  assert.deepEqual(header(banner), ["Salary\n(Gold)", "Bonus / Gift\n(from Org)", "Total Amount\nof Gold", "Conversion\n1000HD = 100AC"]);
  assert.equal(formulaOf(ws.getCell(banner, 5).value), `N(C${banner})+N(D${banner})`);
  assert.doesNotMatch(JSON.stringify(ws.getRow(banner).values), /SUMIF/);
});

test("picked organizers and helpers fill name, MW ID and DC ID, and collect their staff gold", async () => {
  const wb = await read(
    await buildSalaryBook(
      input({
        organisers: [{ name: "judge.one", gameId: "MW111", discordId: "111111111111111111" }, null],
        helpers: [null, { name: "help.two", gameId: "", discordId: "222222222222222222" }],
      }),
    ),
  );
  const ws = wb.getWorksheet("Salary")!;
  const head = officerRow(ws, "Head Organizer");
  assert.deepEqual(
    [2, 8, 9].map((col) => ws.getCell(head, col).value),
    ["judge.one", "MW111", "111111111111111111"],
  );
  const cached = (row: number, col: number) => (ws.getCell(row, col).value as { result?: unknown }).result;
  // judge.one: 6 games as judge = 1950 gold on top of 26000.
  assert.equal(cached(head, 4), 1950);
  assert.equal(cached(head, 5), 27950);
  assert.equal(cached(head, 7), "2795AC");
  assert.equal(cached(16, 12), "Paid in Org / Helper");
  assert.equal(ws.getCell(officerRow(ws, "Organizer 2"), 2).value ?? null, null);
  const helper2 = officerRow(ws, "Helper 2");
  assert.equal(ws.getCell(helper2, 2).value, "help.two");
  assert.equal(ws.getCell(helper2, 10).value, "222222222222222222");
});

test("picked podium teams fill their players and the place heading", async () => {
  const wb = await read(
    await buildSalaryBook(
      input({
        podium: [
          {
            place: 2,
            team: "Team B",
            players: [
              { name: "cap", gameId: "AAA", title: "[Hero]", discordId: "333333333333333333" },
              { name: "two", gameId: "BBB", title: "", discordId: "444444444444444444" },
            ],
          },
        ],
      }),
    ),
  );
  const ws = wb.getWorksheet("Salary")!;
  let heading = 0;
  ws.eachRow((row, number) => {
    if (row.getCell(1).value === "2ND PLACE · Team B") {
      heading = number;
    }
  });
  assert.ok(heading > 0);
  const captain = heading + 3;
  assert.equal(ws.getCell(captain, 1).value, "Player 1 (Captain)");
  assert.equal(ws.getCell(captain, 2).value, "cap");
  const values = ws.getRow(captain).values as unknown[];
  assert.ok(values.includes("AAA") && values.includes("Hero") && values.includes("333333333333333333"));
  assert.equal(ws.getCell(captain + 2, 2).value ?? null, null);
});

test("podium picks find the member's registered team, one place each", async () => {
  const { podiumTeams } = await import("../src/commands/tournament/salary.js");
  const roster = [
    { teamName: "Alpha", players: [{ slot: 1, discordTag: "a", discordId: "1", gameName: "A1", gameId: "G1", currentTitle: "Legend" }], extra: [] },
    { teamName: "", players: [{ slot: 0, discordTag: "solo_cap", discordId: "2", gameName: "", gameId: "G2", currentTitle: "" }], extra: [] },
  ];
  // Picks are Discord IDs of any member; the team is found by its players.
  const ok = podiumTeams(roster, ["1", null, "2"]);
  assert.ok("teams" in ok);
  assert.deepEqual(
    ok.teams.map((team) => [team.place, team.team, team.players[0]?.name]),
    [
      [1, "Alpha", "A1"],
      [3, "solo_cap", "solo_cap"],
    ],
  );
  assert.ok("error" in podiumTeams(roster, ["999", null, null]));
  assert.ok("error" in podiumTeams(roster, ["1", "1", null]));
});

test("per-match formats pay one unit per match", async () => {
  const wb = await read(await buildSalaryBook(input({ format: "2vs2", payMode: "per_match" })));
  assert.equal(
    formulaOf(wb.getWorksheet("Matches")!.getCell("I5").value),
    'IF(OR(H5="Default win",H5="DW"),0,IF(D5="",0,1))',
  );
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

test("organizer, helper and banner rows: empty names, default salaries, no schedules column", async () => {
  const wb = await read(await buildSalaryBook(input()));
  const ws = wb.getWorksheet("Salary")!;
  const rows: Array<[string, unknown, unknown]> = [];
  let header = 0;
  ws.eachRow((row, number) => {
    const value = row.getCell(1).value;
    if (typeof value === "string" && /^(Head Organizer|Organizer \d|Helper \d|Banner Designer)$/.test(value)) {
      rows.push([value, row.getCell(2).value, row.getCell(3).value]);
      header ||= number - 1;
    }
  });
  assert.deepEqual(rows, [
    ["Head Organizer", null, 26000],
    ["Organizer 2", null, 26000],
    ["Helper 1", null, 10000],
    ["Helper 2", null, 10000],
    ["Helper 3", null, 10000],
    ["Banner Designer", null, 5000],
  ]);
  const labels = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((col) => ws.getCell(header, col).value);
  assert.deepEqual(labels, [
    "Sl. No.",
    "Name",
    "Salary\n(Gold)",
    "Staff Work\n(Gold)",
    "Total Amount\nof Gold",
    "Conversion\n1000HD = 100AC",
    "Final Salary",
    "MW ID",
    "DC ID",
    "Remarks",
  ]);
});

test("formulas carry their value, so the sheet reads right in Protected View", async () => {
  const wb = await read(await buildSalaryBook(input()));
  const ws = wb.getWorksheet("Salary")!;
  const result = (address: string) => (ws.getCell(address).value as { result?: unknown } | null)?.result;
  // Row 16 is judge.one: judge on both 2-1 matches (3 games each). Row 17 is rec.one: the second
  // match has Link Upload on No, so only 3 games count.
  assert.equal(result("C16"), 6);
  assert.equal(result("J16"), 6 * 325);
  assert.equal(result("L16"), "195AC");
  assert.equal(result("E17"), 3);
  assert.equal(result("J17"), 3 * 325);
  // Under 1000 gold the conversion starts on Gold, not Artcoin.
  assert.equal(ws.getCell("K16").value, "Artcoin");
  assert.equal(ws.getCell("K17").value, "Gold");
  assert.equal(result("L17"), "975HD");
  assert.equal(result("F7"), 1);
  assert.equal(ws.getCell("C16").numFmt, "0");
  const matches = wb.getWorksheet("Matches")!;
  assert.equal((matches.getCell("I5").value as { result?: unknown }).result, 3);
});

test("match lines follow bracket order and start Link Upload on Yes for every recorder", async () => {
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
  // Paid by default, with or without a recording: only the org sets No.
  assert.equal(lines[0]!.linkUpload, true);
  assert.equal(lines[1]!.linkUpload, true);
  assert.equal(lines[2]!.linkUpload, true);
  assert.equal(lines[2]!.remarks, "Default win");
  assert.equal(lines[0]!.score, "2-0");
  // A declared result without attendance pays nobody: pay follows attendance.
  assert.equal(lines[3]!.score, "3-2");
  assert.equal(lines[3]!.judge, "");
  assert.equal(lines[3]!.recorder, "");
  assert.equal(lines[3]!.linkUpload, null);
  assert.equal(lines[3]!.remarks, "No attendance mark");
  assert.ok(!("scheduledBy" in lines[3]!));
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

test("conversion starts on Gold under 1000 gold, Artcoin from 1000", async () => {
  const { defaultConversion, defaultSalary } = await import("../src/commands/tournament/salary-book.js");
  assert.equal(defaultConversion(0), "Gold");
  assert.equal(defaultConversion(999), "Gold");
  assert.equal(defaultConversion(1000), "Artcoin");
  assert.equal(defaultSalary(975), "975HD");
  assert.equal(defaultSalary(1950), "195AC");
});
