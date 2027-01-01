const {
  EmbedBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ActionRowBuilder,
  MessageFlags,
} = require('discord.js');
const prettierFormatter = require('./prettier-formatter');

const modalId = 'format-code-modal';

// used to store the codeblock for handleModalSubmit method
let pendingCodeBlock;

async function handleSlashCommandInteraction(interaction) {
  const infoMessageEmbed = infoMessageEmbedBuilder();

  await sendMessage(interaction, {
    embeds: [infoMessageEmbed],
  });
}

async function handleContextMenuInteraction(interaction) {
  const { targetMessage } = interaction;
  const firstCodeBlock = findCodeBlocks(targetMessage.content)[0];

  if (!firstCodeBlock) {
    await sendMessage(interaction, {
      content: 'No codeblocks found.',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  if (!firstCodeBlock.lang) {
    pendingCodeBlock = firstCodeBlock;
    const modal = modalBuilder();
    await interaction.showModal(modal);
    return;
  }

  await sendFormattedCodeBlock(interaction, firstCodeBlock);
}

async function handleModalSubmit(interaction) {
  const lang = interaction.fields.getTextInputValue(modalId);
  pendingCodeBlock.lang = lang;

  await sendFormattedCodeBlock(interaction, pendingCodeBlock);
}

async function sendFormattedCodeBlock(interaction, codeBlockToFormat) {
  let formattedCodeBlock;
  try {
    formattedCodeBlock = {
      lang: codeBlockToFormat.lang,
      content: await formatCodeBlockContent(codeBlockToFormat),
    };
  } catch (error) {
    await sendMessage(interaction, {
      content: error.message,
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const formatCodeMessageEmbed =
    formattedCodeMessageEmbedBuilder(formattedCodeBlock);

  await sendMessage(interaction, {
    embeds: [formatCodeMessageEmbed],
  });
}

function findCodeBlocks(messageContent) {
  const PATTERN = /^```([A-Za-z]*)?\n([\s\S]*?)```*$/gm;

  let matches;
  const codeBlocks = [];

  while ((matches = PATTERN.exec(messageContent)) !== null) {
    const [, lang, content] = matches;
    codeBlocks.push({ lang, content });
  }

  return codeBlocks;
}

async function formatCodeBlockContent(codeBlockToFormat) {
  try {
    const formatted = await prettierFormatter(codeBlockToFormat);
    return formatted;
  } catch (error) {
    if (error instanceof SyntaxError) {
      return error.message;
    }
    throw new Error(error.message);
  }
}

async function sendMessage(interaction, message) {
  await interaction.reply(message);
}

function modalBuilder() {
  const modal = new ModalBuilder()
    .setCustomId(modalId)
    .setTitle('No Lang Specified');
  const langInput = new TextInputBuilder()
    .setCustomId(modalId)
    .setLabel('Specify lang (html, css, js, json, md)')
    .setStyle(TextInputStyle.Short)
    .setRequired(true);
  const actionRow = new ActionRowBuilder().addComponents(langInput);
  modal.addComponents(actionRow);
  return modal;
}

function formattedCodeMessageEmbedBuilder(formattedCodeBlock) {
  return new EmbedBuilder().setColor('#cc9543').setTitle('Formatted Code')
    .setDescription(`
        ${`\`\`\`${formattedCodeBlock.lang}\n${formattedCodeBlock.content}\n\`\`\``}
      `);
}

function infoMessageEmbedBuilder() {
  return new EmbedBuilder()
    .setColor('#cc9543')
    .setTitle('Format Code (beta)')
    .setDescription(
      'Use [prettier](https://prettier.io/) to format code block in a message.',
    )
    .addFields([
      {
        name: 'Instructions',
        value:
          "- Write click on a message. Go to Apps > beta Format Code option. \n- The bot will reply with a formatted code block. \n- If the codeblock doesn't have the lang specified a modal will pop up prompting for a lang input. \n- If the bot fails to format the code block, it will reply with an error message.",
        inline: true,
      },
      {
        name: 'Limitations',
        value:
          '1. Limited parsers. Full list here: https://prettier.io/docs/en/options.html#parser\n\n2. Only formats the first code block in a message.',
        inline: true,
      },
    ]);
}

module.exports = {
  modalId,
  handleSlashCommandInteraction,
  handleContextMenuInteraction,
  handleModalSubmit,
  sendFormattedCodeBlock,
  findCodeBlocks,
  formatCodeBlockContent,
  sendMessage,
};
