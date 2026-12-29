/**
 * This script can be run to delete requested user data from the database.
 * Currently, the valid options are:
 *
 * --discordId=<string>
 * --openCollective=<string>
 *
 * You must provide at least one option. Open Collective usernames and Discord IDs are not associated with each other in the database,
 * so make sure to ask the user for their Open Collective username if they are a backer.
 *
 * For example, to delete all data associated with the Discord ID 12345, run:
 *
 * node bin/delete-user-data.js --discordId=12345
 *
 * To delete all data associated with that Discord ID as well as the Open Collective username "odin", run:
 *
 * node bin/delete-user-data.js --discordId=12345 --openCollective=odin
 */

const { parseArgs } = require('node:util');
const db = require('../db');

function reportOutcome(cliArgs, tables) {
  const deletionsMade = {};

  for (const option of Object.keys(cliArgs)) {
    // purely for visual formatting
    console.log('');

    deletionsMade[option] = false;

    for (const [table, { rowCount }] of Object.entries(tables[option])) {
      const deletionWasMade = rowCount > 0;
      if (!deletionWasMade) {
        continue;
      }

      deletionsMade[option] = true;
      console.log(
        `${option} "${cliArgs[option]}" deleted from "${table}": ${rowCount} row${rowCount > 1 ? 's' : ''}`,
      );
    }

    if (!deletionsMade[option]) {
      console.log(
        `"${option}" provided but no data found for the value "${cliArgs[option]}" - please check if the value is correct.`,
      );
    }
  }
}

function validateCliArgs(cliArgs) {
  const optionsProvided = Object.entries(cliArgs.values);

  if (optionsProvided.length === 0) {
    throw new Error(`
No options were provided.
Please provide one or more of the following options:

--discordId=<string>
--openCollective=<string>
  `);
  }

  if (optionsProvided.length !== cliArgs.tokens.length) {
    throw new Error(
      'Each option can only be provided once. No data has been deleted.',
    );
  }
}

const cliArgs = parseArgs({
  options: {
    discordId: { type: 'string' },
    openCollective: { type: 'string' },
  },
  tokens: true,
});

validateCliArgs(cliArgs);

(async () => {
  const { discordId, openCollective } = cliArgs.values;
  const tables = {};
  for (const option of Object.keys(cliArgs.values)) {
    tables[option] = {};
  }

  // Must use single client instead of pool for transactions: https://node-postgres.com/features/transactions
  const client = await db.connect();

  try {
    console.log('Beginning data deletion...');

    await client.query('BEGIN');

    // DATA DELETION QUERIES START

    if (discordId !== undefined) {
      tables.discordId.points = await client.query(
        'DELETE FROM points WHERE discord_id = $1 RETURNING *',
        [discordId],
      );
      tables.discordId.getting_hired_participants = await client.query(
        'DELETE FROM getting_hired_participants WHERE discord_id = $1 RETURNING *',
        [discordId],
      );
      tables.discordId.rotations = await client.query(
        `
        UPDATE rotations
        SET queue = array_remove(queue, $1)
        WHERE $1 = ANY(queue)
        RETURNING *
        `,
        [discordId],
      );
    }

    if (openCollective !== undefined) {
      tables.openCollective.verified_opencollective_usernames =
        // Open Collective is case-insensitive for usernames
        await client.query(
          `
          DELETE FROM verified_opencollective_usernames
          WHERE LOWER(username) = LOWER($1)
          RETURNING *
          `,
          [openCollective],
        );
    }

    // DATA DELETION QUERIES END

    await client.query('COMMIT');

    reportOutcome(cliArgs.values, tables);
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
    await db.end();
  }
})();
