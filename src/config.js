const dotenv = require("dotenv");

dotenv.config();

function readPositiveInteger(name, fallback) {
  const value = process.env[name];
  if (!value) return fallback;

  const parsed = Number.parseInt(value, 10);
  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    throw new Error(`${name} must be a positive integer.`);
  }
  return parsed;
}

const config = {
  token: process.env.DISCORD_TOKEN,
  clientId: process.env.CLIENT_ID,
  guildId: process.env.GUILD_ID || null,
  helpChannelId: process.env.HELP_CHANNEL_ID || null,
  modRoleId: process.env.MOD_ROLE_ID || null,
  jailRoleId: process.env.JAIL_ROLE_ID || null,
  spotifyClientId: process.env.SPOTIFY_CLIENT_ID || null,
  spotifyClientSecret: process.env.SPOTIFY_CLIENT_SECRET || null,
  youtubeCookie: process.env.YOUTUBE_COOKIE || null,
  elevenLabsApiKey: process.env.ELEVENLABS_API_KEY || null,
  elevenLabsVoiceId: process.env.ELEVENLABS_VOICE_ID || null,
  spamLimit: readPositiveInteger("SPAM_LIMIT", 6),
  spamWindowMs: readPositiveInteger("SPAM_WINDOW_MS", 6000),
  spamTimeoutSeconds: readPositiveInteger("SPAM_TIMEOUT_SECONDS", 60)
};

if (!config.token) throw new Error("Set DISCORD_TOKEN in your .env file.");
if (!config.clientId) throw new Error("Set CLIENT_ID in your .env file.");
if (Boolean(config.spotifyClientId) !== Boolean(config.spotifyClientSecret)) {
  throw new Error("Set both Spotify client credentials, or leave both blank.");
}

module.exports = config;
