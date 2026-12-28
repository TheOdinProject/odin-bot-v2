const { Events, MessageFlags } = require('discord.js');
const { discordRegistrableCommands } = require('../bot-commands');
const FormatCodeService = require('../services/format-code');

module.exports = {
  name: Events.InteractionCreate,
  execute: () => async (interaction) => {
    if (interaction.isCommand()) {
      const command = discordRegistrableCommands.get(interaction.commandName);

      if (!command) return;

      try {
        await command.execute(interaction);
      } catch (error) {
        console.error(`Error running /${interaction.commandName}:\n`, error);

        const content = 'There was an error while executing this command!';

        try {
          return interaction.deferred
            ? await interaction.editReply(content)
            : await interaction.reply({
                content,
                flags: MessageFlags.Ephemeral,
              });
        } catch (replyError) {
          console.error(
            `Unable to reply with error message for /${interaction.commandName}:\n`,
            replyError,
          );
        }
      }
    }

    if (interaction.isModalSubmit()) {
      try {
        if (interaction.customId === FormatCodeService.modalId) {
          return await FormatCodeService.handleModalSubmit(interaction);
        }

        return await interaction.reply({
          content: 'Unknown modal submit',
          flags: MessageFlags.Ephemeral,
        });
      } catch (error) {
        console.error('Error running modal command:\n', error);

        try {
          return await interaction.reply({
            content: 'There was an error while executing this command!',
            flags: MessageFlags.Ephemeral,
          });
        } catch (replyError) {
          console.error(
            `Unable to reply with error message for modal command:\n`,
            replyError,
          );
        }
      }
    }
  },
};
