const {
  createAudioPlayer,
  createAudioResource,
  joinVoiceChannel,
  NoSubscriberBehavior,
  StreamType,
  VoiceConnectionStatus,
  entersState
} = require("@discordjs/voice");
const { Readable } = require("node:stream");
const { Ytdl, Quality } = require("@distube/ytdl-core");
const { EmbedBuilder, PermissionFlagsBits } = require("discord.js");
const config = require("./config");

const queues = new Map();
const ttsGenerationQueues = new Map();
const youtube = new Ytdl({
  cookie: config.youtubeCookie || undefined
});
let spotifyAccessToken = null;
let spotifyTokenExpiresAt = 0;

function getQueue(guildId) {
  let queue = queues.get(guildId);
  if (!queue) {
    queue = {
      connection: null,
      player: createAudioPlayer({
        behaviors: { noSubscriber: NoSubscriberBehavior.Pause }
      }),
      songs: [],
      textChannel: null,
      starting: false
    };
    queue.player.on("error", error => {
      console.error("Music player error:", error);
      queue.textChannel?.send("Song play nahi ho paya. Dusra link ya song try karo.")
        .catch(sendError => console.error("Could not report music error:", sendError));
    });
    queue.player.on("stateChange", (oldState, newState) => {
      if (oldState.status !== "idle" && newState.status === "idle") {
        queue.songs.shift();
        void playNext(queue);
      }
    });
    queues.set(guildId, queue);
  }
  return queue;
}

async function getSpotifyTrack(url) {
  if (!config.spotifyClientId || !config.spotifyClientSecret) {
    throw new Error("Spotify links ke liye .env mein Spotify client ID aur secret set karo.");
  }

  const match = url.match(/spotify\.com\/(?:intl-[^/]+\/)?track\/([A-Za-z0-9]+)/i);
  if (!match) throw new Error("Abhi sirf Spotify track links supported hain.");

  if (!spotifyAccessToken || Date.now() >= spotifyTokenExpiresAt) {
    const credentials = Buffer.from(
      `${config.spotifyClientId}:${config.spotifyClientSecret}`
    ).toString("base64");
    const tokenResponse = await fetch("https://accounts.spotify.com/api/token", {
      method: "POST",
      headers: {
        Authorization: `Basic ${credentials}`,
        "Content-Type": "application/x-www-form-urlencoded"
      },
      body: "grant_type=client_credentials"
    });
    if (!tokenResponse.ok) {
      throw new Error(`Spotify token request failed (${tokenResponse.status}).`);
    }

    const tokenData = await tokenResponse.json();
    spotifyAccessToken = tokenData.access_token;
    spotifyTokenExpiresAt = Date.now() + (tokenData.expires_in - 60) * 1000;
  }

  const trackResponse = await fetch(
    `https://api.spotify.com/v1/tracks/${match[1]}`,
    { headers: { Authorization: `Bearer ${spotifyAccessToken}` } }
  );
  if (!trackResponse.ok) {
    throw new Error(`Spotify track lookup failed (${trackResponse.status}).`);
  }

  const track = await trackResponse.json();
  return `${track.name} ${track.artists.map(artist => artist.name).join(" ")}`;
}

async function resolveSong(query) {
  if (/youtube\.com|youtu\.be/i.test(query)) {
    const info = await youtube.getInfo(query);
    return {
      title: info.videoDetails.title,
      url: `https://www.youtube.com/watch?v=${info.videoDetails.id}`
    };
  }

  const searchQuery = /spotify\.com/i.test(query)
    ? await getSpotifyTrack(query)
    : query;
  const results = await youtube.search(searchQuery, { limit: 1 });
  if (!results.length) throw new Error("Is naam/link se song nahi mila.");
  return { title: results[0].title, url: results[0].url };
}

async function synthesizeSpeech(text, mood) {
  const moodTags = {
    excited: "[excited] ",
    sad: "[sad] ",
    angry: "[angry] ",
    whisper: "[whispers] "
  };
  const response = await fetch(
    `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(config.elevenLabsVoiceId)}?output_format=mp3_44100_128`,
    {
      method: "POST",
      headers: {
        "xi-api-key": config.elevenLabsApiKey,
        "Content-Type": "application/json",
        Accept: "audio/mpeg"
      },
      body: JSON.stringify({
        text: `${moodTags[mood] || ""}${text}`,
        model_id: "eleven_v3",
        voice_settings: {
          stability: 0.35,
          similarity_boost: 0.75,
          style: 0.4,
          use_speaker_boost: true
        }
      }),
      signal: AbortSignal.timeout(45_000)
    }
  );
  if (!response.ok) {
    const details = (await response.text()).slice(0, 240);
    if (response.status === 402 && details.includes("paid_plan_required")) {
      throw new Error(
        "Current voice plan is voice ko API se use nahi kar sakta. Eligible voice ID set karo ya plan upgrade karo."
      );
    }
    throw new Error(`Voice service API ${response.status}: ${details}`);
  }

  const audio = Buffer.from(await response.arrayBuffer());
  if (!audio.length) throw new Error("Voice service ne audio return nahi ki.");
  return audio;
}

async function enqueueTts({ guild, member, voiceChannel, queue, textChannel, text, mood }) {
  if (!config.elevenLabsApiKey || !config.elevenLabsVoiceId) {
    throw new Error("ELEVENLABS_API_KEY aur ELEVENLABS_VOICE_ID .env mein set karo.");
  }
  if (!voiceChannel) throw new Error("Pehle voice channel join karo.");
  if (!text || text.length > 500) throw new Error("Text 1 se 500 characters ke beech hona chahiye.");

  const botPermissions = voiceChannel.permissionsFor(guild.members.me);
  if (!botPermissions?.has(PermissionFlagsBits.ViewChannel)
    || !botPermissions.has(PermissionFlagsBits.Connect)
    || !botPermissions.has(PermissionFlagsBits.Speak)) {
    throw new Error("Bot ko VC mein View Channel, Connect aur Speak permissions chahiye.");
  }
  if (queue.connection
    && queue.connection.state.status !== VoiceConnectionStatus.Destroyed
    && queue.connection.joinConfig.channelId !== voiceChannel.id) {
    throw new Error("Bot doosre voice channel mein active hai.");
  }

  const previousGeneration = ttsGenerationQueues.get(guild.id) || Promise.resolve();
  const generation = previousGeneration.catch(() => {}).then(async () => {
    queue.textChannel = textChannel;
    if (!queue.connection || queue.connection.state.status === VoiceConnectionStatus.Destroyed) {
      queue.connection = joinVoiceChannel({
        channelId: voiceChannel.id,
        guildId: guild.id,
        adapterCreator: guild.voiceAdapterCreator,
        selfDeaf: true
      });
      queue.connection.subscribe(queue.player);
      await entersState(queue.connection, VoiceConnectionStatus.Ready, 20_000);
    } else {
      queue.connection.subscribe(queue.player);
    }

    const audioBuffer = await synthesizeSpeech(text, mood);
    queue.songs.push({
      type: "tts",
      title: member.user.username,
      audioBuffer
    });
    void playNext(queue);
  });
  ttsGenerationQueues.set(guild.id, generation);
  try {
    await generation;
  } finally {
    if (ttsGenerationQueues.get(guild.id) === generation) {
      ttsGenerationQueues.delete(guild.id);
    }
  }
}

async function playNext(queue) {
  if (queue.starting || queue.player.state.status !== "idle") return;
  const song = queue.songs[0];
  if (!song) return;

  queue.starting = true;
  try {
    let resource;
    if (song.audioBuffer) {
      resource = createAudioResource(Readable.from([song.audioBuffer]), {
        inputType: StreamType.Arbitrary
      });
    } else {
      if (!song.url) throw new Error("Song URL missing hai.");
      const info = await youtube.getInfo(song.url);
      const stream = youtube.download(info, {
        quality: Quality.HighestAudio,
        filter: format => format.hasAudio && !format.hasVideo && format.audioCodec === "opus"
      });
      resource = createAudioResource(stream, { inputType: StreamType.WebmOpus });
    }
    if (queue.songs[0] === song) {
      queue.player.play(resource);
      const message = song.type === "tts"
        ? `🎙️ <a:IND_woohuu:1580647452443283679> **Haryanvi TTS™** bol raha hoon: **${song.title}**`
        : `Ab play ho raha hai: **${song.title}**`;
      if (queue.textChannel) {
        await queue.textChannel.send(message)
          .catch(error => console.error("Could not announce audio playback:", error));
      }
    }
  } catch (error) {
    console.error("Could not start song:", error);
    queue.songs.shift();
    await queue.textChannel?.send(
      `Song stream start nahi hua (${error.message}). Queue ka agla song try kar raha hoon.`
    )
      .catch(sendError => console.error("Could not report stream error:", sendError));
  } finally {
    queue.starting = false;
  }
  if (queue.player.state.status === "idle") void playNext(queue);
}

function registerMusicEvents(client) {
  client.on("voiceStateUpdate", (oldState, newState) => {
    if (!newState.guild) return;

    if (oldState.member?.id === client.user.id && !newState.channelId) {
      const botQueue = queues.get(newState.guild.id);
      if (botQueue) {
        botQueue.songs.length = 0;
        botQueue.connection?.destroy();
        queues.delete(newState.guild.id);
      }
    }

    if (!newState.channelId || oldState.channelId === newState.channelId) return;
    const member = newState.member;
    if (!member || member.user.bot) return;

    const queue = queues.get(newState.guild.id);
    if (!queue?.connection
      || queue.connection.joinConfig.channelId !== newState.channelId
      || !newState.channel) return;

    void enqueueTts({
      guild: newState.guild,
      member,
      voiceChannel: newState.channel,
      queue,
      textChannel: queue.textChannel,
      text: `${member.displayName} voice channel mein aaye hain. Namaste!`,
      mood: "excited"
    }).catch(error => {
      console.error(`Could not announce VC join for ${member.user.tag}:`, error);
    });
  });
}

async function handleMusicCommand(interaction) {
  const guild = interaction.guild;
  const member = interaction.member;
  const voiceChannel = member.voice?.channel;
  const queue = getQueue(guild.id);
  queue.textChannel = interaction.channel;

  switch (interaction.commandName) {
    case "join": {
      await interaction.deferReply({ ephemeral: true });
      if (!voiceChannel) {
        return interaction.editReply("Pehle voice channel join karo.");
      }
      if (!guild.members.me.permissions.has(PermissionFlagsBits.ViewChannel)
        || !guild.members.me.permissions.has(PermissionFlagsBits.Connect)) {
        return interaction.editReply("Bot ko View Channel aur Connect permissions do.");
      }
      if (queue.connection
        && queue.connection.state.status !== VoiceConnectionStatus.Destroyed
        && queue.connection.joinConfig.channelId === voiceChannel.id) {
        queue.connection.subscribe(queue.player);
        return interaction.editReply(`Main already <#${voiceChannel.id}> mein hoon.`);
      }
      queue.connection?.destroy();
      queue.connection = joinVoiceChannel({
        channelId: voiceChannel.id,
        guildId: guild.id,
        adapterCreator: guild.voiceAdapterCreator,
        selfDeaf: true
      });
      queue.connection.subscribe(queue.player);
      await entersState(queue.connection, VoiceConnectionStatus.Ready, 20_000);
      return interaction.editReply(`Voice channel join kar liya: <#${voiceChannel.id}>`);
    }
    case "play": {
      if (!voiceChannel) {
        return interaction.reply({ content: "Pehle voice channel join karo.", ephemeral: true });
      }
      await interaction.deferReply();
      if (!queue.connection || queue.connection.state.status === VoiceConnectionStatus.Destroyed) {
        queue.connection = joinVoiceChannel({
          channelId: voiceChannel.id,
          guildId: guild.id,
          adapterCreator: guild.voiceAdapterCreator,
          selfDeaf: true
        });
        queue.connection.subscribe(queue.player);
        await entersState(queue.connection, VoiceConnectionStatus.Ready, 20_000);
      } else if (queue.connection.joinConfig.channelId !== voiceChannel.id) {
        return interaction.editReply("Music control karne ke liye bot ke voice channel mein aao.");
      }

      const song = await resolveSong(interaction.options.getString("song", true));
      queue.songs.push(song);
      await interaction.editReply(`Queue mein add hua: **${song.title}**`);
      void playNext(queue);
      return;
    }
    case "tts": {
      const text = interaction.options.getString("text", true).trim();
      await interaction.deferReply({ ephemeral: true });
      try {
        await enqueueTts({
          guild,
          member,
          voiceChannel,
          queue,
          textChannel: interaction.channel,
          text,
          mood: interaction.options.getString("mood") || "auto"
        });
        await interaction.editReply("🎙️ <a:IND_woohuu:1580647452443283679> Haryanvi TTS™ queue mein add ho gayi.");
      } catch (error) {
        console.error("ElevenLabs TTS failed:", error);
        const details = error.message.slice(0, 250);
        await interaction.editReply(`TTS nahi ho paya: ${details}`);
      }
      return;
    }
    case "skip":
      if (!queue.songs.length) {
        return interaction.reply({ content: "Queue khaali hai.", ephemeral: true });
      }
      if (queue.starting && queue.player.state.status === "idle") {
        queue.songs.shift();
        return interaction.reply("Load ho raha song skip kar diya.");
      }
      queue.player.stop(true);
      return interaction.reply("Current song skip kar diya.");
    case "stop":
      queue.songs.length = 0;
      queue.player.stop(true);
      return interaction.reply("Music stop kar diya aur queue clear kar di.");
    case "queue": {
      const songs = queue.songs.slice(0, 10);
      if (!songs.length) {
        return interaction.reply({ content: "Queue khaali hai.", ephemeral: true });
      }
      const description = songs
        .map((song, index) => `${index === 0 ? "▶️" : `${index}.`} ${song.title}`)
        .join("\n");
      return interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(0xD00000)
            .setTitle("👻・NIGHT SHIFT MUSIC")
            .setDescription(description)
            .setFooter({ text: "Haryanvi • Ghost Mode" })
        ],
        ephemeral: true
      });
    }
    case "leave":
      queue.songs.length = 0;
      queue.player.stop(true);
      queue.connection?.destroy();
      queues.delete(guild.id);
      return interaction.reply("Voice channel se leave kar diya.");
    default:
      return;
  }
}

async function handleVoiceChatTts(message) {
  const member = message.member;
  const voiceChannel = member?.voice.channel;
  const text = message.content.trim();
  if (!message.guild || !member || !voiceChannel || voiceChannel.id !== message.channelId || !text) return;

  try {
    await enqueueTts({
      guild: message.guild,
      member,
      voiceChannel,
      queue: getQueue(message.guild.id),
      textChannel: message.channel,
      text,
      mood: "auto"
    });
  } catch (error) {
    console.error(`Voice chat TTS failed for ${message.author.tag}:`, error);
    await message.channel.send({
      content: `TTS nahi ho paya: ${error.message.slice(0, 250)}`,
      allowedMentions: { parse: [] }
    }).catch(sendError => console.error("Could not report voice chat TTS error:", sendError));
  }
}

module.exports = { handleMusicCommand, handleVoiceChatTts, registerMusicEvents };
