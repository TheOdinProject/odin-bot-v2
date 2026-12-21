// Allows this script to be run independently (`node bin/seed-database.js`)
// as rotations data depends on what rotation commands are registered first
const ranAsStandaloneScript = require.main === module;
if (ranAsStandaloneScript) {
  require('./deploy-commands');
}

const db = require('../db');
const { rotations } = require('../services/rotations');

(async () => {
  console.log('Seeding database...');

  // Must use single client instead of pool for transactions: https://node-postgres.com/features/transactions
  const client = await db.connect();

  try {
    await client.query('BEGIN');

    await client.query(
      `
        INSERT INTO rotations
        SELECT * FROM unnest($1::text[])
        ON CONFLICT (name) DO NOTHING;
      `,
      [rotations],
    );
    await client.query(
      `
        DELETE FROM rotations
        WHERE NOT (name = ANY($1::text[]));
      `,
      [rotations],
    );

    await client.query('COMMIT');

    console.log('Transaction completed: database successfully seeded!');
  } catch (error) {
    await client.query('ROLLBACK');

    // Perhaps consider Discord webhook here? e.g. in case of transient DB failure
    console.error('Failed to seed database with rotations:', error);
  } finally {
    client.release();

    if (ranAsStandaloneScript) {
      await db.end();
    }
  }
})();
