// Allows this script to be run independently (`node bin/seed-database.js`)
// as rotations data depends on what rotation commands are registered first
const ranAsStandaloneScript = require.main === module;
if (ranAsStandaloneScript) {
  require('./deploy-commands');
}

const db = require('../db');
const RotationService = require('../services/rotations/rotation.service');

(async () => {
  console.log('Seeding database...');

  try {
    // Only handles automatic insertion of rotations
    // Automatic deletion not done as it may not be desirable in dev,
    // and in the context of rotations, orphaned rows will be few and far between
    await db.query(
      `
        INSERT INTO rotations
        SELECT * FROM unnest($1::text[])
        ON CONFLICT (name) DO NOTHING;
      `,
      [RotationService.rotations],
    );

    console.log('Database successfully seeded!');
  } catch (error) {
    // Perhaps consider Discord webhook here? e.g. in case of transient DB failure
    console.error('Failed to seed database with rotations:', error);

    if (ranAsStandaloneScript) {
      await db.end();
    }
  }
})();
