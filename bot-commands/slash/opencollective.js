const { SlashCommandBuilder } = require('discord.js');
const OpenCollectiveService = require('../../services/opencollective/opencollective.service');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('opencollective')
    .setDescription(
      'Provide your open collective username to get exclusive role',
    )
    .addStringOption((option) =>
      option
        .setName('username')
        .setDescription('Your open collective username')
        .setRequired(true),
    ),
  execute: async (interaction) =>
    await OpenCollectiveService.handleInteraction(interaction),
};
