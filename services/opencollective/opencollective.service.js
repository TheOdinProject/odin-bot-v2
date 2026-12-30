const { MessageFlags } = require('discord.js');
const config = require('../../config');
const db = require('../../db');

class OpenCollectiveService {
  static #API_URL = 'https://api.opencollective.com/graphql/v2';
  static #replies = {
    success: 'You have been given the Backer role, thanks for contributing!',
    failure: `Oops! Something went wrong so try again. If it keeps failing, contact us through <@${config.modmailUserId}> (instructions in <#${config.channels.contactModeratorsChannelId}>) with a link to your Open Collective profile (\`https://opencollective.com/YOURUSERNAME\`) so we can verify and assign the role manually.`,
    alreadyBacker: 'You already have the Backer role!',
  };

  static async handleInteraction(interaction) {
    // allows 15 minutes before failing the command
    // prevents failure if Open Collective fetch takes a touch too long
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    if (interaction.member.roles.cache.has(config.roles.backer)) {
      return await interaction.editReply(
        OpenCollectiveService.#replies.alreadyBacker,
      );
    }

    const openCollectiveUsername = interaction.options.getString('username');

    const { data, errors } =
      await OpenCollectiveService.#fetchUserOpenCollectiveAccount(
        openCollectiveUsername,
      );
    if (errors) {
      return await interaction.editReply(
        OpenCollectiveService.#replies.failure,
      );
    }

    const userBacksTOP = data.account.memberOf.nodes.find(
      ({ account }) => account.slug === 'theodinproject',
    );
    if (!userBacksTOP) {
      return await interaction.editReply(
        OpenCollectiveService.#replies.failure,
      );
    }

    // opencollective check is case-insensitive
    // so DB should store that actual username not the command option
    const isNewBacker =
      await OpenCollectiveService.#storeOpenCollectiveUsername(
        data.account.slug,
      );

    if (!isNewBacker) {
      // Username in db but no backer role
      // could mean new Discord account/left server and rejoined
      // but also anyone can use the command with any Open Collective username (even if not theirs).
      // So if username already in db, requires manual verification.
      return await interaction.editReply(
        OpenCollectiveService.#replies.failure,
      );
    }

    try {
      await interaction.member.roles.add(config.roles.backer);
    } catch (roleAddError) {
      await OpenCollectiveService.#deleteOpenCollectiveUsername(
        data.account.slug,
      );
      throw roleAddError;
    }

    return await interaction.editReply(OpenCollectiveService.#replies.success);
  }

  static async #storeOpenCollectiveUsername(username) {
    try {
      const { rows } = await db.query(
        `
        INSERT INTO verified_opencollective_usernames
        VALUES ($1)
        ON CONFLICT DO NOTHING
        RETURNING username;
      `,
        [username],
      );

      const isNewBacker = rows.length > 0;
      return isNewBacker;
    } catch (error) {
      console.error(`Unable to store Open Collective username "${username}"`);
      throw error;
    }
  }

  static async #deleteOpenCollectiveUsername(username) {
    try {
      return await db.query(
        'DELETE FROM verified_opencollective_usernames WHERE username = $1;',
        [username],
      );
    } catch (error) {
      // don't rethrow - different error rethrown in callee scope
      console.error(
        `Unable to remove Open Collective username "${username}" after failing to add the backer role:\n`,
        error,
      );
    }
  }

  static async #fetchUserOpenCollectiveAccount(username) {
    const query = `query account($slug: String) {
      account(slug: $slug) {
        name
        slug
        memberOf(role: BACKER) {
          nodes {
            account {
              name
              slug
            }
          }
        }
      }
    }`;

    const options = {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        query,
        variables: {
          slug: username,
        },
      }),
    };

    const result = await fetch(OpenCollectiveService.#API_URL, options);
    const data = await result.json();

    return data;
  }
}

module.exports = OpenCollectiveService;
