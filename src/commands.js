const { ChannelType, SlashCommandBuilder } = require("discord.js");

const commands = [
  new SlashCommandBuilder()
    .setName("help")
    .setDescription("Help maango; request configured help channel mein jayegi.")
    .addStringOption(option => option
      .setName("message")
      .setDescription("Kis cheez mein help chahiye?")
      .setRequired(false)),
  new SlashCommandBuilder()
    .setName("play")
    .setDescription("Song name, YouTube URL, ya Spotify track URL play karo.")
    .addStringOption(option => option
      .setName("song")
      .setDescription("Song ka naam ya link")
      .setRequired(true)),
  new SlashCommandBuilder()
    .setName("tts")
    .setDescription("Haryanvi TTS™ voice se text voice channel mein bulwao.")
    .addStringOption(option => option
      .setName("text")
      .setDescription("Jo bolwana hai (500 characters tak)")
      .setMaxLength(500)
      .setRequired(true))
    .addStringOption(option => option
      .setName("mood")
      .setDescription("Bolne ka emotion; auto mein text ke hisaab se")
      .setRequired(false)
      .addChoices(
        { name: "Auto", value: "auto" },
        { name: "Excited", value: "excited" },
        { name: "Sad", value: "sad" },
        { name: "Angry", value: "angry" },
        { name: "Whisper", value: "whisper" }
      )),
  new SlashCommandBuilder().setName("skip").setDescription("Current song skip karo."),
  new SlashCommandBuilder().setName("stop").setDescription("Music rok kar queue clear karo."),
  new SlashCommandBuilder().setName("queue").setDescription("Music queue dekho."),
  new SlashCommandBuilder().setName("leave").setDescription("Bot ko voice channel se hatao."),
  new SlashCommandBuilder()
    .setName("join")
    .setDescription("Bot ko tumhare current voice channel mein join karao."),
  new SlashCommandBuilder()
    .setName("nickname")
    .setDescription("Apna nickname change karo; mod kisi aur ka bhi change kar sakta hai.")
    .addStringOption(option => option
      .setName("name")
      .setDescription("Naya nickname (32 characters tak)")
      .setMaxLength(32)
      .setRequired(true))
    .addUserOption(option => option
      .setName("member")
      .setDescription("Mod-only: jiska nickname change karna hai")
      .setRequired(false)),
  new SlashCommandBuilder()
    .setName("pull")
    .setDescription("Voice mein ho to member ko apne voice channel mein lao (mod only).")
    .addUserOption(option => option
      .setName("member")
      .setDescription("Jise move karna hai")
      .setRequired(true)),
  new SlashCommandBuilder()
    .setName("announce")
    .setDescription("Channel mein announcement bhejo (mod only).")
    .addChannelOption(option => option
      .setName("channel")
      .setDescription("Announcement channel")
      .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
      .setRequired(true))
    .addStringOption(option => option
      .setName("message")
      .setDescription("Announcement ka text")
      .setMaxLength(2000)
      .setRequired(true)),
  new SlashCommandBuilder()
    .setName("role")
    .setDescription("Member ko role do ya role hatao (mod only).")
    .addStringOption(option => option
      .setName("action")
      .setDescription("Role dena ya hatana")
      .setRequired(true)
      .addChoices(
        { name: "add", value: "add" },
        { name: "remove", value: "remove" }
      ))
    .addUserOption(option => option
      .setName("member")
      .setDescription("Member")
      .setRequired(true))
    .addRoleOption(option => option
      .setName("role")
      .setDescription("Role")
      .setRequired(true)),
  new SlashCommandBuilder()
    .setName("kick")
    .setDescription("Member ko server se kick karo (mod only).")
    .addUserOption(option => option
      .setName("member")
      .setDescription("Member")
      .setRequired(true))
    .addStringOption(option => option
      .setName("reason")
      .setDescription("Reason")
      .setMaxLength(400)
      .setRequired(false)),
  new SlashCommandBuilder()
    .setName("ban")
    .setDescription("User ko ban karo; server mein hona zaroori nahi (mod only).")
    .addUserOption(option => option
      .setName("user")
      .setDescription("User")
      .setRequired(true))
    .addStringOption(option => option
      .setName("reason")
      .setDescription("Reason")
      .setMaxLength(400)
      .setRequired(false)),
  new SlashCommandBuilder()
    .setName("timeout")
    .setDescription("Member ko timeout karo (mod only).")
    .addUserOption(option => option
      .setName("member")
      .setDescription("Member")
      .setRequired(true))
    .addIntegerOption(option => option
      .setName("minutes")
      .setDescription("Timeout minutes (1-40320)")
      .setMinValue(1)
      .setMaxValue(40320)
      .setRequired(true))
    .addStringOption(option => option
      .setName("reason")
      .setDescription("Reason")
      .setMaxLength(400)
      .setRequired(false)),
  new SlashCommandBuilder()
    .setName("jail")
    .setDescription("Jail role do aur member ko timeout karo (mod only).")
    .addUserOption(option => option
      .setName("member")
      .setDescription("Member")
      .setRequired(true))
    .addIntegerOption(option => option
      .setName("minutes")
      .setDescription("Timeout minutes (1-40320)")
      .setMinValue(1)
      .setMaxValue(40320)
      .setRequired(true))
    .addStringOption(option => option
      .setName("reason")
      .setDescription("Reason")
      .setMaxLength(400)
      .setRequired(false)),
  new SlashCommandBuilder()
    .setName("unjail")
    .setDescription("Timeout aur configured jail role hatao (mod only).")
    .addUserOption(option => option
      .setName("member")
      .setDescription("Member")
      .setRequired(true))
];

module.exports = commands.map(command => command.toJSON());
