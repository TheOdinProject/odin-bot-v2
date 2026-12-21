const RotationService = require('./rotation.service');
const db = require('../../db');
const mockUsers = require('../../test/mocks/database-users/rotations');
const {
  Guild,
  GuildMember,
  TextChannel,
  User,
} = require('../../test/mocks/discord');

jest.mock('discord.js', () => {
  return {
    ...jest.requireActual('discord.js'),
    // due to jest.mock timing, can't use synchronously required `GuildMember` variable
    GuildMember: require('../../test/mocks/discord/').GuildMember,
  };
});

const nonServerUsers = [
  new User({ id: '180180180', username: 'not-in-server-1' }),
  new User({ id: '181181181', username: 'not-in-server-2' }),
];
const members = mockUsers.map((user) => new GuildMember(user));
const channel = new TextChannel('000');
const guild = new Guild({ members, channels: [channel] });

function createSubcommand(subcommand) {
  return (mentionedMembers) => {
    return {
      guild,
      options: {
        getSubcommand: () => subcommand,
        getMember: (optionName) =>
          members.find(() => mentionedMembers[optionName])
            ? mentionedMembers[optionName]
            : null,
        getUser: (optionName) => {
          const user = mentionedMembers[optionName];
          return user ? new User({ id: user.id, username: user.id }) : null;
        },
      },
      reply: jest.fn((message) => message).mockName('Bot reply'),
    };
  };
}

async function populateQueue(members) {
  await db.query(
    `
      UPDATE rotations
      SET queue = $1::text[]
      WHERE name = 'test';
    `,
    [members.map(({ id }) => id)],
  );
}

async function readQueue() {
  const { rows } = await db.query(
    "SELECT queue FROM rotations WHERE name = 'test';",
  );
  return rows[0].queue;
}

async function emptyQueue() {
  await db.query('TRUNCATE rotations;');
  await db.query("INSERT INTO rotations VALUES ('test');");
}

beforeEach(async () => {
  await emptyQueue();
  RotationService.rotations = [];
  jest.clearAllMocks();
});

afterAll(async () => {
  await db.end();
});

describe('initialization', () => {
  it('tracks created rotations', () => {
    new RotationService('test1');
    expect(RotationService.rotations).toEqual(['test1']);

    new RotationService('test2');
    expect(RotationService.rotations).toEqual(['test1', 'test2']);

    new RotationService('test3');
    expect(RotationService.rotations).toEqual(['test1', 'test2', 'test3']);
  });
});

describe('add', () => {
  const createInteraction = createSubcommand('add');

  it('creates a fresh queue with one member', async () => {
    const rotation = new RotationService('test');

    const interaction = createInteraction({ user0: members[0] });
    await rotation.handleInteraction(interaction);

    expect(interaction.reply).toHaveBeenCalledWith(
      `${members[0]} successfully added to the queue\n\nTest rotation queue order: User 0 *(current)* >`,
    );
    await expect(readQueue()).resolves.toEqual([members[0].id]);
  });

  it('adds one member to populated queue', async () => {
    const rotation = new RotationService('test');
    const queue = [members[0]];
    await populateQueue(queue);

    const interaction = createInteraction({ user0: members[1] });
    await rotation.handleInteraction(interaction);

    expect(interaction.reply).toHaveBeenCalledWith(
      `${members[1]} successfully added to the queue\n\nTest rotation queue order: User 0 *(current)* > User 1 >`,
    );
    await expect(readQueue()).resolves.toEqual([members[0].id, members[1].id]);
  });

  it('adds multiple members to empty queue in a single command', async () => {
    const rotation = new RotationService('test');

    const interaction = createInteraction({
      user0: members[0],
      user1: members[1],
    });
    await rotation.handleInteraction(interaction);

    expect(interaction.reply).toHaveBeenCalledWith(
      `${members[0]} ${members[1]} successfully added to the queue\n\nTest rotation queue order: User 0 *(current)* > User 1 >`,
    );
    await expect(readQueue()).resolves.toEqual([members[0].id, members[1].id]);
  });

  it('adds multiple members to populated queue in a single command', async () => {
    const rotation = new RotationService('test');
    const queue = [members[0]];
    await populateQueue(queue);

    const interaction = createInteraction({
      user0: members[1],
      user1: members[2],
    });
    await rotation.handleInteraction(interaction);

    expect(interaction.reply).toHaveBeenCalledWith(
      `${members[1]} ${members[2]} successfully added to the queue\n\nTest rotation queue order: User 0 *(current)* > User 1 > User 2 >`,
    );
    await expect(readQueue()).resolves.toEqual([
      members[0].id,
      members[1].id,
      members[2].id,
    ]);
  });

  it('does not add a member more than once in a single command', async () => {
    const rotation = new RotationService('test');

    const interaction = createInteraction({
      user0: members[0],
      user1: members[0],
    });
    await rotation.handleInteraction(interaction);

    expect(interaction.reply).toHaveBeenCalledWith(
      `${members[0]} successfully added to the queue\n\nTest rotation queue order: User 0 *(current)* >`,
    );
    await expect(readQueue()).resolves.toEqual([members[0].id]);
  });

  it('does not add a member to the queue if they are already in it', async () => {
    const rotation = new RotationService('test');
    const queue = [members[0]];
    await populateQueue(queue);

    const interaction = createInteraction({ user0: members[0] });
    await rotation.handleInteraction(interaction);

    expect(interaction.reply).toHaveBeenLastCalledWith(
      `${queue.at(0)} not added as they are already in the queue\n\nTest rotation queue order: User 0 *(current)* >`,
    );
    await expect(readQueue()).resolves.toEqual([members[0].id]);
  });

  it('escapes markdown in usernames and nicknames', async () => {
    const rotation = new RotationService('test');

    const interaction = createInteraction({
      user0: members[3],
      user1: members[4],
    });
    await rotation.handleInteraction(interaction);

    expect(interaction.reply).toHaveBeenCalledWith(
      `${members[3]} ${members[4]} successfully added to the queue\n\nTest rotation queue order: User \\*\\*3\\*\\* *(current)* > User \\|\\|4\\|\\| >`,
    );
    await expect(readQueue()).resolves.toEqual([members[3].id, members[4].id]);
  });

  it('does not add a user to the queue if they are not in the server', async () => {
    const rotation = new RotationService('test');
    const interaction = createInteraction({ user0: nonServerUsers[0] });
    await rotation.handleInteraction(interaction);

    expect(interaction.reply).toHaveBeenLastCalledWith(
      `Tried to add a user who isn't in the server - user not added to the queue\n\nNo members`,
    );
    await expect(readQueue()).resolves.toEqual([]);
  });
});

describe('remove', () => {
  const createInteraction = createSubcommand('remove');

  it('removes member when at the start of the queue', async () => {
    const rotation = new RotationService('test');
    const queue = [members[0], members[1], members[2]];
    await populateQueue(queue);

    const interaction = createInteraction({ user0: queue.at(0) });
    await rotation.handleInteraction(interaction);

    expect(interaction.reply).toHaveBeenCalledWith(
      `${members[0]} removed from the queue\n\nTest rotation queue order: User 1 *(current)* > User 2 >`,
    );
    await expect(readQueue()).resolves.toEqual([members[1].id, members[2].id]);
  });

  it('removes member when in the middle of the queue', async () => {
    const rotation = new RotationService('test');
    const queue = [members[0], members[1], members[2]];
    await populateQueue(queue);

    const interaction = createInteraction({ user0: queue.at(1) });
    await rotation.handleInteraction(interaction);

    expect(interaction.reply).toHaveBeenCalledWith(
      `${members[1]} removed from the queue\n\nTest rotation queue order: User 0 *(current)* > User 2 >`,
    );
    await expect(readQueue()).resolves.toEqual([members[0].id, members[2].id]);
  });

  it('removes member when at the end of the queue', async () => {
    const rotation = new RotationService('test');
    const queue = [members[0], members[1], members[2]];
    await populateQueue(queue);

    const interaction = createInteraction({ user0: queue.at(-1) });
    await rotation.handleInteraction(interaction);

    expect(interaction.reply).toHaveBeenCalledWith(
      `${members[2]} removed from the queue\n\nTest rotation queue order: User 0 *(current)* > User 1 >`,
    );
    await expect(readQueue()).resolves.toEqual([members[0].id, members[1].id]);
  });

  it('escapes markdown in usernames and nicknames', async () => {
    const rotation = new RotationService('test');
    const queue = [members[0], members[3], members[4]];
    await populateQueue(queue);

    const interaction = createInteraction({ user0: queue.at(0) });
    await rotation.handleInteraction(interaction);

    expect(interaction.reply).toHaveBeenCalledWith(
      `${members[0]} removed from the queue\n\nTest rotation queue order: User \\*\\*3\\*\\* *(current)* > User \\|\\|4\\|\\| >`,
    );
    await expect(readQueue()).resolves.toEqual([members[3].id, members[4].id]);
  });

  it('removes non-server user', async () => {
    const rotation = new RotationService('test');
    const queue = [members[0], nonServerUsers[0]];
    await populateQueue(queue);

    const interaction = createInteraction({ user0: nonServerUsers[0] });
    await rotation.handleInteraction(interaction);

    expect(interaction.reply).toHaveBeenCalledWith(
      `${nonServerUsers[0]} removed from the queue\n\nTest rotation queue order: User 0 *(current)* >`,
    );
  });
});

describe('swap', () => {
  const createInteraction = createSubcommand('swap');

  it("swaps start and end members' positions", async () => {
    const rotation = new RotationService('test');
    const queue = [members[0], members[1], members[2]];
    await populateQueue(queue);

    const interaction = createInteraction({
      user0: queue.at(0),
      user1: queue.at(-1),
    });
    await rotation.handleInteraction(interaction);

    expect(interaction.reply).toHaveBeenCalledWith(
      `${queue.at(0)} swapped with ${queue.at(-1)}\n\nTest rotation queue order: User 2 *(current)* > User 1 > User 0 >`,
    );
    await expect(readQueue()).resolves.toEqual([
      members[2].id,
      members[1].id,
      members[0].id,
    ]);
  });

  it("swaps start and middle members' positions", async () => {
    const rotation = new RotationService('test');
    const queue = [members[0], members[1], members[2]];
    await populateQueue(queue);

    const interaction = createInteraction({
      user0: queue.at(0),
      user1: queue.at(1),
    });
    await rotation.handleInteraction(interaction);

    expect(interaction.reply).toHaveBeenCalledWith(
      `${queue.at(0)} swapped with ${queue.at(1)}\n\nTest rotation queue order: User 1 *(current)* > User 0 > User 2 >`,
    );
    await expect(readQueue()).resolves.toEqual([
      members[1].id,
      members[0].id,
      members[2].id,
    ]);
  });

  it("swaps middle and end members' positions", async () => {
    const rotation = new RotationService('test');
    const queue = [members[0], members[1], members[2]];
    await populateQueue(queue);

    const interaction = createInteraction({
      user0: queue.at(1),
      user1: queue.at(-1),
    });
    await rotation.handleInteraction(interaction);

    expect(interaction.reply).toHaveBeenCalledWith(
      `${queue.at(1)} swapped with ${queue.at(-1)}\n\nTest rotation queue order: User 0 *(current)* > User 2 > User 1 >`,
    );
    await expect(readQueue()).resolves.toEqual([
      members[0].id,
      members[2].id,
      members[1].id,
    ]);
  });

  it('warns when used with fewer than 2 members in the queue', async () => {
    const rotation = new RotationService('test');

    const interaction = createInteraction({
      user0: members[0],
      user1: members[1],
    });
    await rotation.handleInteraction(interaction);

    await expect(interaction.reply).toHaveBeenCalledWith(
      'Fewer than two members in the queue. Try adding some with the `add` subcommand!',
    );
  });

  it('warns when providing swap values not in the queue', async () => {
    const rotation = new RotationService('test');
    const queue = [members[0], members[1], members[2]];
    await populateQueue(queue);

    const interaction = createInteraction({
      user0: members[0],
      user1: members[3],
    });
    await rotation.handleInteraction(interaction);

    expect(interaction.reply).toHaveBeenCalledWith(
      'Could not swap as not all provided values are in the queue',
    );
    await expect(readQueue()).resolves.toEqual([
      members[0].id,
      members[1].id,
      members[2].id,
    ]);
  });

  it('escapes markdown in usernames and nicknames', async () => {
    const rotation = new RotationService('test');
    const queue = [members[3], members[4]];
    await populateQueue(queue);

    const interaction = createInteraction({
      user0: queue.at(0),
      user1: queue.at(-1),
    });
    await rotation.handleInteraction(interaction);

    expect(interaction.reply).toHaveBeenCalledWith(
      `${queue.at(0)} swapped with ${queue.at(-1)}\n\nTest rotation queue order: User \\|\\|4\\|\\| *(current)* > User \\*\\*3\\*\\* >`,
    );
    await expect(readQueue()).resolves.toEqual([members[4].id, members[3].id]);
  });
});

describe('rotate', () => {
  const interaction = createSubcommand('rotate')({});

  it('rotates the queue, pings the new "current" member in the rotation then reports the new queue order', async () => {
    const rotation = new RotationService('test');
    const queue = [members[0], members[1], members[2]];
    await populateQueue(queue);

    await rotation.handleInteraction(interaction);
    expect(interaction.reply).toHaveBeenCalledWith(
      `${queue.at(1)}, it's your turn for the test rotation\n\nTest rotation queue order: User 1 *(current)* > User 2 > User 0 >`,
    );
    await expect(readQueue()).resolves.toEqual([
      members[1].id,
      members[2].id,
      members[0].id,
    ]);

    await rotation.handleInteraction(interaction);
    expect(interaction.reply).toHaveBeenCalledWith(
      `${queue.at(2)}, it's your turn for the test rotation\n\nTest rotation queue order: User 2 *(current)* > User 0 > User 1 >`,
    );
    await expect(readQueue()).resolves.toEqual([
      members[2].id,
      members[0].id,
      members[1].id,
    ]);
  });

  it('only replies once', async () => {
    const rotation = new RotationService('test');
    const queue = [members[0], members[1], members[2]];
    await populateQueue(queue);

    await rotation.handleInteraction(interaction);

    expect(interaction.reply).toHaveBeenCalledTimes(1);
  });

  it('warns when used with fewer than 2 members in the queue', async () => {
    const rotation = new RotationService('test');

    await rotation.handleInteraction(interaction);

    expect(interaction.reply).toHaveBeenCalledWith(
      'Fewer than two members in the queue. Try adding some with the `add` subcommand!',
    );
  });

  it('escapes markdown in usernames and nicknames', async () => {
    const rotation = new RotationService('test');
    const queue = [members[0], members[3], members[4]];
    await populateQueue(queue);

    await rotation.handleInteraction(interaction);

    expect(interaction.reply).toHaveBeenCalledWith(
      `${queue.at(1)}, it's your turn for the test rotation\n\nTest rotation queue order: User \\*\\*3\\*\\* *(current)* > User \\|\\|4\\|\\| > User 0 >`,
    );
    await expect(readQueue()).resolves.toEqual([
      members[3].id,
      members[4].id,
      members[0].id,
    ]);
  });
});

describe('read', () => {
  const interaction = createSubcommand('read')({});

  it('reports the queue order', async () => {
    const rotation = new RotationService('test');
    const queue = [members[0], members[1]];
    await populateQueue(queue);

    await rotation.handleInteraction(interaction);

    expect(interaction.reply).toHaveBeenCalledWith(
      'Test rotation queue order: User 0 *(current)* > User 1 >',
    );
  });

  it('reports empty queue', async () => {
    const rotation = new RotationService('test');

    await rotation.handleInteraction(interaction);

    expect(interaction.reply).toHaveBeenCalledWith('No members');
  });

  it('only replies once', async () => {
    const rotation = new RotationService('test');
    const queue = [members[0], members[1]];
    await populateQueue(queue);

    await rotation.handleInteraction(interaction);

    expect(interaction.reply).toHaveBeenCalledTimes(1);
  });

  it('escapes markdown in usernames and nicknames', async () => {
    const rotation = new RotationService('test');
    const queue = [members[3], members[4]];
    await populateQueue(queue);

    await rotation.handleInteraction(interaction);

    expect(interaction.reply).toHaveBeenCalledWith(
      'Test rotation queue order: User \\*\\*3\\*\\* *(current)* > User \\|\\|4\\|\\| >',
    );
  });

  it('warns if rotation not found in database', async () => {
    const rotation = new RotationService('i-dont-exist');

    await rotation.handleInteraction(interaction);

    expect(interaction.reply).toHaveBeenCalledWith(
      'No rotation called "i-dont-exist" found in the database! This should be automatically seeded on bot startup, so check that.',
    );
  });

  it('displays Discord ID of any non-server users in queue', async () => {
    const rotation = new RotationService('test');
    await populateQueue(nonServerUsers);

    await rotation.handleInteraction(interaction);

    expect(interaction.reply).toHaveBeenCalledWith(
      'Test rotation queue order: User not in server (ID: 180180180) *(current)* > User not in server (ID: 181181181) >',
    );
  });
});
