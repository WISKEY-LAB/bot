# Discord all-in-one bot

Discord.js bot for music, voice help requests, moderator tools, announcements, and basic anti-spam.

## Setup

1. Install Node.js 20 or newer.
2. Run `npm install`.
3. Copy the values into `.env` and fill in the required settings:
   - `DISCORD_TOKEN`: bot token from the Discord Developer Portal.
   - `CLIENT_ID`: application ID.
   - `GUILD_ID`: optional; set this for quick command updates in one server. Leave blank for global commands.
   - `HELP_CHANNEL_ID`: text channel where `/help` requests appear.
   - `MOD_ROLE_ID`: optional moderator role. Members with Manage Server are moderators too.
   - `JAIL_ROLE_ID`: optional role used by `/jail` and `/unjail`.
   - `SPOTIFY_CLIENT_ID` and `SPOTIFY_CLIENT_SECRET`: optional Spotify developer app credentials, required only for Spotify track links.
   - `YOUTUBE_COOKIE`: optional signed-in YouTube `Cookie` header. Set this when YouTube blocks the VPS IP with "Sign in to confirm you're not a bot". Copy the full `Cookie` header from a logged-in YouTube browser session; keep it secret and refresh it when playback stops.
   - `ELEVENLABS_API_KEY` and `ELEVENLABS_VOICE_ID`: optional ElevenLabs credentials, required for `/tts`. The selected voice must be available to API use on your ElevenLabs plan. Add them to `.env`; do not share the API key.
4. Invite the bot with `applications.commands` and `bot` scopes. Grant only the permissions it needs: View Channels, Send Messages, Embed Links, Connect, Speak, Manage Messages (optional), Manage Roles, Kick Members, Ban Members, Moderate Members, and Move Members. Keep the bot role above the roles it must manage.
5. In the Developer Portal, enable the **Server Members** and **Message Content** privileged intents. Message Content is required for automatically speaking messages typed in a voice channel's chat. Voice states are also required.
6. Run `npm start`.

The `.env` file is ignored by Git. Never share or commit your bot token.

## Commands

- Everyone: `/help`, `/play`, `/queue`, `/skip`, `/stop`, `/leave`
- Everyone: `/tts` speaks up to 500 characters in the caller's voice channel using ElevenLabs. Messages typed in the voice channel's chat are also spoken automatically; TTS generations are queued per server without a cooldown, so heavy use can consume ElevenLabs credits quickly.
- When a human joins a voice channel where the bot is already present, it queues a spoken welcome using the configured ElevenLabs voice.
- Moderator role or Manage Server: `/pull`, `/announce`, `/role`, `/kick`, `/ban`, `/timeout`, `/jail`, `/unjail`
- `/help` posts a request in the configured channel. A moderator can accept it; the bot moves that moderator into the requester's voice channel. `/pull` moves a member into the moderator's current voice channel.
- `/ban` accepts users who are not currently in the server. Moderation actions enforce Discord role hierarchy.
- `/jail` adds the configured jail role and applies a timeout. `/unjail` removes the timeout and configured jail role.
- The bot presence shows `Watching ✨ Powered by Haryanvi Support™`; music queue embeds use a red accent and ghost theme.
- `/tts text:... mood:auto` uses Eleven v3 for expressive speech. Set `ELEVENLABS_API_KEY` and `ELEVENLABS_VOICE_ID` in `.env`; the server needs FFmpeg available to play the returned MP3 audio.
- Spotify track URLs are looked up for metadata and matched to a YouTube audio result. Spotify itself is not streamed. Playlists and albums are not supported.
- Anti-spam times out non-moderators after the configured number of messages in the configured window. Tune the `SPAM_*` settings in `.env`.

The bot cannot move a moderator's own Discord client or force a user to join a voice channel without that user's consent; voice moves are performed only for actions the server moderator explicitly accepts or requests.
Discord bot accounts cannot start a screen share or Go Live session. YouTube playback in voice channels is audio-only.
