import { Workbook, type Borders, type Cell, type Fill, type Font, type Worksheet } from "exceljs";
import type { PayMode } from "../attendance/payroll.js";
import type { PlacePrize, PrizePlan } from "./prizes.js";

const FONT = "Calibri";

// Apex Horizon palette: black and gold, crimson as the accent line.
const BLACK = "FF0E0E10";
const CHARCOAL = "FF1C1C21";
const GOLD = "FFC9A44C";
const GOLD_SOFT = "FFE9D9AE";
const CRIMSON = "FF7A1F1F";
const SAND = "FFEFE6D2";
const IVORY = "FFFBF9F4";
const WHITE = "FFFFFFFF";
const LINE = "FFE2D8C3";
const TEXT = "FF1E1B16";
const MUTED = "FF6B645A";
const LINK = "FF7A5A16";
const ORANGE = "FFF8D3A6";
const ORANGE_TEXT = "FF8A4B0F";

const HAIR = { style: "thin" as const, color: { argb: LINE } };
const GRID: Partial<Borders> = { top: HAIR, left: HAIR, bottom: HAIR, right: HAIR };

export const MATCHES_SHEET = "Matches";
export const TEAMS_SHEET = "Teams";
const MATCHES_FIRST_ROW = 5;

/** Whole numbers, no thousands separator: 2500, never 2.500 or 2,500. */
const NUMBER = "0";

export const TITLE_OPTIONS = ["Legend", "Hero", "None"] as const;
export const CONVERSION_OPTIONS = ["Artcoin", "Gold", "VIP + AC", "VIP + Gold", "Other"] as const;
/** Link Upload is plain Yes / No text: a TRUE / FALSE list types text in a Spanish Excel, which the formulas miss. */
export const LINK_UPLOAD_OPTIONS = ["Yes", "No"] as const;

export type SalaryMatchLine = {
  round: string;
  match: string;
  /** `team1-team2`, or null when nothing was declared. */
  score: string | null;
  judge: string;
  recorder: string;
  /** Link Upload: Yes pays the recorder (the default), No does not. Null when no recorder worked the match. */
  linkUpload: boolean | null;
  remarks: string;
};

export type SalaryStaffLine = { name: string; gameId: string };

export type SalaryTeam = { name: string; players: string[]; gameIds: string[]; discordIds: string[] };

export type SalaryBookInput = {
  tournamentName: string;
  serverName: string;
  format: string;
  payMode: PayMode;
  payModeLabel: string;
  rates: { judge: number; recorder: number; dual: number };
  startDate: string | null;
  endDate: string | null;
  bracketUrl: string | null;
  generatedLabel: string;
  logo: Buffer | null;
  staff: SalaryStaffLine[];
  matches: SalaryMatchLine[];
  playersPerTeam: number;
  substitutes: number;
  /** Prizes by format and number of teams; null when the table has no tier for it. */
  prizes: PrizePlan;
  teams: SalaryTeam[];
};

export const ORGANISER_ROWS = 2;
export const HELPER_ROWS = 3;
export const BANNER_ROWS = 1;

/** Default salary in gold per row of each block; the org can change it on the sheet. */
export const OFFICER_SALARY = { organiser: 26000, helper: 10000, banner: 5000 } as const;

function solid(argb: string): Fill {
  return { type: "pattern", pattern: "solid", fgColor: { argb } };
}

function font(argb: string, extra: Partial<Font> = {}): Partial<Font> {
  return { name: FONT, size: 10, color: { argb }, ...extra };
}

function paint(cell: Cell, fill: string, text: string, extra: Partial<Font> = {}): void {
  cell.fill = solid(fill);
  cell.font = font(text, extra);
}

function bodyCell(cell: Cell, zebra: boolean, align: "left" | "center" = "center"): void {
  paint(cell, zebra ? IVORY : WHITE, TEXT);
  cell.border = GRID;
  cell.alignment = { vertical: "middle", horizontal: align, wrapText: true, indent: align === "left" ? 1 : 0 };
}

function title(ws: Worksheet, range: string, text: string): void {
  ws.mergeCells(range);
  const cell = ws.getCell(range.split(":")[0]!);
  cell.value = text;
  paint(cell, BLACK, GOLD, { size: 18, bold: true });
  cell.alignment = { vertical: "middle", horizontal: "center" };
  cell.border = { bottom: { style: "medium", color: { argb: CRIMSON } } };
}

function subtitle(ws: Worksheet, range: string, text: string): void {
  ws.mergeCells(range);
  const cell = ws.getCell(range.split(":")[0]!);
  cell.value = text;
  paint(cell, CHARCOAL, GOLD_SOFT, { italic: true });
  cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
}

/** A black band with gold text and a crimson underline: one per block. */
function section(ws: Worksheet, range: string, text: string): void {
  ws.mergeCells(range);
  const cell = ws.getCell(range.split(":")[0]!);
  cell.value = text;
  paint(cell, BLACK, GOLD, { size: 11, bold: true });
  cell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  cell.border = { bottom: { style: "medium", color: { argb: CRIMSON } } };
}

function headerRow(ws: Worksheet, row: number, labels: string[], startCol = 1): void {
  labels.forEach((label, index) => {
    const cell = ws.getCell(row, startCol + index);
    cell.value = label;
    paint(cell, SAND, TEXT, { bold: true });
    cell.border = GRID;
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
  });
  ws.getRow(row).height = 34;
}

/**
 * A formula with its value already worked out. Excel shows the stored value until it recalculates
 * (never, in Protected View), so the sheet reads right the moment it opens.
 */
function formula(cell: Cell, expression: string, result: string | number | boolean): void {
  cell.value = { formula: expression, result } as Cell["value"];
}

function text(cell: Cell, value: string): void {
  cell.value = value;
  cell.numFmt = "@";
}

function list(cell: Cell, options: readonly string[]): void {
  cell.dataValidation = {
    type: "list",
    allowBlank: true,
    formulae: [`"${options.join(",")}"`],
    showErrorMessage: true,
    errorTitle: "Pick a value",
    error: `Use one of: ${options.join(", ")}.`,
  };
}

function placeLabel(place: 1 | 2 | 3): string {
  return place === 1 ? "1ST PLACE" : place === 2 ? "2ND PLACE" : "3RD PLACE";
}

export const DEFAULT_WIN_REMARK = "Default win";

function isDefaultWinRemark(remarks: string): boolean {
  const value = remarks.trim().toLowerCase();
  return value === DEFAULT_WIN_REMARK.toLowerCase() || value === "dw";
}

/**
 * Paid units of one row: games for 4vs4 / 5vs5, one per match for the rest. A default win (DW) is not
 * paid, so it counts 0 for judge and recorder.
 */
export function unitsFormula(payMode: PayMode, row: number): string {
  const units =
    payMode === "per_game"
      ? `IFERROR(VALUE(TRIM(LEFT(D${row},FIND("-",D${row})-1)))+VALUE(TRIM(MID(D${row},FIND("-",D${row})+1,10))),0)`
      : `IF(D${row}="",0,1)`;
  return `IF(OR(H${row}="${DEFAULT_WIN_REMARK}",H${row}="DW"),0,${units})`;
}

/** The same paid units the formula gives, worked out here. */
export function unitsOf(payMode: PayMode, score: string | null, remarks = ""): number {
  if (!score || isDefaultWinRemark(remarks)) {
    return 0;
  }
  if (payMode !== "per_game") {
    return 1;
  }
  const [left, right] = score.split("-").map((part) => Number.parseInt(part.trim(), 10));
  return Number.isFinite(left) && Number.isFinite(right) ? left! + right! : 0;
}

/**
 * Staff-sheet formulas that read the Matches sheet. Link Upload only gates the recorder side. When the
 * judge and the recorder are the same person (Judge = Recorder on the row), a ticked row pays the
 * Judge + Recorder rate and an unticked one pays judge only.
 */
export function staffFormulas(row: number, lastMatchRow: number): { judge: string; recorder: string; dual: string } {
  const range = (column: string) => `'${MATCHES_SHEET}'!$${column}$${MATCHES_FIRST_ROW}:$${column}$${lastMatchRow}`;
  const units = range("I");
  const judge = range("E");
  const recorder = range("F");
  const update = range("G");
  const name = `$A${row}`;
  const guard = (sum: string) => `IF(${name}="",0,${sum})`;
  return {
    judge: guard(`SUMPRODUCT((${judge}=${name})*(1-(${judge}=${recorder})*(${update}="Yes"))*${units})`),
    recorder: guard(`SUMPRODUCT((${recorder}=${name})*(${judge}<>${recorder})*(${update}="Yes")*${units})`),
    dual: guard(`SUMPRODUCT((${judge}=${name})*(${judge}=${recorder})*(${update}="Yes")*${units})`),
  };
}

/** What each person worked, as the staff formulas count it from the Matches rows. */
export function staffWork(
  name: string,
  matches: SalaryMatchLine[],
  payMode: PayMode,
): { judge: number; recorder: number; dual: number } {
  const work = { judge: 0, recorder: 0, dual: 0 };
  for (const line of matches) {
    const units = unitsOf(payMode, line.score, line.remarks);
    const same = line.judge !== "" && line.judge === line.recorder;
    const update = line.linkUpload === true;
    if (line.judge === name) {
      if (!same || !update) {
        work.judge += units;
      } else {
        work.dual += units;
      }
    }
    if (line.recorder === name && !same && update) {
      work.recorder += units;
    }
  }
  return work;
}

/** The final salary text the formula gives for the default conversion, Artcoin. */
export function artcoinSalary(gold: number): string {
  return `${Math.trunc(gold / 10)}AC`;
}

/** Staff Works shows this instead of an amount when the person is also an organizer or helper. */
export const PAID_AS_OFFICER = "Paid in Org / Helper / Banner";

/**
 * Final salary from a gold total and a conversion cell (Staff Works: J and K of the row).
 * ArtCoin has no fractions: 975 gold is 97 AC, never 98.
 */
export function finalSalaryFormula(total: string, mode: string): string {
  return (
    `IF(${mode}="Artcoin",INT(${total}/10)&"AC",` +
    `IF(${mode}="Gold",ROUND(${total},0)&"HD",` +
    `IF(${mode}="VIP + AC",INT(${total}/10)-1600&"AC bp_vip",` +
    `IF(${mode}="VIP + Gold",ROUND(${total}-16000,0)&"HD bp_vip",""))))`
  );
}

function buildSalarySheet(wb: Workbook, input: SalaryBookInput, lastMatchRow: number): void {
  const ws = wb.addWorksheet("Salary", {
    views: [{ showGridLines: false, zoomScale: 100 }],
    properties: { tabColor: { argb: GOLD } },
  });
  const widths = [24, 20, 14, 16, 14, 20, 14, 18, 18, 20, 16, 18, 26];
  widths.forEach((width, index) => {
    ws.getColumn(index + 1).width = width;
  });

  title(ws, "A1:M2", input.tournamentName);
  subtitle(ws, "A3:M3", `${input.serverName} · Staff salary · Generated ${input.generatedLabel}`);
  ws.getRow(3).height = 20;

  // Header band: black behind the logo and the details panel.
  for (let row = 4; row <= 13; row += 1) {
    for (let col = 1; col <= 13; col += 1) {
      ws.getCell(row, col).fill = solid(BLACK);
    }
  }

  // Logo panel.
  ws.mergeCells("A4:C13");
  const logoCell = ws.getCell("A4");
  paint(logoCell, BLACK, GOLD, { size: 14, bold: true });
  logoCell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
  if (input.logo) {
    const image = wb.addImage({ buffer: input.logo as unknown as ArrayBuffer, extension: "png" });
    ws.addImage(image, { tl: { col: 0.55, row: 3.25 }, ext: { width: 190, height: 190 } });
  } else {
    logoCell.value = input.serverName;
  }

  // Tournament details.
  section(ws, "D4:G4", "TOURNAMENT DETAILS");
  const teamsRange = `'${TEAMS_SHEET}'!$A$5:$A$${Math.max(5, 4 + input.teams.length)}`;
  type Detail = string | { formula: string; result: number } | { text: string; hyperlink: string };
  const details: Array<[string, Detail]> = [
    ["Name of tournament", input.tournamentName],
    ["Tournament format", input.format || "—"],
    ["Number of teams", { formula: `COUNTA(${teamsRange})`, result: input.teams.length }],
    ["Server", input.serverName],
    ["Start date", input.startDate ?? "—"],
    ["End date", input.endDate ?? "—"],
    ["Bracket link", input.bracketUrl ? { text: input.bracketUrl, hyperlink: input.bracketUrl } : "—"],
    ["Pay table", input.payModeLabel],
  ];
  details.forEach(([label, value], index) => {
    const row = 5 + index;
    ws.mergeCells(`D${row}:E${row}`);
    ws.mergeCells(`F${row}:G${row}`);
    const labelCell = ws.getCell(`D${row}`);
    labelCell.value = label;
    paint(labelCell, SAND, TEXT, { bold: true });
    labelCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
    labelCell.border = GRID;
    const valueCell = ws.getCell(`F${row}`);
    valueCell.value = value;
    const isLink = typeof value === "object" && "hyperlink" in value;
    paint(valueCell, WHITE, isLink ? LINK : TEXT, isLink ? { underline: true } : { bold: true });
    valueCell.alignment = { vertical: "middle", horizontal: "left", indent: 1, shrinkToFit: true };
    valueCell.border = GRID;
    ws.getRow(row).height = 22;
  });

  // Staff works.
  const staffHeader = 15;
  section(ws, `A${staffHeader - 1}:M${staffHeader - 1}`, "STAFF WORKS");
  const unit = input.payMode === "per_game" ? "Games" : "Matches";
  const per = input.payMode === "per_game" ? "Gold/Game" : "Gold/Match";
  headerRow(ws, staffHeader, [
    "Discord Name",
    "Game ID",
    `Judge\n(${unit})`,
    `Judge Salary\n${per}`,
    `Recorder\n(${unit})`,
    `Recorder Salary\n${per}`,
    `Judge +\nRecorder`,
    `Judge + Recorder\nSalary ${per}`,
    "Bonus / Gift\n(from Org)",
    "Total Amount\nof Gold",
    "Conversion\n1000HD = 100AC",
    "Final Salary",
    "Remarks",
  ]);
  const staffFirst = staffHeader + 1;
  const staffRows = input.staff.length > 0 ? input.staff : [{ name: "", gameId: "" }];
  const staffGold: number[] = [];
  const totals = { judge: 0, recorder: 0, dual: 0, gold: 0 };
  staffRows.forEach((person, index) => {
    const row = staffFirst + index;
    const zebra = index % 2 === 1;
    const formulas = staffFormulas(row, lastMatchRow);
    const work = person.name ? staffWork(person.name, input.matches, input.payMode) : { judge: 0, recorder: 0, dual: 0 };
    const gold = work.judge * input.rates.judge + work.recorder * input.rates.recorder + work.dual * input.rates.dual;
    totals.judge += work.judge;
    totals.recorder += work.recorder;
    totals.dual += work.dual;
    totals.gold += gold;
    staffGold.push(gold);
    for (let col = 1; col <= 13; col += 1) {
      bodyCell(ws.getCell(row, col), zebra, col === 1 || col === 13 ? "left" : "center");
    }
    ws.getCell(row, 1).value = person.name;
    text(ws.getCell(row, 2), person.gameId);
    formula(ws.getCell(row, 3), formulas.judge, work.judge);
    ws.getCell(row, 4).value = input.rates.judge;
    formula(ws.getCell(row, 5), formulas.recorder, work.recorder);
    ws.getCell(row, 6).value = input.rates.recorder;
    formula(ws.getCell(row, 7), formulas.dual, work.dual);
    ws.getCell(row, 8).value = input.rates.dual;
    formula(ws.getCell(row, 10), `C${row}*D${row}+E${row}*F${row}+G${row}*H${row}+N(I${row})`, gold);
    ws.getCell(row, 11).value = "Artcoin";
    ws.getCell(row, 11).font = font(TEXT, { bold: true });
    list(ws.getCell(row, 11), CONVERSION_OPTIONS);
    // Final Salary (column L) is written once the organizer and helper rows exist: see below.
    ws.getCell(row, 12).font = font(TEXT, { bold: true });
    for (const col of [3, 4, 5, 6, 7, 8, 9, 10]) {
      ws.getCell(row, col).numFmt = NUMBER;
    }
    ws.getRow(row).height = 20;
  });
  const staffLast = staffFirst + staffRows.length - 1;
  const totalRow = staffLast + 1;
  for (let col = 1; col <= 13; col += 1) {
    const cell = ws.getCell(totalRow, col);
    paint(cell, SAND, TEXT, { bold: true });
    cell.border = GRID;
    cell.alignment = { vertical: "middle", horizontal: col === 1 ? "left" : "center", indent: col === 1 ? 1 : 0 };
  }
  ws.getCell(totalRow, 1).value = "TOTAL";
  for (const [col, letter, result] of [
    [3, "C", totals.judge],
    [5, "E", totals.recorder],
    [7, "G", totals.dual],
    [9, "I", 0],
    [10, "J", totals.gold],
  ] as const) {
    formula(ws.getCell(totalRow, col), `SUM(${letter}${staffFirst}:${letter}${staffLast})`, result);
    ws.getCell(totalRow, col).numFmt = NUMBER;
  }
  ws.getRow(totalRow).height = 22;

  // Organizers and helpers: filled by hand. When a name typed here also sits in Staff Works, its staff gold
  // is added to the officer's salary, and Staff Works stops paying it so nobody is paid twice.
  const staffNames = `$A$${staffFirst}:$A$${staffLast}`;
  const staffTotals = `$J$${staffFirst}:$J$${staffLast}`;
  const officerNames: string[] = [];
  let row = totalRow + 2;
  const officers = (heading: string, label: (index: number) => string, rows: number, salary: number) => {
    section(ws, `A${row}:M${row}`, heading);
    row += 1;
    headerRow(ws, row, [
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
    ws.mergeCells(`J${row}:M${row}`);
    row += 1;
    const first = row;
    for (let index = 0; index < rows; index += 1) {
      const zebra = index % 2 === 1;
      for (let col = 1; col <= 13; col += 1) {
        bodyCell(ws.getCell(row, col), zebra, col === 1 || col === 10 ? "left" : "center");
      }
      ws.mergeCells(`J${row}:M${row}`);
      ws.getCell(row, 1).value = label(index);
      ws.getCell(row, 3).value = salary;
      ws.getCell(row, 3).numFmt = NUMBER;
      formula(ws.getCell(row, 4), `IF(B${row}="",0,SUMIF(${staffNames},B${row},${staffTotals}))`, 0);
      ws.getCell(row, 4).numFmt = NUMBER;
      formula(ws.getCell(row, 5), `N(C${row})+D${row}`, salary);
      ws.getCell(row, 5).numFmt = NUMBER;
      ws.getCell(row, 6).value = "Artcoin";
      ws.getCell(row, 6).font = font(TEXT, { bold: true });
      list(ws.getCell(row, 6), CONVERSION_OPTIONS);
      formula(ws.getCell(row, 7), `IF(B${row}="","",${finalSalaryFormula(`E${row}`, `F${row}`)})`, "");
      ws.getCell(row, 7).font = font(TEXT, { bold: true });
      ws.getCell(row, 8).numFmt = "@";
      ws.getCell(row, 9).numFmt = "@";
      ws.getRow(row).height = 20;
      row += 1;
    }
    officerNames.push(`$B$${first}:$B$${row - 1}`);
    row += 1;
  };
  officers(
    "ORGANIZERS",
    (index) => (index === 0 ? "Head Organizer" : `Organizer ${index + 1}`),
    ORGANISER_ROWS,
    OFFICER_SALARY.organiser,
  );
  officers("HELPERS", (index) => `Helper ${index + 1}`, HELPER_ROWS, OFFICER_SALARY.helper);
  officers("BANNER DESIGNER", () => "Banner Designer", BANNER_ROWS, OFFICER_SALARY.banner);

  // Staff Works final salary: the amount, unless the person is listed as an organizer or helper.
  const listedAsOfficer = (cell: string) => officerNames.map((range) => `COUNTIF(${range},${cell})`).join("+");
  staffRows.forEach((person, index) => {
    const staffRow = staffFirst + index;
    formula(
      ws.getCell(staffRow, 12),
      `IF($A${staffRow}="","",IF(${listedAsOfficer(`$A${staffRow}`)}>0,"${PAID_AS_OFFICER}",${finalSalaryFormula(`J${staffRow}`, `K${staffRow}`)}))`,
      person.name ? artcoinSalary(staffGold[index] ?? 0) : "",
    );
  });

  // Podium: one block per place, sized by the format plus the substitutes asked for. Players are left
  // empty; the prize columns under Prizepool follow the prize table (format and number of teams).
  for (const place of [1, 2, 3] as const) {
    const prizeColumns = prizeColumnsOf(input.prizes, place);
    const prize = input.prizes?.prizes.find((entry) => entry.place === place) ?? null;
    section(ws, `A${row}:M${row}`, placeLabel(place));
    row += 1;

    const tail = 3 + prizeColumns.length;
    const remarks = tail + 3;
    const top = row;
    const sub = row + 1;
    const fixed: Array<[number, string]> = [
      [1, "Sl. No."],
      [2, "Player Name"],
      [tail, "Game ID"],
      [tail + 1, "Current Title"],
      [tail + 2, "Discord ID"],
      [remarks, "Remarks"],
    ];
    headerRow(ws, top, Array(13).fill(""));
    headerRow(ws, sub, Array(13).fill(""));
    ws.getRow(top).height = 20;
    ws.getRow(sub).height = 30;
    for (const [col, label] of fixed) {
      ws.getCell(top, col).value = label;
      ws.mergeCells(top, col, sub, col === remarks ? 13 : col);
    }
    if (prizeColumns.length === 1 && !input.prizes) {
      ws.getCell(top, 3).value = "Prizepool";
      ws.mergeCells(top, 3, sub, 3);
    } else {
      ws.getCell(top, 3).value = "Prizepool";
      ws.mergeCells(top, 3, top, 2 + prizeColumns.length);
      prizeColumns.forEach((column, offset) => {
        ws.getCell(sub, 3 + offset).value = column.label;
      });
    }
    row += 2;

    const slots = input.playersPerTeam + input.substitutes;
    for (let index = 0; index < slots; index += 1) {
      const zebra = index % 2 === 1;
      for (let col = 1; col <= 13; col += 1) {
        bodyCell(ws.getCell(row, col), zebra, col === 1 || col === remarks ? "left" : "center");
      }
      ws.mergeCells(row, remarks, row, 13);
      const substitute = index >= input.playersPerTeam;
      ws.getCell(row, 1).value =
        index === 0 ? "Player 1 (Captain)" : substitute ? `Player ${index + 1} (Substitute)` : `Player ${index + 1}`;
      prizeColumns.forEach((column, offset) => {
        const cell = ws.getCell(row, 3 + offset);
        cell.numFmt = column.numFmt;
        if (column.options) {
          list(cell, column.options);
        }
        const value = prize ? column.value(prize) : null;
        if (value != null) {
          cell.value = value;
          cell.font = font(TEXT, { bold: true });
        }
      });
      ws.getCell(row, tail).numFmt = "@";
      list(ws.getCell(row, tail + 1), TITLE_OPTIONS);
      ws.getCell(row, tail + 2).numFmt = "@";
      ws.getRow(row).height = 20;
      row += 1;
    }
    row += 1;
  }
}

type PrizeColumn = {
  label: string;
  numFmt: string;
  value: (prize: PlacePrize) => string | number | null;
  /** Dropdown values, when the column is a pick list. */
  options?: readonly string[];
};

export const OWNS_SHIP_OPTIONS = ["Yes", "No"] as const;

/**
 * Sub-columns under Prizepool for one place. Without a prize table there is a single column, filled by hand.
 * When the tier gives a ship, 1st place also gets a Yes / No column: does the player already own it.
 */
export function prizeColumnsOf(plan: PrizePlan, place: 1 | 2 | 3): PrizeColumn[] {
  if (!plan) {
    return [{ label: "Prizepool", numFmt: "General", value: () => null }];
  }
  const columns: PrizeColumn[] = [];
  if (plan.columns.title) {
    columns.push({ label: "Title", numFmt: "@", value: (prize) => prize.title });
  }
  columns.push({ label: "AC", numFmt: NUMBER, value: (prize) => prize.ac });
  columns.push({ label: "HD", numFmt: NUMBER, value: (prize) => prize.hd });
  if (plan.columns.premium) {
    columns.push({ label: "Premium\n(days)", numFmt: "0", value: (prize) => prize.premiumDays });
  }
  if (plan.columns.item) {
    columns.push({ label: "Item / Ship", numFmt: "@", value: () => null });
    if (place === 1) {
      columns.push({ label: "Owns\nShip", numFmt: "@", value: () => null, options: OWNS_SHIP_OPTIONS });
    }
  }
  return columns;
}

function buildMatchesSheet(wb: Workbook, input: SalaryBookInput): void {
  const ws = wb.addWorksheet(MATCHES_SHEET, {
    views: [{ state: "frozen", ySplit: 4, showGridLines: false }],
    properties: { tabColor: { argb: CRIMSON } },
  });
  [8, 18, 38, 10, 20, 20, 12, 34, 12].forEach((width, index) => {
    ws.getColumn(index + 1).width = width;
  });
  title(ws, "A1:I2", `${input.tournamentName} · Matches`);
  subtitle(
    ws,
    "A3:I3",
    "Every match is paid by default. Set Link Upload to No when the recorder did not upload the video: the row turns orange and that recorder is not paid for it. Default wins are not paid.",
  );
  ws.getRow(3).height = 30;
  headerRow(ws, 4, [
    "Sl. No.",
    "Round",
    "Match",
    "Score",
    "Judge",
    "Recorder",
    "Link\nUpload",
    "Remarks",
    input.payMode === "per_game" ? "Paid\nGames" : "Paid\nMatches",
  ]);

  const rows = input.matches;
  rows.forEach((line, index) => {
    const row = MATCHES_FIRST_ROW + index;
    const zebra = index % 2 === 1;
    for (let col = 1; col <= 9; col += 1) {
      bodyCell(ws.getCell(row, col), zebra, col === 3 || col === 8 ? "left" : "center");
    }
    ws.getCell(row, 1).value = index + 1;
    ws.getCell(row, 2).value = line.round;
    ws.getCell(row, 3).value = line.match;
    text(ws.getCell(row, 4), line.score ?? "");
    ws.getCell(row, 5).value = line.judge;
    ws.getCell(row, 6).value = line.recorder;
    const update = ws.getCell(row, 7);
    if (line.linkUpload != null) {
      update.value = line.linkUpload ? "Yes" : "No";
    }
    list(update, LINK_UPLOAD_OPTIONS);
    update.font = font(TEXT, { bold: true });
    ws.getCell(row, 8).value = line.remarks;
    formula(ws.getCell(row, 9), unitsFormula(input.payMode, row), unitsOf(input.payMode, line.score, line.remarks));
    ws.getRow(row).height = 20;
  });

  const last = Math.max(MATCHES_FIRST_ROW, MATCHES_FIRST_ROW + rows.length - 1);
  ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: last, column: 9 } };
  ws.addConditionalFormatting({
    ref: `A${MATCHES_FIRST_ROW}:I${last}`,
    rules: [
      {
        type: "expression",
        priority: 1,
        formulae: [`AND($F${MATCHES_FIRST_ROW}<>"",$G${MATCHES_FIRST_ROW}="No")`],
        style: {
          fill: { type: "pattern", pattern: "solid", bgColor: { argb: ORANGE } },
          font: { color: { argb: ORANGE_TEXT }, bold: true },
        },
      },
    ],
  });
}

function buildTeamsSheet(wb: Workbook, input: SalaryBookInput): void {
  const ws = wb.addWorksheet(TEAMS_SHEET, {
    views: [{ state: "frozen", ySplit: 4, showGridLines: false }],
    properties: { tabColor: { argb: GOLD } },
  });
  [26, 24, 22, 24].forEach((width, index) => {
    ws.getColumn(index + 1).width = width;
  });
  title(ws, "A1:D2", `${input.tournamentName} · Teams`);
  subtitle(ws, "A3:D3", `${input.teams.length} ${input.teams.length === 1 ? "entry" : "entries"} · ${input.format}`);
  headerRow(ws, 4, ["Team Name", "Players", "Game ID", "Discord ID"]);
  input.teams.forEach((team, index) => {
    const row = 5 + index;
    const zebra = index % 2 === 1;
    for (let col = 1; col <= 4; col += 1) {
      bodyCell(ws.getCell(row, col), zebra, col === 1 ? "left" : "center");
    }
    ws.getCell(row, 1).value = team.name;
    ws.getCell(row, 1).font = font(TEXT, { bold: true });
    ws.getCell(row, 2).value = team.players.join("\n");
    text(ws.getCell(row, 3), team.gameIds.join("\n"));
    text(ws.getCell(row, 4), team.discordIds.join("\n"));
    ws.getRow(row).height = Math.max(20, 14 * Math.max(team.players.length, team.gameIds.length, 1) + 6);
  });
}

export async function buildSalaryBook(input: SalaryBookInput): Promise<Buffer> {
  const wb = new Workbook();
  wb.creator = input.serverName;
  wb.created = new Date();
  wb.calcProperties.fullCalcOnLoad = true;

  const lastMatchRow = Math.max(MATCHES_FIRST_ROW, MATCHES_FIRST_ROW + input.matches.length - 1);
  buildSalarySheet(wb, input, lastMatchRow);
  buildMatchesSheet(wb, input);
  buildTeamsSheet(wb, input);

  const data = await wb.xlsx.writeBuffer();
  return Buffer.from(data as ArrayBuffer);
}
