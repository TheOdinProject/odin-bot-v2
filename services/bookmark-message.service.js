const { EmbedBuilder, RESTJSONErrorCodes } = require('discord.js');
const config = require('../config');

async function sendBookmarkedMessage(message, user) {
  const messageEmbed = createMessageEmbed(message);

  try {
    await sendToUser(user, {
      embeds: [messageEmbed],
    });
  } catch (error) {
    if (error.code === RESTJSONErrorCodes.CannotSendMessagesToThisUser) {
      const botSpamChannel = message.guild.channels.cache.get(
        config.channels.botSpamPlaygroundChannelId,
      );
      await sendToChannel(botSpamChannel, {
        content: `${user}, turn on replies from server members in Discord settings to receive bookmarks in your DM.`,
      });
    } else {
      console.log(error);
    }
  }
}

function createMessageEmbed(message) {
  const { author, content, url } = message;

  return new EmbedBuilder()
    .setColor('#cc9543')
    .setAuthor({
      name: author.username + author.discriminator,
      iconURL: author.displayAvatarURL(),
    })
    .setDescription(
      `
    ${content}
    
    [Original Message](${url})
    `,
    )
    .setFooter({ text: 'React with ❌ to delete Odin bot messages.' });
}

async function sendToUser(user, message) {
  await user.send(message);
}

async function sendToChannel(channel, message) {
  await channel.send(message);
}

module.exports = { sendBookmarkedMessage };
