import { AttachmentBuilder, ContainerBuilder, type ChatInputCommandInteraction, type Guild } from "discord.js";
import type { Attendance, Schedule, Tournament } from "@prisma/client";
import { emojis } from "../../emojis.js";
import { fetchChallongeBracket, parseScoresCsv } from "../../lib/challonge.js";
import { decryptSecret } from "../../lib/crypto.js";
import { formatUser } from "../../lib/formatters.js";
import { prisma } from "../../lib/prisma.js";
import type { SheetTeam } from "../../lib/sheet.js";
import { attachedFile, divider, headingWithThumbnail, textBlock, v2Flags } from "../../lib/v2.js";
import { PAY_RATES, hasRecordingLink, isDefaultWin, payModeForFormat, payModeLabel } from "../attendance/payroll.js";
import { whereActive } from "../attendance/store.js";
import { groupLetters } from "../room/bracket.js";
import { escapeDiscord } from "../room/labels.js";
import { requireOrganiser } from "./access.js";
import { compareKeys, matchTitle, sortKey, stageContext, stageLabel, type BracketMatch } from "./report-checks.js";
import { prizePlan } from "./prizes.js";
import { buildSalaryBook, type SalaryMatchLine, type SalaryTeam } from "./salary-book.js";
import { deferTournament, respondTournament } from "./respond.js";
import { findTournamentRoster, objectIdLike } from "./store.js";
import { tournamentErrorMessage } from "./view.js";

const ACCENT = 0xc9a44c;
export const MAX_SUBSTITUTES = 5;

type BracketRead = {
  matches: Array<BracketMatch & { scoresCsv: string | null }>;
  live: boolean;
  /** Participants on Challonge; null when it did not answer. */
  participants: number | null;
  url: string | null;
  startedAt: Date | null;
  completedAt: Date | null;
};

/** Reads the bracket once, now. Falls back to the stored copy when Challonge cannot be reached. */
async function readBracket(tournament: Tournament): Promise<BracketRead> {
  try {
    const bracket = await fetchChallongeBracket(tournament.challongeId, decryptSecret(tournament.challongeKeyEnc));
    const letters = groupLetters(bracket.matches);
    const names = new Map(bracket.participants.map((participant) => [participant.id, participant.name]));
    return {
      live: true,
      participants: bracket.participants.length,
      url: bracket.fullUrl ?? null,
      startedAt: bracket.startedAt ?? null,
      completedAt: bracket.completedAt ?? null,
      matches: bracket.matches.map((match) => ({
        challongeMatchId: match.id,
        state: match.state,
        round: match.round,
        group: match.groupId == null ? null : (letters.get(match.groupId) ?? null),
        thirdPlace: match.thirdPlace,
        player1Name: names.get(match.player1Id ?? -1) ?? "",
        player2Name: names.get(match.player2Id ?? -1) ?? "",
        scoresCsv: match.scoresCsv,
      })),
    };
  } catch (error) {
    console.error(`Tournament salary could not read Challonge for ${tournament.id}; using stored matches`, error);
    const stored = await prisma.match.findMany({ where: { tournamentId: tournament.id } });
    return {
      live: false,
      participants: null,
      url: null,
      startedAt: null,
      completedAt: null,
      matches: stored.map((match) => ({ ...match, scoresCsv: null })),
    };
  }
}

async function loadNames(guild: Guild, ids: Iterable<string>): Promise<Map<string, string>> {
  const unique = [...new Set([...ids].filter((id) => /^\d{17,20}$/.test(id)))];
  const names = new Map<string, string>();
  for (let index = 0; index < unique.length; index += 100) {
    const members = await guild.members.fetch({ user: unique.slice(index, index + 100) }).catch(() => null);
    for (const member of members?.values() ?? []) {
      names.set(member.id, member.user.username);
    }
  }
  const missing = unique.filter((id) => !names.has(id));
  const users = await Promise.all(missing.map((id) => guild.client.users.fetch(id).catch(() => null)));
  for (const user of users) {
    if (user) {
      names.set(user.id, user.username);
    }
  }
  return names;
}

async function loadLogo(guild: Guild): Promise<Buffer | null> {
  const url = guild.iconURL({ extension: "png", size: 256 });
  if (!url) {
    return null;
  }
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(8_000) });
    return response.ok ? Buffer.from(await response.arrayBuffer()) : null;
  } catch {
    return null;
  }
}

function day(date: Date | null): string | null {
  if (!date) {
    return null;
  }
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${pad(date.getUTCDate())}.${pad(date.getUTCMonth() + 1)}.${date.getUTCFullYear()}`;
}

function stamp(date: Date): string {
  return `${date.toISOString().slice(0, 16).replace("T", " ")} UTC`;
}

function slug(name: string): string {
  return name.replace(/[^\w]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "tournament";
}

function playersPerTeam(format: string): number {
  const size = Number.parseInt(format, 10);
  return Number.isInteger(size) && size > 0 ? size : 1;
}

function teamLines(teams: SheetTeam[]): SalaryTeam[] {
  return teams.map((team) => {
    const players = [...team.players].sort((left, right) => left.slot - right.slot);
    return {
      name: team.teamName.trim() || players[0]?.discordTag.trim() || "—",
      players: players.map((player) => player.gameName.trim() || player.discordTag.trim()),
      gameIds: players.map((player) => player.gameId.trim()),
      discordIds: players.map((player) => player.discordId.trim()),
    };
  });
}

/**
 * One row per bracket match, in bracket order. Pay follows attendance, so staff comes only from the active
 * mark. The box starts ticked when the match has a recording, or is a default win.
 */
export function salaryMatchLines(input: {
  matches: Array<BracketMatch & { scoresCsv: string | null }>;
  marks: Attendance[];
  schedules: Schedule[];
  names: Map<string, string>;
}): SalaryMatchLine[] {
  const context = stageContext(input.matches);
  const markByMatch = new Map(input.marks.map((mark) => [mark.challongeMatchId, mark]));
  const scheduleByMatch = new Map(input.schedules.map((schedule) => [schedule.challongeMatchId, schedule]));
  const name = (id: string | null | undefined) => (id ? (input.names.get(id) ?? id) : "");

  return [...input.matches]
    .sort((left, right) =>
      compareKeys(sortKey(left, left.challongeMatchId), sortKey(right, right.challongeMatchId)),
    )
    .map((match) => {
      const mark = markByMatch.get(match.challongeMatchId);
      const schedule = scheduleByMatch.get(match.challongeMatchId);
      const declared = schedule?.results ?? null;
      const bracketScore = parseScoresCsv(match.scoresCsv);

      let score: string | null = null;
      if (mark) {
        score = `${mark.team1Score}-${mark.team2Score}`;
      } else if (declared) {
        score = `${declared.team1Score}-${declared.team2Score}`;
      } else if (bracketScore && match.state.toLowerCase() === "complete") {
        score = `${bracketScore.score1}-${bracketScore.score2}`;
      }

      const judgeId = mark?.judgeId ?? null;
      const recorderId = mark?.recorderId ?? null;
      const links = (mark?.links ?? declared?.links ?? []).map((link) => link.trim()).filter(Boolean);
      const defaultWin = isDefaultWin(mark?.remark);

      let remarks = "";
      if (defaultWin) {
        remarks = "Default win";
      } else if (mark?.remark?.trim()) {
        remarks = mark.remark.trim();
      } else if (!mark && declared) {
        remarks = "No attendance mark";
      }

      return {
        round: stageLabel(match, context),
        match: matchTitle(match, match.challongeMatchId),
        score,
        judge: name(judgeId),
        recorder: name(recorderId),
        updateSalary: recorderId ? defaultWin || hasRecordingLink(links) : null,
        remarks,
        scheduledBy: name(schedule?.createdBy),
        links,
      };
    });
}

export async function handleTournamentSalary(interaction: ChatInputCommandInteraction): Promise<void> {
  const guild = interaction.guild;
  if (!guild) {
    await respondTournament(interaction, tournamentErrorMessage("Guild only", "This command can only be used in a server."));
    return;
  }
  if (!(await requireOrganiser(interaction, "export the salary sheet"))) {
    return;
  }

  await deferTournament(interaction, true);
  const tournamentId = interaction.options.getString("tournament", true);
  const substitutes = interaction.options.getInteger("substitutes") ?? 0;
  const tournament = objectIdLike(tournamentId)
    ? await prisma.tournament.findFirst({ where: { id: tournamentId, guildId: guild.id } }).catch(() => null)
    : null;
  if (!tournament) {
    await respondTournament(
      interaction,
      tournamentErrorMessage("Unknown tournament", "Pick a tournament from the autocomplete list.", false),
    );
    return;
  }

  try {
    const [marks, schedules, roster, bracket] = await Promise.all([
      prisma.attendance.findMany({
        where: whereActive({ guildId: guild.id, tournamentId: tournament.id }),
        orderBy: { createdAt: "asc" },
      }),
      prisma.schedule.findMany({ where: { guildId: guild.id, tournamentId: tournament.id } }),
      findTournamentRoster(guild.id, tournament.id),
      readBracket(tournament),
    ]);

    const ids = new Set<string>();
    for (const mark of marks) {
      ids.add(mark.judgeId);
      ids.add(mark.recorderId);
    }
    for (const schedule of schedules) {
      if (schedule.createdBy) {
        ids.add(schedule.createdBy);
      }
    }
    const [names, logo] = await Promise.all([loadNames(guild, ids), loadLogo(guild)]);
    const matches = salaryMatchLines({ matches: bracket.matches, marks, schedules, names });

    // Staff: everyone with an active attendance mark, with the game ID from /staff info.
    const staffIds = new Map<string, string>();
    for (const mark of marks) {
      staffIds.set(names.get(mark.judgeId) ?? mark.judgeId, mark.judgeId);
      staffIds.set(names.get(mark.recorderId) ?? mark.recorderId, mark.recorderId);
    }
    const infos = await prisma.staffInfo.findMany({
      where: { guildId: guild.id, userId: { in: [...staffIds.values()] } },
      select: { userId: true, gameId: true },
    });
    const gameIdOf = new Map(infos.map((info) => [info.userId, info.gameId]));
    const staff = [...staffIds.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([name, userId]) => ({ name, gameId: gameIdOf.get(userId) ?? "" }));

    const mode = payModeForFormat(tournament.format);
    const generatedAt = new Date();
    const teams = teamLines(roster ?? []);
    const teamCount = bracket.participants ?? teams.length;
    const prizes = prizePlan(tournament.format, teamCount, guild.memberCount);
    const filename = `${slug(tournament.name)}-salary.xlsx`;
    const buffer = await buildSalaryBook({
      tournamentName: tournament.name,
      serverName: guild.name,
      format: tournament.format,
      payMode: mode,
      payModeLabel: payModeLabel(mode),
      rates: { ...PAY_RATES[mode] },
      startDate: day(bracket.startedAt),
      endDate: day(bracket.completedAt),
      bracketUrl: bracket.url,
      generatedLabel: stamp(generatedAt),
      logo,
      staff,
      matches,
      playersPerTeam: playersPerTeam(tournament.format),
      substitutes,
      prizes,
      teams,
    });

    const unpaid = matches.filter((line) => line.recorder && line.updateSalary === false).length;
    const staffed = matches.filter((line) => line.judge || line.recorder).length;
    const heading = `# ${emojis.gold} Salary sheet`;
    const summary = `**${escapeDiscord(tournament.name)}** · \`${tournament.format}\` · ${payModeLabel(mode)}`;
    const body = [
      `\`${matches.length}\` matches · \`${staffed}\` with staff · \`${staff.length}\` staff on the sheet`,
      unpaid > 0
        ? `${emojis.alert} \`${unpaid}\` ${unpaid === 1 ? "match has" : "matches have"} no recording: **Update Salary** is unticked and the row is orange.`
        : `${emojis.success} Every staffed match has a recording.`,
      prizes
        ? `Prizes for **${teamCount}** teams are set under **Prizepool**.${prizes.columns.item ? " Item / Ship is left for you." : ""}`
        : `**${teamCount}** teams is under the prize table (16+): **Prizepool** is left empty.`,
      `*Organizers, helpers, and winner players are left empty to fill in.${substitutes > 0 ? ` Winners have room for \`${substitutes}\` ${substitutes === 1 ? "substitute" : "substitutes"}.` : ""}*`,
    ].join("\n");
    const footer = `-# Requested by ${formatUser(interaction.user.id)} · ${
      bracket.live ? "bracket read from Challonge" : "Challonge did not answer, bracket from the last ticket sync"
    }`;

    const icon = guild.iconURL({ extension: "png", size: 256 });
    const container = new ContainerBuilder().setAccentColor(ACCENT);
    if (icon) {
      container.addSectionComponents(headingWithThumbnail(heading, icon, summary));
    } else {
      container.addTextDisplayComponents(textBlock(heading), textBlock(summary));
    }
    container
      .addSeparatorComponents(divider())
      .addTextDisplayComponents(textBlock(body))
      .addSeparatorComponents(divider())
      .addFileComponents(attachedFile(filename))
      .addTextDisplayComponents(textBlock(footer));

    await interaction.editReply({
      components: [container],
      files: [new AttachmentBuilder(buffer, { name: filename })],
      flags: v2Flags,
      allowedMentions: { parse: [] },
    });
  } catch (error) {
    console.error(`Tournament salary failed for ${tournament.id}`, error);
    await respondTournament(
      interaction,
      tournamentErrorMessage("Salary sheet failed", "The workbook could not be built. Try again in a moment.", false),
    );
  }
}
