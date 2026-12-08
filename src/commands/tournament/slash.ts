import {
  ChannelType,
  SlashCommandBuilder,
  type SlashCommandSubcommandBuilder,
} from "discord.js";

const textChannels = [ChannelType.GuildText, ChannelType.GuildAnnouncement] as const;
const categories = [ChannelType.GuildCategory] as const;

function addRole(subcommand: SlashCommandSubcommandBuilder, name: string, description: string, required: boolean) {
  return subcommand.addRoleOption((option) =>
    option.setName(name).setDescription(description).setRequired(required),
  );
}

function addTextChannel(
  subcommand: SlashCommandSubcommandBuilder,
  name: string,
  description: string,
  required: boolean,
) {
  return subcommand.addChannelOption((option) =>
    option.setName(name).setDescription(description).addChannelTypes(...textChannels).setRequired(required),
  );
}

function addCategory(
  subcommand: SlashCommandSubcommandBuilder,
  name: string,
  description: string,
  required: boolean,
) {
  return subcommand.addChannelOption((option) =>
    option.setName(name).setDescription(description).addChannelTypes(...categories).setRequired(required),
  );
}

function addSharedWorldOptions(subcommand: SlashCommandSubcommandBuilder, required: boolean) {
  addRole(subcommand, "admin_role", "Organizer role for this tournament", required);
  addRole(subcommand, "helper_role", "Helper role for this tournament", required);
  addTextChannel(subcommand, "attendance_channel", "Channel for attendance embeds", required);
  addTextChannel(subcommand, "transcript_channel", "Channel for HTML transcripts", required);
  addTextChannel(subcommand, "rules_channel", "Channel with the ruleset", required);
  addTextChannel(subcommand, "deadline_channel", "Channel for deadlines and info", required);
  addTextChannel(subcommand, "result_channel", "Channel for /schedule results add", required);
  addCategory(subcommand, "closed_ticket_category", "Category for closed tickets", required);
  addCategory(subcommand, "ticket_open_category_1", "First open-ticket category", required);
  addCategory(subcommand, "ticket_open_category_2", "Overflow open-ticket category", required);
  addCategory(subcommand, "close_ticket_category_2", "Overflow category for closed tickets", false);
  addCategory(subcommand, "ticket_open_category_3", "Third open-ticket category", false);
  addCategory(subcommand, "ticket_open_category_4", "Fourth open-ticket category", false);
  addTextChannel(subcommand, "events_links", "Channel for YouTube recording posts", false);
  return subcommand;
}

function addCreateOptions(subcommand: SlashCommandSubcommandBuilder) {
  subcommand
    .addStringOption((option) =>
      option.setName("name").setDescription("Visible tournament name").setRequired(true).setMaxLength(100),
    )
    .addStringOption((option) =>
      option.setName("id").setDescription("Challonge tournament URL or ID").setRequired(true).setMaxLength(200),
    )
    .addStringOption((option) =>
      option.setName("key").setDescription("Challonge API key (stored encrypted)").setRequired(true),
    )
    .addStringOption((option) =>
      option.setName("sheet_link").setDescription("Google Sheet of participants").setRequired(true),
    );
  return addSharedWorldOptions(subcommand, true);
}

function addEditOptions(subcommand: SlashCommandSubcommandBuilder) {
  subcommand
    .addStringOption((option) =>
      option.setName("id").setDescription("Tournament to edit").setRequired(true).setAutocomplete(true),
    )
    .addStringOption((option) =>
      option.setName("name").setDescription("Visible tournament name").setRequired(false).setMaxLength(100),
    )
    .addStringOption((option) =>
      option.setName("key").setDescription("Challonge API key (stored encrypted)").setRequired(false),
    )
    .addStringOption((option) =>
      option.setName("sheet_link").setDescription("Google Sheet of participants").setRequired(false),
    );
  return addSharedWorldOptions(subcommand, false);
}

export const tournamentSlash = new SlashCommandBuilder()
  .setName("tournament")
  .setDescription("Register and manage tournaments")
  .setDMPermission(false)
  .addSubcommand((subcommand) =>
    addCreateOptions(subcommand.setName("add").setDescription("Register a tournament")),
  )
  .addSubcommand((subcommand) =>
    addEditOptions(subcommand.setName("edit").setDescription("Change a tournament's setup")),
  )
  .addSubcommand((subcommand) =>
    subcommand
      .setName("refresh")
      .setDescription("Re-read the tournament's sheet into the bot")
      .addStringOption((option) =>
        option.setName("id").setDescription("Tournament to refresh").setRequired(true).setAutocomplete(true),
      ),
  )
  .addSubcommand((subcommand) =>
    subcommand
      .setName("delete")
      .setDescription("Remove a tournament from the bot")
      .addStringOption((option) =>
        option.setName("id").setDescription("Tournament to delete").setRequired(true).setAutocomplete(true),
      ),
  )
  .addSubcommand((subcommand) =>
    subcommand
      .setName("info")
      .setDescription("Show a tournament's setup")
      .addStringOption((option) =>
        option.setName("id").setDescription("Tournament to show").setRequired(true).setAutocomplete(true),
      ),
  )
  .addSubcommand((subcommand) =>
    subcommand.setName("list").setDescription("List this server's tournaments"),
  )
  .addSubcommand((subcommand) =>
    subcommand
      .setName("role")
      .setDescription("Give a role to tournament players")
      .addStringOption((option) =>
        option.setName("tournament").setDescription("Tournament whose players to role").setRequired(true).setAutocomplete(true),
      )
      .addRoleOption((option) =>
        option.setName("role").setDescription("Role to give").setRequired(true),
      )
      .addStringOption((option) =>
        option
          .setName("id_header")
          .setDescription("Discord ID column to role. Leave empty to role every player")
          .setRequired(false)
          .setAutocomplete(true),
      ),
  )
  .addSubcommand((subcommand) => {
    subcommand
      .setName("validate")
      .setDescription("Open tickets for unverified teams")
      .addStringOption((option) =>
        option
          .setName("tournament")
          .setDescription("Tournament to validate")
          .setRequired(true)
          .setAutocomplete(true),
      );
    addCategory(subcommand, "category", "Category where validation tickets are created", true);
    addTextChannel(subcommand, "transcript_channel", "Channel where transcripts of these tickets are sent", true);
    addCategory(subcommand, "secondary_category", "Overflow category when the first one is full", false);
    return subcommand;
  })
  .addSubcommand((subcommand) =>
    subcommand
      .setName("report")
      .setDescription("Export the tournament workbook")
      .addStringOption((option) =>
        option
          .setName("tournament")
          .setDescription("Tournament to export")
          .setRequired(true)
          .setAutocomplete(true),
      ),
  )
  .addSubcommand((subcommand) =>
    subcommand
      .setName("salary")
      .setDescription("Export the staff salary sheet")
      .addStringOption((option) =>
        option
          .setName("tournament")
          .setDescription("Tournament to pay")
          .setRequired(true)
          .setAutocomplete(true),
      )
      .addIntegerOption((option) =>
        option
          .setName("substitutes")
          .setDescription("Substitute rows per winning team (0 if empty)")
          .setRequired(false)
          .setMinValue(0)
          .setMaxValue(5),
      )
      .addUserOption((option) =>
        option.setName("first").setDescription("A member of the 1st place team, to fill its players").setRequired(false),
      )
      .addUserOption((option) =>
        option.setName("second").setDescription("A member of the 2nd place team, to fill its players").setRequired(false),
      )
      .addUserOption((option) =>
        option.setName("third").setDescription("A member of the 3rd place team, to fill its players").setRequired(false),
      )
      .addUserOption((option) => option.setName("organizer_1").setDescription("Head Organizer").setRequired(false))
      .addUserOption((option) => option.setName("organizer_2").setDescription("Organizer 2").setRequired(false))
      .addUserOption((option) => option.setName("helper_1").setDescription("Helper 1").setRequired(false))
      .addUserOption((option) => option.setName("helper_2").setDescription("Helper 2").setRequired(false))
      .addUserOption((option) => option.setName("helper_3").setDescription("Helper 3").setRequired(false)),
  );
