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
export const LINKS_SHEET = "Links";
const MATCHES_FIRST_ROW = 5;

export const TITLE_OPTIONS = ["Legend", "Hero", "None"] as const;
export const CONVERSION_OPTIONS = ["Artcoin", "Gold", "VIP + AC", "VIP + Gold", "Other"] as const;

export type SalaryMatchLine = {
  round: string;
  match: string;
  /** `team1-team2`, or null when nothing was declared. */
  score: string | null;
  judge: string;
  recorder: string;
  /** Null when no recorder worked the match: the box stays empty. */
  updateSalary: boolean | null;
  remarks: string;
  scheduledBy: string;
  links: string[];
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

function formula(cell: Cell, expression: string): void {
  cell.value = { formula: expression };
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

/** Paid units of one row: games for 4vs4 / 5vs5, one per match for the rest. */
export function unitsFormula(payMode: PayMode, row: number): string {
  if (payMode === "per_game") {
    return `IFERROR(VALUE(TRIM(LEFT(D${row},FIND("-",D${row})-1)))+VALUE(TRIM(MID(D${row},FIND("-",D${row})+1,10))),0)`;
  }
  return `IF(D${row}="",0,1)`;
}

/** Staff-sheet formulas that read the Matches sheet. The checkbox only gates the recorder side. */
export function staffFormulas(row: number, lastMatchRow: number): { judge: string; recorder: string; dual: string } {
  const range = (column: string) => `'${MATCHES_SHEET}'!$${column}$${MATCHES_FIRST_ROW}:$${column}$${lastMatchRow}`;
  const units = range("I");
  const judge = range("E");
  const recorder = range("F");
  const update = range("G");
  const same = range("J");
  const name = `$A${row}`;
  return {
    judge: `SUMIFS(${units},${judge},${name},${same},FALSE)+SUMIFS(${units},${judge},${name},${same},TRUE,${update},FALSE)`,
    recorder: `SUMIFS(${units},${recorder},${name},${same},FALSE,${update},TRUE)`,
    dual: `SUMIFS(${units},${judge},${name},${same},TRUE,${update},TRUE)`,
  };
}

/** ArtCoin has no fractions: 975 gold is 97 AC, never 98. */
export function finalSalaryFormula(row: number): string {
  const total = `J${row}`;
  const mode = `K${row}`;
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

  // Header band: black behind the logo, details and summary panels.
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
  const details: Array<[string, string | { formula: string } | { text: string; hyperlink: string }]> = [
    ["Name of tournament", input.tournamentName],
    ["Tournament format", input.format || "—"],
    ["Number of teams", { formula: `COUNTA(${teamsRange})` }],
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
  staffRows.forEach((person, index) => {
    const row = staffFirst + index;
    const zebra = index % 2 === 1;
    const formulas = staffFormulas(row, lastMatchRow);
    for (let col = 1; col <= 13; col += 1) {
      bodyCell(ws.getCell(row, col), zebra, col === 1 || col === 13 ? "left" : "center");
    }
    ws.getCell(row, 1).value = person.name;
    text(ws.getCell(row, 2), person.gameId);
    formula(ws.getCell(row, 3), formulas.judge);
    ws.getCell(row, 4).value = input.rates.judge;
    formula(ws.getCell(row, 5), formulas.recorder);
    ws.getCell(row, 6).value = input.rates.recorder;
    formula(ws.getCell(row, 7), formulas.dual);
    ws.getCell(row, 8).value = input.rates.dual;
    formula(ws.getCell(row, 10), `C${row}*D${row}+E${row}*F${row}+G${row}*H${row}+N(I${row})`);
    ws.getCell(row, 11).value = "Artcoin";
    ws.getCell(row, 11).font = font(TEXT, { bold: true });
    list(ws.getCell(row, 11), CONVERSION_OPTIONS);
    formula(ws.getCell(row, 12), finalSalaryFormula(row));
    ws.getCell(row, 12).font = font(TEXT, { bold: true });
    for (const col of [3, 4, 5, 6, 7, 8, 9, 10]) {
      ws.getCell(row, col).numFmt = "#,##0";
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
  for (const [col, letter] of [
    [3, "C"],
    [5, "E"],
    [7, "G"],
    [9, "I"],
    [10, "J"],
  ] as const) {
    formula(ws.getCell(totalRow, col), `SUM(${letter}${staffFirst}:${letter}${staffLast})`);
    ws.getCell(totalRow, col).numFmt = "#,##0";
  }
  ws.getRow(totalRow).height = 22;

  // Salary summary, next to the details. It reads the staff block above, so it comes after it.
  section(ws, "I4:M4", "SALARY SUMMARY");
  const matchRange = (column: string) => `'${MATCHES_SHEET}'!$${column}$${MATCHES_FIRST_ROW}:$${column}$${lastMatchRow}`;
  const summary: Array<[string, string | { formula: string }]> = [
    ["Rates (judge · recorder · both)", `${input.rates.judge} · ${input.rates.recorder} · ${input.rates.dual} ${per}`],
    ["Matches on the bracket", { formula: `COUNTA(${matchRange("C")})` }],
    ["Matches with a score", { formula: `COUNTIF(${matchRange("D")},"?*")` }],
    ["Recordings not counted", { formula: `COUNTIFS(${matchRange("F")},"?*",${matchRange("G")},FALSE)` }],
    ["Staff paid", { formula: `COUNTIF(J${staffFirst}:J${staffLast},">0")` }],
    ["Total gold", { formula: `SUM(J${staffFirst}:J${staffLast})` }],
  ];
  summary.forEach(([label, value], index) => {
    const row = 5 + index;
    ws.mergeCells(`I${row}:K${row}`);
    ws.mergeCells(`L${row}:M${row}`);
    const labelCell = ws.getCell(`I${row}`);
    labelCell.value = label;
    paint(labelCell, SAND, TEXT, { bold: true });
    labelCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
    labelCell.border = GRID;
    const valueCell = ws.getCell(`L${row}`);
    valueCell.value = value;
    const last = index === summary.length - 1;
    paint(valueCell, last ? BLACK : WHITE, last ? GOLD : TEXT, { bold: true });
    valueCell.alignment = { vertical: "middle", horizontal: "center" };
    valueCell.border = GRID;
    valueCell.numFmt = "#,##0";
  });

  // Organizers and helpers: left empty for the org to fill. Schedules taken counts once a name is typed.
  let row = totalRow + 2;
  const officers = (heading: string, label: (index: number) => string, rows: number) => {
    section(ws, `A${row}:I${row}`, heading);
    row += 1;
    headerRow(ws, row, ["Sl. No.", "Name", "Salary", "MW ID", "DC ID", "No. of Schedules\nTaken", "Remarks"]);
    ws.mergeCells(`G${row}:I${row}`);
    row += 1;
    for (let index = 0; index < rows; index += 1) {
      const zebra = index % 2 === 1;
      for (let col = 1; col <= 9; col += 1) {
        bodyCell(ws.getCell(row, col), zebra, col === 1 || col === 7 ? "left" : "center");
      }
      ws.mergeCells(`G${row}:I${row}`);
      ws.getCell(row, 1).value = label(index);
      ws.getCell(row, 3).numFmt = "#,##0";
      ws.getCell(row, 4).numFmt = "@";
      ws.getCell(row, 5).numFmt = "@";
      formula(ws.getCell(row, 6), `IF(B${row}="","",COUNTIF(${matchRange("K")},B${row}))`);
      ws.getRow(row).height = 20;
      row += 1;
    }
    row += 1;
  };
  officers("ORGANIZERS", (index) => (index === 0 ? "Head Organizer" : `Organizer ${index + 1}`), ORGANISER_ROWS);
  officers("HELPERS", (index) => `Helper ${index + 1}`, HELPER_ROWS);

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
  columns.push({ label: "AC", numFmt: "#,##0", value: (prize) => prize.ac });
  columns.push({ label: "HD", numFmt: "#,##0", value: (prize) => prize.hd });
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
  [8, 18, 38, 10, 20, 20, 12, 34, 12, 12, 20].forEach((width, index) => {
    ws.getColumn(index + 1).width = width;
  });
  title(ws, "A1:K2", `${input.tournamentName} · Matches`);
  subtitle(
    ws,
    "A3:K3",
    "Untick Update Salary when the recorder did not upload the video: the row turns orange and that recorder is not paid for it.",
  );
  ws.getRow(3).height = 30;
  headerRow(ws, 4, [
    "Sl. No.",
    "Round",
    "Match",
    "Score",
    "Judge",
    "Recorder",
    "Update\nSalary",
    "Remarks",
    input.payMode === "per_game" ? "Paid\nGames" : "Paid\nMatches",
    "Same\nStaff",
    "Scheduled By",
  ]);

  const rows = input.matches;
  rows.forEach((line, index) => {
    const row = MATCHES_FIRST_ROW + index;
    const zebra = index % 2 === 1;
    for (let col = 1; col <= 11; col += 1) {
      bodyCell(ws.getCell(row, col), zebra, col === 3 || col === 8 ? "left" : "center");
    }
    ws.getCell(row, 1).value = index + 1;
    ws.getCell(row, 2).value = line.round;
    ws.getCell(row, 3).value = line.match;
    text(ws.getCell(row, 4), line.score ?? "");
    ws.getCell(row, 5).value = line.judge;
    ws.getCell(row, 6).value = line.recorder;
    const update = ws.getCell(row, 7);
    if (line.updateSalary != null) {
      update.value = line.updateSalary;
    }
    list(update, ["TRUE", "FALSE"]);
    update.font = font(TEXT, { bold: true });
    ws.getCell(row, 8).value = line.remarks;
    formula(ws.getCell(row, 9), unitsFormula(input.payMode, row));
    formula(ws.getCell(row, 10), `AND(E${row}<>"",E${row}=F${row})`);
    ws.getCell(row, 11).value = line.scheduledBy;
    ws.getRow(row).height = 20;
  });

  const last = Math.max(MATCHES_FIRST_ROW, MATCHES_FIRST_ROW + rows.length - 1);
  ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: last, column: 11 } };
  ws.addConditionalFormatting({
    ref: `A${MATCHES_FIRST_ROW}:K${last}`,
    rules: [
      {
        type: "expression",
        priority: 1,
        formulae: [`AND($F${MATCHES_FIRST_ROW}<>"",$G${MATCHES_FIRST_ROW}=FALSE)`],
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

function buildLinksSheet(wb: Workbook, input: SalaryBookInput): void {
  const ws = wb.addWorksheet(LINKS_SHEET, {
    views: [{ state: "frozen", ySplit: 4, showGridLines: false }],
    properties: { tabColor: { argb: CRIMSON } },
  });
  const slots = Math.max(1, ...input.matches.map((line) => line.links.length));
  const columns = 4 + slots;
  [8, 18, 38, 20].forEach((width, index) => {
    ws.getColumn(index + 1).width = width;
  });
  for (let index = 0; index < slots; index += 1) {
    ws.getColumn(5 + index).width = 44;
  }
  const lastLetter = ws.getColumn(columns).letter;
  title(ws, `A1:${lastLetter}2`, `${input.tournamentName} · Video Links`);
  subtitle(ws, `A3:${lastLetter}3`, "One row per match, in bracket order. Empty when no video was uploaded.");
  headerRow(ws, 4, [
    "Sl. No.",
    "Round",
    "Match",
    "Recorder",
    ...Array.from({ length: slots }, (_, index) => (slots === 1 ? "Video" : `Video ${index + 1}`)),
  ]);
  input.matches.forEach((line, index) => {
    const row = 5 + index;
    const zebra = index % 2 === 1;
    for (let col = 1; col <= columns; col += 1) {
      bodyCell(ws.getCell(row, col), zebra, col === 3 || col > 4 ? "left" : "center");
    }
    ws.getCell(row, 1).value = index + 1;
    ws.getCell(row, 2).value = line.round;
    ws.getCell(row, 3).value = line.match;
    ws.getCell(row, 4).value = line.recorder;
    line.links.forEach((link, offset) => {
      const cell = ws.getCell(row, 5 + offset);
      cell.value = { text: link, hyperlink: link };
      cell.font = font(LINK, { underline: true });
    });
    ws.getRow(row).height = 20;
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
  buildLinksSheet(wb, input);

  const data = await wb.xlsx.writeBuffer();
  return Buffer.from(data as ArrayBuffer);
}
