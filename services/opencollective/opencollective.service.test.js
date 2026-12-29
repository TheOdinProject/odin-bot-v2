const { MessageFlags } = require('discord.js');
const OpenCollectiveService = require('./opencollective.service');
const db = require('../../db');
const config = require('../../config');
const {
  unverified,
  verifiedBacker,
} = require('../../test/mocks/database-users/opencollective');

const replies = {
  success: 'You have been given the Backer role, thanks for contributing!',
  failure: `Oops! Something went wrong so try again. If it keeps failing, contact us through <@${config.modmailUserId}> (instructions in <#${config.channels.contactModeratorsChannelId}>) with a link to your Open Collective profile (\`https://opencollective.com/YOURUSERNAME\`) so we can verify and assign the role manually.`,
  alreadyBacker: 'You already have the Backer role!',
};

const fetchSpy = jest.spyOn(globalThis, 'fetch');

function createInteraction({ member, opencollectiveUsername }) {
  return {
    member,
    options: {
      getString: () => opencollectiveUsername,
    },
    deferReply: jest.fn().mockName('Bot deferReply'),
    editReply: jest.fn((message) => message).mockName('Bot editReply'),
  };
}

function createOpenCollectiveResponse({ data, hasError }) {
  return {
    json: async () => ({
      data,
      errors: hasError ? new Error() : null,
    }),
  };
}

beforeEach(async () => {
  await db.query('TRUNCATE verified_opencollective_usernames;');
  await db.query(
    `
      INSERT INTO verified_opencollective_usernames
      VALUES ($1), ($2);
    `,
    [
      verifiedBacker.withRole.opencollectiveUsername,
      verifiedBacker.withoutRole.opencollectiveUsername,
    ],
  );

  jest.clearAllMocks();
});

afterAll(async () => {
  await db.end();
});

describe('Member already has the backer role', () => {
  const interaction = createInteraction(verifiedBacker.withRole);

  it('replies with existing backer message', async () => {
    await OpenCollectiveService.handleInteraction(interaction);

    expect(interaction.editReply).toHaveBeenCalledWith(replies.alreadyBacker);
  });

  it('does not duplicate username in database', async () => {
    const query = 'SELECT * FROM verified_opencollective_usernames;';
    const preInteraction = await db.query(query);
    await OpenCollectiveService.handleInteraction(interaction);
    const postInteraction = await db.query(query);

    expect(postInteraction.rows).toEqual(preInteraction.rows);
  });
});

describe('Member does not have the backer role', () => {
  describe('No Open Collective account associated with provided username', () => {
    beforeEach(() => {
      fetchSpy.mockResolvedValue(
        createOpenCollectiveResponse({ hasError: true }),
      );
    });

    const interaction = createInteraction(unverified.nonBacker);

    it('sets up an ephemeral deferred reply', async () => {
      await OpenCollectiveService.handleInteraction(interaction);

      expect(interaction.deferReply).toHaveBeenCalledWith({
        flags: MessageFlags.Ephemeral,
      });
    });

    it('defers reply before fetch', async () => {
      await OpenCollectiveService.handleInteraction(interaction);

      expect(interaction.deferReply.mock.invocationCallOrder[0]).toBeLessThan(
        fetchSpy.mock.invocationCallOrder[0],
      );
    });

    it('replies with failure message', async () => {
      await OpenCollectiveService.handleInteraction(interaction);

      expect(interaction.editReply).toHaveBeenCalledWith(replies.failure);
    });

    it('does not insert username into database', async () => {
      const query = 'SELECT * FROM verified_opencollective_usernames;';
      const preInteraction = await db.query(query);
      await OpenCollectiveService.handleInteraction(interaction);
      const postInteraction = await db.query(query);

      expect(postInteraction.rows).toEqual(preInteraction.rows);
    });

    it('does not give the backer role', async () => {
      await OpenCollectiveService.handleInteraction(interaction);

      expect(interaction.member.roles.add).not.toHaveBeenCalled();
    });
  });

  describe('Open Collective account does not back TOP', () => {
    beforeEach(() => {
      fetchSpy.mockResolvedValue(
        createOpenCollectiveResponse({
          data: {
            account: {
              memberOf: { nodes: [] },
              slug: unverified.nonBacker.opencollectiveUsername,
            },
          },
        }),
      );
    });

    const interaction = createInteraction(unverified.nonBacker);

    it('sets up an ephemeral deferred reply', async () => {
      await OpenCollectiveService.handleInteraction(interaction);

      expect(interaction.deferReply).toHaveBeenCalledWith({
        flags: MessageFlags.Ephemeral,
      });
    });

    it('replies with failure message', async () => {
      await OpenCollectiveService.handleInteraction(interaction);

      expect(interaction.editReply).toHaveBeenCalledWith(replies.failure);
    });

    it('does not insert username into database', async () => {
      await OpenCollectiveService.handleInteraction(interaction);
      const { rows } = await db.query(
        'SELECT * FROM verified_opencollective_usernames WHERE username = $1;',
        [unverified.nonBacker.opencollectiveUsername],
      );

      expect(rows).toHaveLength(0);
    });

    it('does not give the backer role', async () => {
      await OpenCollectiveService.handleInteraction(interaction);

      expect(interaction.member.roles.add).not.toHaveBeenCalled();
    });
  });

  describe('Open Collective account backs TOP', () => {
    describe('Is not yet verified', () => {
      beforeEach(() => {
        fetchSpy.mockResolvedValue(
          createOpenCollectiveResponse({
            data: {
              account: {
                memberOf: { nodes: [{ account: { slug: 'theodinproject' } }] },
                slug: unverified.backer.opencollectiveUsername,
              },
            },
          }),
        );
      });

      const interaction = createInteraction(unverified.backer);

      it('sets up an ephemeral deferred reply', async () => {
        await OpenCollectiveService.handleInteraction(interaction);

        expect(interaction.deferReply).toHaveBeenCalledWith({
          flags: MessageFlags.Ephemeral,
        });
      });

      it('replies with success message when member is a new backer', async () => {
        await OpenCollectiveService.handleInteraction(interaction);

        expect(interaction.editReply).toHaveBeenCalledWith(replies.success);
      });

      it("inserts new backer's username into database", async () => {
        await OpenCollectiveService.handleInteraction(interaction);
        const { rows } = await db.query(
          'SELECT * FROM verified_opencollective_usernames WHERE username = $1;',
          [unverified.backer.opencollectiveUsername],
        );

        expect(rows[0].username).toBe('unverifiedBacker');
      });

      it('gives the backer role', async () => {
        await OpenCollectiveService.handleInteraction(interaction);

        expect(interaction.member.roles.add).toHaveBeenCalledWith(
          config.roles.backer,
        );
      });

      it("does not store backer's username in database if bot fails to give backer role", async () => {
        interaction.member.roles.add.mockImplementationOnce(async () => {
          throw new Error('failed to add backer role');
        });

        const roleCountBeforeInteraction = interaction.member.roles.cache.size;

        await expect(
          async () =>
            await OpenCollectiveService.handleInteraction(interaction),
        ).rejects.toThrow();

        const { rowCount } = await db.query(
          'SELECT * FROM verified_opencollective_usernames WHERE username = $1;',
          [unverified.backer.opencollectiveUsername],
        );

        expect(rowCount).toBe(0);
        expect(interaction.member.roles.cache.size).toBe(
          roleCountBeforeInteraction,
        );
      });
    });

    describe('Is already verified', () => {
      beforeEach(() => {
        fetchSpy.mockResolvedValue(
          createOpenCollectiveResponse({
            data: {
              account: {
                memberOf: { nodes: [{ account: { slug: 'theodinproject' } }] },
                slug: verifiedBacker.withoutRole.opencollectiveUsername,
              },
            },
          }),
        );
      });

      const interaction = createInteraction(verifiedBacker.withoutRole);

      it('sets up an ephemeral deferred reply', async () => {
        await OpenCollectiveService.handleInteraction(interaction);

        expect(interaction.deferReply).toHaveBeenCalledWith({
          flags: MessageFlags.Ephemeral,
        });
      });

      it('replies with failure message when username already in database', async () => {
        await OpenCollectiveService.handleInteraction(interaction);

        expect(interaction.editReply).toHaveBeenCalledWith(replies.failure);
      });

      it('does not duplicate existing username in database', async () => {
        const query = 'SELECT * FROM verified_opencollective_usernames;';
        const preInteraction = await db.query(query);
        await OpenCollectiveService.handleInteraction(interaction);
        const postInteraction = await db.query(query);

        expect(postInteraction.rows).toEqual(preInteraction.rows);
      });

      it('does not give the backer role', async () => {
        await OpenCollectiveService.handleInteraction(interaction);

        expect(interaction.member.roles.add).not.toHaveBeenCalled();
      });
    });
  });
});
