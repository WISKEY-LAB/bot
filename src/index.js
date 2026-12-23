const {
  ActionRowBuilder,
  ActivityType,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  Client,
  Events,
  GatewayIntentBits,
  PermissionFlagsBits,
  REST,
  Routes
} = require("discord.js");
const config = require("./config");
const commands = require("./commands");
const { handleMusicCommand, handleVoiceChatTts, registerMusicEvents } = require("./music");
const { canActOnMember, isModerator } = require("./permissions");

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent
  ]
});

const recentMessages = new Map();
const spamCooldowns = new Set();
const handledRequests = new Set();
const musicCommands = new Set(["play", "tts", "skip", "stop", "queue", "leave", "join"]);

async function requireModerator(interaction) {
  if (isModerator(interaction.member)) return true;
  await interaction.reply({
    content: "Yeh command sirf mod role ya Manage Server permission wale use kar sakte hain.",
    ephemeral: true
  });
  return false;
}

async function fetchMemberIfPresent(guild, userId) {
  try {
    return await guild.members.fetch(userId);
  } catch (error) {
    if (error.code === 10007) return null;
    throw error;
  }
}

function getReason(interaction) {
  return interaction.options.getString("reason") || `Action by ${interaction.user.tag}`;
}

async function getActionableMember(interaction, optionName = "member") {
  const targetUser = interaction.options.getUser(optionName, true);
  const target = await fetchMemberIfPresent(interaction.guild, targetUser.id);
  if (!target) {
    await interaction.reply({ content: "Woh member is server mein nahi hai.", ephemeral: true });
    return null;
  }
  if (!canActOnMember(interaction.member, target, interaction.guild.members.me)) {
    await interaction.reply({
      content: "Target ki role position tumhari ya bot ki role se upar/equal hai, ya target protected hai.",
      ephemeral: true
    });
    return null;
  }
  return target;
}

async function handleHelpRequest(interaction) {
  if (!config.helpChannelId) {
    return interaction.reply({
      content: "Help channel set nahi hai. Admin .env mein HELP_CHANNEL_ID set karke bot restart kare.",
      ephemeral: true
    });
  }

  const helpChannel = await interaction.guild.channels.fetch(config.helpChannelId);
  if (!helpChannel || helpChannel.type !== ChannelType.GuildText) {
    return interaction.reply({
      content: "Configured help channel nahi mila. Admin HELP_CHANNEL_ID check kare.",
      ephemeral: true
    });
  }

  const details = interaction.options.getString("message") || "Help chahiye.";
  const voice = interaction.member.voice.channel;
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`help_accept:${interaction.user.id}`)
      .setLabel("Accept & join VC")
      .setStyle(ButtonStyle.Success)
  );
  await helpChannel.send({
    content: [
      `🆘 **Help request** from <@${interaction.user.id}>`,
      `**Request:** ${details}`,
      voice ? `**Voice:** <#${voice.id}>` : "**Voice:** user abhi voice channel mein nahi hai."
    ].join("\n"),
    components: [row]
  });
  return interaction.reply({ content: "Help request help channel mein bhej di.", ephemeral: true });
}

async function handleHelpAccept(interaction) {
  if (!await requireModerator(interaction)) return;
  if (!interaction.inGuild()) {
    return interaction.reply({ content: "Yeh button server mein use karo.", ephemeral: true });
  }

  const requesterId = interaction.customId.split(":")[1];
  const requester = await fetchMemberIfPresent(interaction.guild, requesterId);
  if (!requester?.voice.channel) {
    return interaction.reply({
      content: "Requester abhi voice channel mein nahi hai ya server chhod chuka hai.",
      ephemeral: true
    });
  }

  const actor = interaction.member;
  if (actor.id === requester.id) {
    return interaction.reply({ content: "Apni request khud accept nahi kar sakte.", ephemeral: true });
  }
  if (handledRequests.has(interaction.message.id)) {
    return interaction.reply({ content: "Yeh request pehle hi accept ho chuki hai.", ephemeral: true });
  }
  if (!interaction.guild.members.me.permissions.has(PermissionFlagsBits.MoveMembers)) {
    return interaction.reply({
      content: "Bot ko Move Members permission deni hogi.",
      ephemeral: true
    });
  }

  handledRequests.add(interaction.message.id);
  try {
    await actor.voice.setChannel(requester.voice.channel, "Accepted a help request");
    await interaction.update({
      content: `${interaction.message.content}\n✅ Accepted by <@${actor.id}>`,
      components: interaction.message.components.map(row => {
        const disabled = new ActionRowBuilder().addComponents(
          ButtonBuilder.from(row.components[0]).setDisabled(true)
        );
        return disabled;
      })
    });
  } catch (error) {
    handledRequests.delete(interaction.message.id);
    throw error;
  }
}

async function handleNickname(interaction) {
  await interaction.deferReply({ ephemeral: true });
  const name = interaction.options.getString("name", true).trim();
  const requestedUser = interaction.options.getUser("member");
  const requestedMember = requestedUser
    ? await fetchMemberIfPresent(interaction.guild, requestedUser.id)
    : null;
  const target = requestedMember || interaction.member;

  if (!name) {
    return interaction.editReply("Nickname khaali nahi ho sakta.");
  }
  if (target.id !== interaction.member.id && !isModerator(interaction.member)) {
    return interaction.editReply("Dusre member ka nickname sirf mod change kar sakta hai.");
  }

  const requiredNicknamePermission = target.id === interaction.member.id
    ? PermissionFlagsBits.ChangeNickname
    : PermissionFlagsBits.ManageNicknames;
  if (!interaction.guild.members.me.permissions.has(requiredNicknamePermission)
    && !interaction.guild.members.me.permissions.has(PermissionFlagsBits.ManageNicknames)) {
    return interaction.editReply("Bot ko Manage Nicknames permission chahiye.");
  }
  if (!canActOnMember(interaction.member, target, interaction.guild.members.me)
    && target.id !== interaction.member.id) {
    return interaction.editReply("Us member ka nickname tumhari ya bot ki role position ki wajah se change nahi kar sakte.");
  }

  await target.setNickname(name, `Nickname changed by ${interaction.user.tag}`);
  return interaction.editReply(
    target.id === interaction.member.id
      ? `Tumhara nickname **${name}** kar diya.`
      : `${target} ka nickname **${name}** kar diya.`
  );
}

async function handleModeration(interaction) {
  if (!await requireModerator(interaction)) return;
  const command = interaction.commandName;

  if (command === "announce") {
    const channel = interaction.options.getChannel("channel", true);
    const message = interaction.options.getString("message", true);
    if (!channel.isTextBased() || !channel.send) {
      return interaction.reply({ content: "Text channel select karo.", ephemeral: true });
    }
    await channel.send({
      content: message,
      allowedMentions: { parse: [] }
    });
    return interaction.reply({ content: `Announcement ${channel} mein bhej di.`, ephemeral: true });
  }

  if (command === "role") {
    if (!interaction.guild.members.me.permissions.has(PermissionFlagsBits.ManageRoles)) {
      return interaction.reply({ content: "Bot ko Manage Roles permission deni hogi.", ephemeral: true });
    }
    const member = await getActionableMember(interaction);
    if (!member) return;

    const role = interaction.options.getRole("role", true);
    const actorHighest = interaction.member.roles.highest;
    const botHighest = interaction.guild.members.me.roles.highest;
    if (role.managed
      || role.position >= botHighest.position
      || (interaction.user.id !== interaction.guild.ownerId && role.position >= actorHighest.position)) {
      return interaction.reply({
        content: "Bot/mod apni role hierarchy se barabar ya upar wala role manage nahi kar sakta.",
        ephemeral: true
      });
    }

    const action = interaction.options.getString("action", true);
    if (action === "add") await member.roles.add(role, `Role assigned by ${interaction.user.tag}`);
    else await member.roles.remove(role, `Role removed by ${interaction.user.tag}`);
    return interaction.reply(`**${role.name}** role ${action === "add" ? "di" : "hata di"}: ${member}.`);
  }

  if (command === "pull") {
    await interaction.deferReply();
    if (!interaction.member.voice.channel) {
      return interaction.editReply("Pehle apne mod voice channel mein jao.");
    }
    if (!interaction.guild.members.me.permissions.has(PermissionFlagsBits.MoveMembers)) {
      return interaction.editReply("Bot ko Move Members permission deni hogi.");
    }
    const targetUser = interaction.options.getUser("member", true);
    const member = await fetchMemberIfPresent(interaction.guild, targetUser.id);
    if (!member) return interaction.editReply("Woh member is server mein nahi hai.");
    if (!canActOnMember(interaction.member, member, interaction.guild.members.me)) {
      return interaction.editReply("Target ki role position tumhari ya bot ki role se upar/equal hai.");
    }
    await member.voice.setChannel(interaction.member.voice.channel, `Moved by ${interaction.user.tag}`);
    return interaction.editReply(`${member} ko tumhare voice channel mein move kar diya.`);
  }

  if (command === "ban") {
    if (!interaction.guild.members.me.permissions.has(PermissionFlagsBits.BanMembers)) {
      return interaction.reply({ content: "Bot ko Ban Members permission deni hogi.", ephemeral: true });
    }
    const user = interaction.options.getUser("user", true);
    const target = await fetchMemberIfPresent(interaction.guild, user.id);
    if (target && !canActOnMember(interaction.member, target, interaction.guild.members.me)) {
      return interaction.reply({ content: "Is member ki role position upar hai ya target protected hai.", ephemeral: true });
    }
    await interaction.guild.members.ban(user, { reason: getReason(interaction) });
    return interaction.reply(`**${user.tag}** ko ban kar diya.`);
  }

  if (command === "kick" || command === "timeout" || command === "jail" || command === "unjail") {
    const requiredPermission = command === "kick"
      ? PermissionFlagsBits.KickMembers
      : command === "timeout" || command === "jail" || command === "unjail"
        ? PermissionFlagsBits.ModerateMembers
        : null;
    if (requiredPermission && !interaction.guild.members.me.permissions.has(requiredPermission)) {
      return interaction.reply({
        content: `Bot ko ${command === "kick" ? "Kick Members" : "Moderate Members"} permission deni hogi.`,
        ephemeral: true
      });
    }

    const member = await getActionableMember(interaction);
    if (!member) return;
    if (command === "kick") {
      await member.kick(getReason(interaction));
      return interaction.reply(`${member.user.tag} ko kick kar diya.`);
    }
    if (command === "unjail") {
      await member.timeout(null, `Unjailed by ${interaction.user.tag}`);
      if (config.jailRoleId && member.roles.cache.has(config.jailRoleId)) {
        const role = interaction.guild.roles.cache.get(config.jailRoleId);
        if (!role
          || role.position >= interaction.guild.members.me.roles.highest.position
          || (interaction.user.id !== interaction.guild.ownerId
            && role.position >= interaction.member.roles.highest.position)) {
          return interaction.reply({
            content: "Timeout hat gaya, lekin jail role hierarchy ki wajah se nahi hat saka.",
            ephemeral: true
          });
        }
        await member.roles.remove(role, `Unjailed by ${interaction.user.tag}`);
      }
      return interaction.reply(`${member.user.tag} ka timeout/jail role hata diya.`);
    }

    const minutes = interaction.options.getInteger("minutes", true);
    const reason = getReason(interaction);
    if (command === "jail") {
      if (!config.jailRoleId) {
        return interaction.reply({
          content: "Jail role set nahi hai. .env mein JAIL_ROLE_ID set karo.",
          ephemeral: true
        });
      }
      if (!interaction.guild.members.me.permissions.has(PermissionFlagsBits.ManageRoles)) {
        return interaction.reply({ content: "Bot ko Manage Roles permission deni hogi.", ephemeral: true });
      }
      const jailRole = interaction.guild.roles.cache.get(config.jailRoleId);
      if (!jailRole || jailRole.managed
        || jailRole.position >= interaction.guild.members.me.roles.highest.position
        || (interaction.user.id !== interaction.guild.ownerId
          && jailRole.position >= interaction.member.roles.highest.position)) {
        return interaction.reply({
          content: "Configured jail role missing hai ya role hierarchy se upar hai.",
          ephemeral: true
        });
      }
      await member.roles.add(jailRole, reason);
    }
    await member.timeout(minutes * 60_000, reason);
    return interaction.reply(
      `${member.user.tag} ko ${minutes} minute${minutes === 1 ? "" : "s"} ke liye ${command === "jail" ? "jail/timeout" : "timeout"} kiya.`
    );
  }
}

client.on(Events.InteractionCreate, async interaction => {
  try {
    if (interaction.isButton() && interaction.customId.startsWith("help_accept:")) {
      await handleHelpAccept(interaction);
      return;
    }
    if (!interaction.isChatInputCommand()) return;

    if (interaction.commandName === "help") return await handleHelpRequest(interaction);
    if (interaction.commandName === "nickname") return await handleNickname(interaction);
    if (musicCommands.has(interaction.commandName)) return await handleMusicCommand(interaction);
    await handleModeration(interaction);
  } catch (error) {
    console.error(`Interaction failed (${interaction.commandName || interaction.customId}):`, error);
    const response = {
      content: "Action complete nahi hui. Bot permissions, role hierarchy, aur logs check karo.",
      ephemeral: true
    };
    if (interaction.deferred) {
      await interaction.editReply(response).catch(replyError => {
        console.error("Could not edit interaction error response:", replyError);
      });
    } else if (interaction.replied) {
      await interaction.followUp(response).catch(replyError => {
        console.error("Could not send interaction error response:", replyError);
      });
    } else {
      await interaction.reply(response).catch(replyError => {
        console.error("Could not send interaction error response:", replyError);
      });
    }
  }
});

client.on(Events.MessageCreate, async message => {
  if (!message.guild || message.author.bot) return;

  const memberVoiceChannel = message.member?.voice.channel;
  if (memberVoiceChannel?.id === message.channelId) {
    void handleVoiceChatTts(message);
  }
  if (isModerator(message.member)) return;

  const key = `${message.guild.id}:${message.author.id}`;
  const now = Date.now();
  const timestamps = (recentMessages.get(key) || [])
    .filter(timestamp => now - timestamp < config.spamWindowMs);
  timestamps.push(now);
  recentMessages.set(key, timestamps);

  if (timestamps.length < config.spamLimit || spamCooldowns.has(key)) return;
  spamCooldowns.add(key);
  recentMessages.delete(key);
  try {
    await message.member.timeout(
      config.spamTimeoutSeconds * 1000,
      `Automatic anti-spam: ${config.spamLimit} messages in ${config.spamWindowMs}ms`
    );
    await message.channel.send(`${message.author}, spam ki wajah se short timeout diya gaya.`)
      .catch(error => console.error("Could not send anti-spam notice:", error));
  } catch (error) {
    console.error(`Anti-spam action failed for ${message.author.tag}:`, error);
  } finally {
    setTimeout(() => spamCooldowns.delete(key), 10 * 60 * 1000).unref();
  }
});

client.once(Events.ClientReady, async readyClient => {
  console.log(`Logged in as ${readyClient.user.tag}`);
  readyClient.user.setActivity("✨ Powered by Haryanvi Support™", { type: ActivityType.Watching });
  const rest = new REST({ version: "10" }).setToken(config.token);
  const route = config.guildId
    ? Routes.applicationGuildCommands(config.clientId, config.guildId)
    : Routes.applicationCommands(config.clientId);
  try {
    await rest.put(route, { body: commands });
    console.log(`Registered ${commands.length} slash commands.`);
  } catch (error) {
    console.error("Could not register slash commands:", error);
    process.exitCode = 1;
  }
});

registerMusicEvents(client);
client.login(config.token).catch(error => {
  console.error("Discord login failed:", error);
  process.exitCode = 1;
});
