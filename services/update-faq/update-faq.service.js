const { EmbedBuilder, MessageFlags } = require('discord.js');
const config = require('../../config');

const EMBED_DESCRIPTION_CHARACTER_LIMIT = 4096;

const DELIMITER = '###';

async function handleInteraction(interaction) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  let rawFAQs;
  try {
    rawFAQs = await fetchFAQs();
  } catch (error) {
    console.log(error);
    await interaction.editReply('Failed to update FAQs');
    return;
  }

  const FAQEmbeds = createFAQEmbeds(rawFAQs);
  const FAQChannel = interaction.guild.channels.cache.get(
    config.channels.FAQChannelId,
  );
  await deletePreviousFAQs(FAQChannel);
  await sendFAQs(FAQEmbeds, FAQChannel);
  await interaction.editReply('FAQs updated');
}

async function fetchFAQs() {
  const response = await fetch(
    'https://raw.githubusercontent.com/TheOdinProject/top-meta/main/FAQ.md',
  );
  const FAQs = await response.text();
  return FAQs;
}

function createFAQEmbeds(rawFAQs) {
  return segments(rawFAQs, EMBED_DESCRIPTION_CHARACTER_LIMIT, DELIMITER).map(
    (chunk) => new EmbedBuilder().setColor('#cc9543').setDescription(chunk),
  );
}

async function sendFAQs(FAQEmbeds, FAQChannel) {
  await Promise.all(
    FAQEmbeds.map(async (e) => {
      await FAQChannel.send({ embeds: [e] });
    }),
  );
}

async function deletePreviousFAQs(FAQChannel) {
  const prev = await FAQChannel.messages.fetch({ limit: 100 });
  await Promise.all(prev.map((message) => message.delete()));
}

function segments(string, length, delimiter, prependDelimiter = true) {
  const segmentedString = string.split(delimiter);
  const segments = [];
  let currentSection = '';

  for (let i = 0; i < segmentedString.length; i += 1) {
    const segment = prependDelimiter
      ? delimiter + segmentedString[i]
      : segmentedString[i];

    if (segmentedString[i] === '') {
      continue;
    }

    if (currentSection.length + segment.length >= length) {
      segments.push(currentSection);
      currentSection = segment;
    } else {
      currentSection += segment;
    }
  }

  segments.push(currentSection);
  return segments;
}

module.exports = {
  handleInteraction,
  segments,
};
