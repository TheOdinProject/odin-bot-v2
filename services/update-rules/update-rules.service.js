const { EmbedBuilder, MessageFlags } = require('discord.js');
const config = require('../../config');

const RulesUrl = 'https://www.theodinproject.com/guides/community/rules';

// matches the `[rule-name]: # (my-rule-name)` markdown comments that precede each rule,
// capturing the rule name, which is also the rule's anchor on the website
const RuleNameDelimiter = /\[rule-name\]: # \((.+)\)/;

// plain text rather than an embed, for anyone with embeds turned off
const EmbedsDisabledMessage = `If you are unable to see the above rules, you can either turn on "Show embed and preview website links pasted into chat" or view them online: ${RulesUrl}`;

async function handleInteraction(interaction) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  let rawRules;
  try {
    rawRules = await fetchRules();
  } catch (error) {
    console.log(error);
    await interaction.editReply('Failed to update rules');
    return;
  }

  const rulesEmbeds = createRulesEmbeds(rawRules);
  const rulesChannel = interaction.guild.channels.cache.get(
    config.channels.rulesChannelId,
  );
  await deletePreviousRules(rulesChannel);
  await sendRules(rulesEmbeds, rulesChannel);
  await interaction.editReply('Rules updated');
}

async function fetchRules() {
  const response = await fetch(
    'https://raw.githubusercontent.com/TheOdinProject/top-meta/main/community-rules.md',
  );
  if (!response.ok) {
    throw new Error(`Failed to fetch rules: ${response.status}`);
  }
  const rules = await response.text();
  return rules;
}

// one embed for the intro and one per rule, with each rule's heading linking to that rule on the website
function createRulesEmbeds(rawRules) {
  const [intro, ...rules] =
    decodeHtmlEntities(rawRules).split(RuleNameDelimiter);

  // the intro's heading links to the rules page itself
  const sections = [
    {
      ...parseSection(intro),
      url: RulesUrl,
    },
  ];
  for (let i = 0; i < rules.length; i += 2) {
    sections.push({
      ...parseSection(rules[i + 1]),
      url: `${RulesUrl}#${rules[i]}`,
    });
  }

  return sections.map(({ title, description, url }) =>
    new EmbedBuilder()
      .setColor('#e2b260')
      .setTitle(title)
      .setURL(url)
      .setDescription(description),
  );
}

// uses the first line's heading as the title and the rest as the description
function parseSection(markdown) {
  const [heading, ...body] = markdown.trim().split('\n');
  return {
    title: heading.replace(/^#+ /, ''),
    description: body.join('\n').trim() || null,
  };
}

// Discord doesn't render numeric HTML entities such as `&#9989;` (✅)
function decodeHtmlEntities(string) {
  return string.replace(/&#(\d+);/g, (_, codePoint) =>
    String.fromCodePoint(Number(codePoint)),
  );
}

async function sendRules(rulesEmbeds, rulesChannel) {
  const messages = [
    ...rulesEmbeds.map((e) => ({ embeds: [e] })),
    EmbedsDisabledMessage,
  ];
  await Promise.all(
    messages.map(async (message) => {
      await rulesChannel.send(message);
    }),
  );
}

async function deletePreviousRules(rulesChannel) {
  const prev = await rulesChannel.messages.fetch({ limit: 100 });
  await Promise.all(prev.map((message) => message.delete()));
}

module.exports = {
  handleInteraction,
  createRulesEmbeds,
  decodeHtmlEntities,
};
