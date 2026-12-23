/**
 * This script can be run to delete requested user data from the database.
 * Currently, the valid options are:
 *
 * --discordId=<string>
 * --openCollective=<string>
 *
 * You must provide at least one option. For example, to delete all data for the user 12345, run:
 *
 * node bin/delete-user-data.js --discordId=12345
 *
 * To delete all data for the user 12345 and their Open Collective username "odin", run:
 *
 * node bin/delete-user-data.js --discordId=12345 --openCollective=odin
 */

const { parseArgs } = require('node:util');
const db = require('../db');

const cliArgs = parseArgs({
  options: {
    discordId: { type: 'string' },
    openCollective: { type: 'string' },
  },
}).values;

if (Object.entries(cliArgs).length === 0) {
  console.error(`
No options were provided.
Please provide one or more of the following options:

--discordId=<string>
--openCollective=<string>
  `);
  return;
}

(async () => {
  const { discordId, openCollective } = cliArgs;

  // Must use single client instead of pool for transactions: https://node-postgres.com/features/transactions
  const client = await db.connect();

  try {
    await client.query('BEGIN');

    // Data deletion queries go here

    if (discordId) {
      await client.query('DELETE FROM points WHERE discord_id = $1', [
        discordId,
      ]);
      await client.query(
        'DELETE FROM getting_hired_participants WHERE discord_id = $1',
        [discordId],
      );
      await client.query(
        `
        UPDATE rotations
        SET queue = array_remove(queue, $1)
        WHERE $1 = ANY(queue)
        `,
        [discordId],
      );
    }

    if (openCollective) {
      await client.query(
        'DELETE FROM verified_opencollective_usernames WHERE username = $1',
        [openCollective],
      );
    }

    await client.query('COMMIT');
    console.log('Transaction completed: User data successfully deleted.');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
    await db.end();
  }
})();
