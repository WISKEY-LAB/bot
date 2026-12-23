const { PermissionFlagsBits } = require("discord.js");
const config = require("./config");

function isModerator(member) {
  if (!member) return false;
  return member.permissions.has(PermissionFlagsBits.ManageGuild)
    || Boolean(config.modRoleId && member.roles.cache.has(config.modRoleId));
}

function canActOnMember(actor, target, botMember) {
  if (!actor || !target || !botMember) return false;
  if (target.id === actor.id || target.id === botMember.id) return false;
  if (target.id === target.guild.ownerId) return false;

  const actorCanManage = actor.id === target.guild.ownerId
    || actor.roles.highest.comparePositionTo(target.roles.highest) > 0;
  const botCanManage = botMember.roles.highest.comparePositionTo(target.roles.highest) > 0;
  return actorCanManage && botCanManage;
}

module.exports = { canActOnMember, isModerator };
