const db = require('../../db');
const { RESTJSONErrorCodes } = require('discord.js');

let cache = new Set();

// Doesn't need to be awaited because handleMessage will do a separate DB check.
// The service shouldn't crash on cache population failure:
// empty cache is okay as DB is ultimate source of truth.
populateCache().catch((error) => {
  console.error('Could not populate cache for getting-hired:', error);
});

async function handleMessage(message) {
  const userId = message.member.id;

  if (cache.has(userId)) {
    return;
  }

  const addedRows = await addUserToDatabase(userId);

  cache.add(userId);

  const userIsInDatabase = addedRows.length === 0;
  if (!userIsInDatabase) {
    await sendIntroMessage(message);
  }
}

async function populateCache() {
  const { rows } = await db.query(
    'SELECT discord_id FROM getting_hired_participants;',
  );

  const discordIds = rows.map((row) => row.discord_id);
  cache = new Set([...cache, ...discordIds]);
}

async function addUserToDatabase(userId) {
  const { rows } = await db.query(
    `
        INSERT INTO getting_hired_participants
        VALUES ($1)
        ON CONFLICT DO NOTHING
        RETURNING 1;
      `,
    [userId],
  );
  return rows;
}

async function sendIntroMessage(message) {
  const welcomeMessage =
    'Welcome to the channel for the **Getting Hired** part of the curriculum. Please ensure you have **completed the Getting Hired course** and **read all of the pins** prior to engaging in this channel for resume review, interview help, or anything else covered in that section!';

  try {
    await message.member.send(welcomeMessage);
  } catch (error) {
    if (error.code === RESTJSONErrorCodes.CannotSendMessagesToThisUser) {
      await message.reply(welcomeMessage);
    } else {
      console.log(error);
    }
  }
}

module.exports = {
  get cache() {
    return cache;
  },
  set cache(newCache) {
    cache = newCache;
  },
  handleMessage,
  populateCache,
};
